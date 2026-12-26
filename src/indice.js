// Lista de fotos e arquivos de todas as contas. Guarda só a ficha, nunca o conteúdo.
import { ErroPainel } from './google.js';

export const PASTA = 'application/vnd.google-apps.folder';
export const CAMPOS = 'id,name,mimeType,size,md5Checksum,createdTime,parents,imageMediaMetadata(time,width,height),videoMediaMetadata(durationMillis),appProperties,trashed,ownedByMe,thumbnailLink';

export const normalizar = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function dataDoArquivo(f) {
  const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(f.imageMediaMetadata?.time || '');
  if (m && Number(m[1]) > 1900 && Number(m[2]) >= 1 && Number(m[3]) >= 1) {
    const d = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
    if (d <= Date.now() + 86400000) return d;
  }
  return Date.parse(f.createdTime) || 0;
}

export function criarIndice({ banco, contas, api }) {
  const rodando = new Map();
  const FICHA = `conta_id as conta, id, nome, mime, tamanho, data, largura, altura, duracao, do_painel as doPainel, miniatura is not null as temMiniatura,
    (select tipo from contas where id = conta_id) as tipo, 1 + exists (select 1 from arquivos o join contas co on co.id = o.conta_id where o.md5 = arquivos.md5 and co.tipo <> (select tipo from contas where id = arquivos.conta_id)) as copias`;
  // a foto que está no HD e no Google aparece uma vez: a do HD, ou a do Google se o HD estiver desligado
  const UMA_VEZ = `not exists (select 1 from arquivos o join contas co on co.id = o.conta_id join contas eu on eu.id = arquivos.conta_id
    where o.md5 = arquivos.md5 and co.tipo <> eu.tipo and ((co.tipo = 'hd' and co.estado = 'ativa') or (eu.tipo = 'hd' and eu.estado <> 'ativa')))`;

  function guardar(contaId, f, rodada = 0) {
    if (f.pasta) guardar(contaId, f.pasta, rodada);
    banco.rodar(`insert or replace into arquivos
      (conta_id, id, nome, nome_norm, mime, tamanho, md5, data, pai, largura, altura, duracao, do_painel, miniatura, miniatura_em, rodada)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    contaId, f.id, f.name, normalizar(f.name), f.mimeType, Number(f.size || 0), f.md5Checksum || null, dataDoArquivo(f), f.parents?.[0] || null,
    f.imageMediaMetadata?.width ?? null, f.imageMediaMetadata?.height ?? null, Number(f.videoMediaMetadata?.durationMillis) || null,
    f.appProperties?.painel === '1' ? 1 : 0, f.thumbnailLink || null, Date.now(), rodada);
  }

  async function completa(id) {
    // o marcador vem antes da leitura, para não perder o que mudar durante ela
    const { startPageToken } = await contas.json(id, `${api}/changes/startPageToken`);
    const raiz = await contas.json(id, `${api}/files/root?fields=id`);
    const rodada = Date.now();
    let pagina = '';
    do {
      const q = new URLSearchParams({ q: "'me' in owners and trashed = false", pageSize: '1000', fields: `nextPageToken,files(${CAMPOS})`, ...(pagina && { pageToken: pagina }) });
      const r = await contas.json(id, `${api}/files?${q}`);
      banco.juntos(() => r.files.forEach((f) => guardar(id, f, rodada)));
      pagina = r.nextPageToken;
    } while (pagina);
    // um envio concluído durante a leitura entra com rodada 0 e não pode ser apagado aqui
    banco.rodar('delete from arquivos where conta_id = ? and rodada <> ? and not (rodada = 0 and miniatura_em >= ?)', id, rodada, rodada);
    banco.rodar('update contas set marcador = ?, raiz = ? where id = ?', startPageToken, raiz.id, id);
  }

  async function lerHd(id) {
    const rodada = Date.now();
    await contas.hd.varrer(id, (arquivo, f) => (f ? guardar(id, f, rodada) : banco.rodar('update arquivos set rodada = ? where conta_id = ? and id = ?', rodada, id, arquivo)));
    banco.rodar('delete from arquivos where conta_id = ? and rodada <> ? and not (rodada = 0 and miniatura_em >= ?)', id, rodada, rodada);
  }

  async function mudancas(id, marcador) {
    let pagina = marcador;
    for (;;) {
      const q = new URLSearchParams({ pageToken: pagina, pageSize: '1000', includeRemoved: 'true', fields: `nextPageToken,newStartPageToken,changes(fileId,removed,file(${CAMPOS}))` });
      const r = await contas.chamar(id, `${api}/changes?${q}`);
      if (r.status === 400 || r.status === 404 || r.status === 410) { await r.body?.cancel(); return completa(id); }
      if (!r.ok) throw new ErroPainel(502, 'google', `O Google respondeu com erro ${r.status}.`);
      const j = await r.json();
      const proximo = j.nextPageToken || j.newStartPageToken;
      banco.juntos(() => {
        for (const m of j.changes) {
          if (m.removed || !m.file || m.file.trashed || m.file.ownedByMe === false) banco.rodar('delete from arquivos where conta_id = ? and id = ?', id, m.fileId);
          else guardar(id, m.file);
        }
        if (proximo) banco.rodar('update contas set marcador = ? where id = ?', proximo, id);
      });
      if (!j.nextPageToken) return;
      pagina = j.nextPageToken;
    }
  }

  function sincronizar(id) {
    if (!rodando.has(id)) {
      rodando.set(id, (async () => {
        try {
          const { marcador } = contas.conta(id);
          await contas.atualizarEspaco(id);
          await (contas.ehHd(id) ? lerHd(id) : marcador ? mudancas(id, marcador) : completa(id));
          banco.rodar('update contas set sincronizada_em = ?, erro = null where id = ?', Date.now(), id);
        } catch (e) {
          banco.rodar('update contas set erro = ? where id = ?', e.message, id);
          throw e;
        } finally { rodando.delete(id); }
      })());
    }
    return rodando.get(id);
  }

  const MIDIA = "(mime like 'image/%' or mime like 'video/%')";
  const parecido = (t) => `%${normalizar(t.trim()).replace(/[\\%_]/g, '\\$&')}%`;

  return {
    guardar, sincronizar,
    lendo: () => rodando.size > 0,
    // ler o HD inteiro é pesado: sozinho, só de hora em hora
    sincronizarTodas: (agora = true) => Promise.allSettled(contas.todas().filter((c) => c.estado === 'ativa' && (agora || c.tipo !== 'hd' || c.sincronizada_em < Date.now() - 3600000)).map((c) => sincronizar(c.id))),
    obter(conta, id) {
      const a = banco.um('select * from arquivos where conta_id = ? and id = ?', conta, id);
      if (!a) throw new ErroPainel(404, 'nao-achei', 'Arquivo não encontrado.');
      return a;
    },
    esquecer: (conta, id) => banco.rodar('delete from arquivos where conta_id = ? and id = ?', conta, id),
    fotos({ antes, limite = 120, busca = '' } = {}) {
      const [d, c, i] = antes || [Number.MAX_SAFE_INTEGER, 0, ''];
      const itens = banco.todos(`select ${FICHA} from arquivos where ${MIDIA} and ${UMA_VEZ} and nome_norm like ? escape '\\'
        and (data, conta_id, id) < (?, ?, ?) order by data desc, conta_id desc, id desc limit ?`, parecido(busca), d, c, i, limite);
      const u = itens.at(-1);
      return { itens, proximo: itens.length === limite ? [u.data, u.conta, u.id] : null };
    },
    pasta({ conta, pasta }) {
      const c = contas.conta(conta);
      const atual = pasta || c.raiz;
      const p = pasta ? banco.um('select nome, pai from arquivos where conta_id = ? and id = ?', conta, pasta) : null;
      const itens = atual ? banco.todos(`select ${FICHA} from arquivos where conta_id = ? and pai = ? order by mime <> ?, nome_norm limit 2000`, conta, atual, PASTA) : [];
      return { itens, nome: p?.nome || c.email, acima: p ? (p.pai === c.raiz ? '' : p.pai) : null };
    },
    buscar: (texto) => ({ itens: banco.todos(`select ${FICHA} from arquivos where ${UMA_VEZ} and nome_norm like ? escape '\\' order by mime <> ?, data desc limit 300`, parecido(texto), PASTA) }),
    mesmoTamanho: (t) => banco.um('select count(*) as n from arquivos where tamanho = ? and md5 is not null', t).n > 0,
    mesmoMd5: (md5) => banco.um('select a.nome, c.email from arquivos a join contas c on c.id = a.conta_id where a.md5 = ? limit 1', md5),
  };
}
