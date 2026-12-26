// Envio em partes: celular -> este servidor -> Drive, sem gravar o arquivo no PC.
import crypto from 'node:crypto';
import { MULTIPLO, RESERVA } from './config.js';
import { falhaDoGoogle } from './contas.js';
import { ErroPainel } from './google.js';
import { CAMPOS, PASTA } from './indice.js';
import { MD5 } from './md5.js';

const SEMANA = 7 * 86400000; // prazo do Google para terminar um envio em partes

export function criarEnvio({ banco, cofre, contas, indice, urls }) {
  const filas = new Map(); // uma operação por vez em cada chave
  function emFila(chave, fn) {
    const r = (filas.get(chave) || Promise.resolve()).then(fn, fn);
    const fim = r.catch(() => {}).finally(() => { if (filas.get(chave) === fim) filas.delete(chave); });
    filas.set(chave, fim);
    return r;
  }

  const ler = (id) => {
    const e = banco.um('select * from envios where id = ?', id);
    if (!e) throw new ErroPainel(404, 'envio', 'Este envio não existe mais. Escolha a foto de novo.');
    return e;
  };
  const resumo = (e) => ({ id: e.id, estado: e.estado, erro: e.erro, conta: contas.conta(e.conta_id).email, tamanho: e.tamanho, proximo: Math.min(e.no_google, e.no_md5) });

  // o HD vem antes do Google; "lado" escolhe só um dos dois (segunda cópia)
  async function escolherConta(tamanho, fora = [], lado = null) {
    const serve = (c) => c.estado === 'ativa' && c.recebe && !fora.includes(c.id) && (!lado || c.tipo === lado) && !(c.formato === 'FAT32' && tamanho >= 2 ** 32 - 1);
    const ativas = contas.todas().filter(serve);
    await Promise.allSettled(ativas.filter((c) => c.espaco_em < Date.now() - 60000).map((c) => contas.atualizarEspaco(c.id)));
    banco.rodar('delete from envios where criado_em < ?', Date.now() - SEMANA);
    const opcoes = contas.todas().filter(serve).map((c) => {
      const pendente = banco.um("select coalesce(sum(tamanho), 0) as n from envios where conta_id = ? and estado = 'enviando'", c.id).n;
      return { id: c.id, hd: c.tipo === 'hd', livre: c.limite === null ? Infinity : c.limite - c.uso - pendente - RESERVA };
    }).filter((c) => c.livre >= tamanho).sort((a, b) => b.hd - a.hd || b.livre - a.livre);
    if (!opcoes.length) throw new ErroPainel(507, 'sem-espaco', 'Nenhuma conta liberada para fotos novas tem espaço para este arquivo.');
    return opcoes[0].id;
  }

  async function pastaDoPainel(contaId, chave, nome, pai) {
    const salva = banco.um('select id from pastas_painel where conta_id = ? and chave = ?', contaId, chave);
    if (salva) return salva.id;
    const q = new URLSearchParams({ q: `mimeType = '${PASTA}' and trashed = false and 'me' in owners and appProperties has { key='painelPasta' and value='${chave}' }`, fields: 'files(id)' });
    let { files: [p] } = await contas.json(contaId, `${urls.api}/files?${q}`);
    p ||= await contas.json(contaId, `${urls.api}/files?fields=id`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: nome, mimeType: PASTA, parents: pai ? [pai] : undefined, appProperties: { painelPasta: chave } }),
    });
    banco.rodar('insert or replace into pastas_painel values (?, ?, ?)', contaId, chave, p.id);
    return p.id;
  }

  async function abrirSessao(contaId, { nome, mime, tamanho, data }, refazer = true) {
    if (contas.ehHd(contaId)) return cofre.fechar(await contas.hd.abrirEnvio(contaId, { nome, mime, tamanho, data }));
    const mes = new Date(data).toISOString().slice(0, 7);
    const pasta = await emFila(`pasta-${contaId}`, async () => pastaDoPainel(contaId, mes, mes, await pastaDoPainel(contaId, 'raiz', 'Painel Drives')));
    const quando = new Date(data).toISOString();
    const r = await contas.chamar(contaId, `${urls.envio}/files?uploadType=resumable&fields=${encodeURIComponent(CAMPOS)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': mime, 'x-upload-content-length': String(tamanho) },
      body: JSON.stringify({ name: nome, mimeType: mime, parents: [pasta], createdTime: quando, modifiedTime: quando, appProperties: { painel: '1' } }),
    });
    if (r.status === 404 && refazer) { // a pasta foi apagada no Drive: cria outra
      await r.body?.cancel();
      banco.rodar('delete from pastas_painel where conta_id = ?', contaId);
      return abrirSessao(contaId, { nome, mime, tamanho, data }, false);
    }
    if (!r.ok) throw await falhaDoGoogle(r);
    await r.body?.cancel();
    const sessao = r.headers.get('location');
    if (!sessao) throw new ErroPainel(502, 'google', 'O Google não abriu o envio.');
    return cofre.fechar(sessao);
  }

  // Devolve quanto o Google já tem: { no_google, recurso } ou { venceu: true }
  async function lerResposta(e, r) {
    if (r.status === 308) {
      await r.body?.cancel();
      const m = /bytes=0-(\d+)/.exec(r.headers.get('range') || '');
      return { no_google: m ? Number(m[1]) + 1 : 0 };
    }
    if (r.status === 200 || r.status === 201) return { no_google: e.tamanho, recurso: await r.json() };
    if (r.status === 404 || r.status === 410) { await r.body?.cancel(); return { venceu: true }; }
    throw await falhaDoGoogle(r);
  }

  // sem corpo, só pergunta quanto já chegou
  async function mandar(e, inicio, corpo) {
    if (contas.ehHd(e.conta_id)) return contas.hd.gravar(e.conta_id, cofre.abrir(e.sessao), inicio, corpo);
    const faixa = corpo ? `${inicio}-${inicio + corpo.length - 1}` : '*';
    return lerResposta(e, await contas.chamar(e.conta_id, cofre.abrir(e.sessao), {
      method: 'PUT', headers: { 'content-range': `bytes ${faixa}/${e.tamanho}` }, body: corpo, redirect: 'manual',
    }, corpo ? 1 : 4));
  }
  const perguntar = (e) => mandar(e);

  async function recomecar(e) {
    const sessao = await abrirSessao(e.conta_id, e);
    banco.rodar('update envios set sessao = ?, no_google = 0, no_md5 = 0, md5 = null, recurso = null where id = ?', sessao, e.id);
    return ler(e.id);
  }

  async function concluir(e) {
    if (e.estado !== 'enviando' || !e.recurso || e.no_md5 < e.tamanho) return e;
    const f = JSON.parse(e.recurso);
    if (f.md5Checksum === new MD5(e.md5).final() && Number(f.size) === e.tamanho) {
      banco.juntos(() => {
        indice.guardar(e.conta_id, f);
        banco.rodar('update contas set uso = uso + ? where id = ?', e.tamanho, e.conta_id);
        banco.rodar("update envios set estado = 'conferido' where id = ?", e.id);
      });
    } else {
      banco.rodar("update envios set estado = 'falhou', erro = 'O arquivo chegou diferente. Envie de novo.' where id = ?", e.id);
      if (contas.ehHd(e.conta_id)) await contas.apagarArquivo(e.conta_id, f.id).catch(() => {});
      else await contas.json(e.conta_id, `${urls.api}/files/${encodeURIComponent(f.id)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: '{"trashed":true}' }).catch(() => {});
    }
    return ler(e.id);
  }

  async function anotar(e, r) {
    if (r.venceu) return recomecar(e);
    banco.rodar('update envios set no_google = ?, recurso = ? where id = ?', r.no_google, r.recurso ? JSON.stringify(r.recurso) : e.recurso, e.id);
    return concluir(ler(e.id));
  }

  return {
    escolherConta,

    async iniciar({ nome, mime, tamanho, data, md5, repetir }, lado = null) {
      if (typeof nome !== 'string' || !nome.trim() || nome.length > 500) throw new ErroPainel(400, 'nome', 'Nome de arquivo inválido.');
      if (!Number.isSafeInteger(tamanho) || tamanho <= 0) throw new ErroPainel(400, 'vazio', 'O arquivo está vazio.');
      const dados = {
        nome, tamanho,
        mime: /^[\w.+-]+\/[\w.+-]+$/.test(mime || '') ? mime : 'application/octet-stream',
        data: Number.isSafeInteger(data) && data > 0 ? Math.min(data, Date.now()) : Date.now(),
      };
      const parado = banco.um("select * from envios where nome = ? and tamanho = ? and data = ? and estado = 'enviando' and criado_em > ? and copia = ? and conta_id in (select id from contas where estado = 'ativa' and (? is null or tipo = ?))", nome, tamanho, dados.data, Date.now() - SEMANA, lado ? 1 : 0, lado, lado);
      if (parado) return this.consultar(parado.id);
      if (!repetir) {
        const igual = md5 && indice.mesmoMd5(md5);
        if (igual) return { repetido: igual };
        if (!md5 && indice.mesmoTamanho(tamanho)) return { conferirMd5: true };
      }
      const fora = [];
      for (;;) {
        // reserva o espaço antes de abrir o envio, para dois envios juntos não contarem o mesmo espaço
        const id = crypto.randomUUID();
        const contaId = await emFila('escolha', async () => {
          const c = await escolherConta(tamanho, fora, lado);
          banco.rodar('insert into envios (id, conta_id, nome, mime, tamanho, data, sessao, criado_em, copia) values (?, ?, ?, ?, ?, ?, ?, ?, ?)', id, c, nome, dados.mime, tamanho, dados.data, '', Date.now(), lado ? 1 : 0);
          return c;
        });
        try {
          banco.rodar('update envios set sessao = ? where id = ?', await abrirSessao(contaId, dados), id);
          return resumo(ler(id));
        } catch (e) {
          banco.rodar('delete from envios where id = ?', id);
          if (!['sem-espaco', 'reautorizar', 'desconectado'].includes(e.codigo)) throw e;
          fora.push(contaId); // tenta a próxima conta
        }
      }
    },

    receberParte: (id, inicio, bytes) => emFila(id, async () => {
      let e = ler(id);
      if (e.estado !== 'enviando') return resumo(e);
      const fim = inicio + bytes.length;
      if (!Number.isSafeInteger(inicio) || inicio < 0 || !bytes.length || fim > e.tamanho) throw new ErroPainel(400, 'parte', 'Parte do arquivo inválida.');
      if (inicio > Math.min(e.no_google, e.no_md5)) return resumo(e); // o celular volta para "proximo"

      if (fim > e.no_google && !e.recurso) {
        let parte = bytes.subarray(e.no_google - inicio);
        if (fim < e.tamanho) parte = parte.subarray(0, parte.length - (parte.length % MULTIPLO));
        if (parte.length) {
          let r;
          try {
            r = await mandar(e, e.no_google, parte);
          } catch (falha) {
            if (!['sem-conexao', 'google'].includes(falha.codigo)) throw falha;
            r = await perguntar(e); // descobre o que chegou antes de tentar de novo
          }
          if (r.venceu) return resumo(await recomecar(e));
          banco.rodar('update envios set no_google = ?, recurso = ? where id = ?', r.no_google, r.recurso ? JSON.stringify(r.recurso) : null, id);
        }
      }
      if (fim > e.no_md5) {
        const md5 = new MD5(e.md5).atualizar(bytes.subarray(e.no_md5 - inicio));
        banco.rodar('update envios set no_md5 = ?, md5 = ? where id = ?', fim, md5.exportar(), id);
      }
      e = await concluir(ler(id));
      return resumo(e);
    }),

    contaDe: (id) => ler(id).conta_id,
    arquivoDe: (id) => JSON.parse(ler(id).recurso), // ficha do arquivo já conferido

    consultar: (id) => emFila(id, async () => {
      const e = ler(id);
      if (e.estado !== 'enviando') return resumo(e);
      if (!e.sessao) return resumo(await recomecar(e));
      return resumo(await anotar(e, await perguntar(e)));
    }),

    cancelar: (id) => emFila(id, async () => {
      const e = ler(id);
      if (e.estado === 'enviando' && e.sessao && contas.ehHd(e.conta_id)) await contas.hd.cancelar(e.conta_id, cofre.abrir(e.sessao)).catch(() => {});
      else if (e.estado === 'enviando' && e.sessao) await contas.chamar(e.conta_id, cofre.abrir(e.sessao), { method: 'DELETE' }, 1).then((r) => r.body?.cancel()).catch(() => {});
      banco.rodar('delete from envios where id = ?', id);
    }),
  };
}
