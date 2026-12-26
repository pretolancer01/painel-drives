// Modo misto: cada foto do painel fica no HD e em uma conta do Google, enquanto couber.
import { PARTE } from './config.js';
import { ErroPainel } from './google.js';

const DESCANSO = 10 * 60000; // depois de uma falha, espera antes de tentar a mesma foto de novo

export function criarCopias({ banco, contas, envio, indice }) {
  const andando = new Map(); // md5 -> cópia em andamento
  const falhas = new Map(); // md5 -> { ate, motivo }
  let rodada = null;

  const misto = () => contas.todas().some((c) => c.tipo === 'hd' && c.recebe);
  const SEM_PAR = `a.md5 is not null and a.tamanho > 0 and not exists (select 1 from arquivos o join contas co on co.id = o.conta_id where o.md5 = a.md5 and co.tipo <> c.tipo)`;
  const pendentes = () => banco.todos(`select a.conta_id, a.id, a.md5, a.tamanho from arquivos a join contas c on c.id = a.conta_id
    where c.estado = 'ativa' and (c.tipo = 'hd' or a.do_painel = 1) and ${SEM_PAR} order by a.data desc`);
  const obter = (x) => banco.um('select * from arquivos where conta_id = ? and id = ?', x.conta_id, x.id);

  async function copiar(origem) {
    const lado = contas.ehHd(origem.conta_id) ? 'google' : 'hd';
    let e = await envio.iniciar({ nome: origem.nome, mime: origem.mime, tamanho: origem.tamanho, data: origem.data, repetir: true }, lado);
    for (let parado = 0; e.estado === 'enviando';) {
      const antes = e.proximo;
      const bytes = await contas.lerParte(origem.conta_id, origem.id, antes, Math.min(PARTE, origem.tamanho - antes));
      if (!bytes.length) { await envio.cancelar(e.id).catch(() => {}); throw new ErroPainel(409, 'mudou', 'O arquivo mudou durante a cópia.'); }
      e = await envio.receberParte(e.id, antes, bytes);
      parado = e.proximo > antes ? 0 : parado + 1;
      if (parado > 6) throw new ErroPainel(502, 'envio', 'A cópia foi interrompida.');
      if (parado) await new Promise((r) => setTimeout(r, 300 * parado));
    }
    if (e.estado !== 'conferido') throw new ErroPainel(502, 'envio', e.erro || 'A cópia falhou.');
    const f = envio.arquivoDe(e.id);
    const destino = envio.contaDe(e.id);
    // a original foi apagada, ou não é mais a mesma, enquanto a cópia andava
    if (f.md5Checksum !== origem.md5 || !obter(origem)) {
      await contas.apagarArquivo(destino, f.id);
      indice.esquecer(destino, f.id);
      contas.liberarEspaco(destino, origem.tamanho);
      throw new ErroPainel(409, 'mudou', 'O arquivo mudou durante a cópia.');
    }
  }

  function comecar(origem) {
    if (!andando.has(origem.md5)) {
      andando.set(origem.md5, copiar(origem).then(() => { falhas.delete(origem.md5); }, (e) => {
        falhas.set(origem.md5, { ate: Date.now() + DESCANSO, motivo: e instanceof ErroPainel ? e.message : 'Erro inesperado na segunda cópia.', codigo: e.codigo });
        if (!(e instanceof ErroPainel)) console.error('Segunda cópia:', e);
        throw e;
      }).finally(() => andando.delete(origem.md5)));
    }
    return andando.get(origem.md5);
  }

  // Uma por vez, das mais novas para as mais antigas, até não faltar nenhuma.
  function andar() {
    rodada ||= (async () => {
      if (!misto()) return;
      let naoCabe = Infinity;
      for (const p of pendentes()) {
        if (p.tamanho >= naoCabe || falhas.get(p.md5)?.ate > Date.now()) continue;
        const origem = obter(p);
        if (!origem || !misto() || contas.conta(p.conta_id).estado !== 'ativa') continue;
        if (banco.um('select count(distinct c.tipo) as n from arquivos a join contas c on c.id = a.conta_id where a.md5 = ?', p.md5).n > 1) continue;
        await comecar(origem).catch((e) => { if (e.codigo === 'sem-espaco') naoCabe = Math.min(naoCabe, p.tamanho); });
      }
    })().catch((e) => console.error('Segunda cópia:', e)).finally(() => { rodada = null; });
    return rodada;
  }

  // Confere agora, em cada lugar, quais cópias existem de verdade.
  async function conferidas(md5) {
    const r = { hd: null, google: null };
    for (const a of banco.todos('select * from arquivos where md5 = ? limit 10', md5)) {
      const lado = contas.ehHd(a.conta_id) ? 'hd' : 'google';
      if (r[lado]) continue;
      const ok = await contas.confere(a);
      if (ok) r[lado] = a;
      else if (ok === false) indice.esquecer(a.conta_id, a.id);
    }
    return r;
  }

  return {
    misto, andar, conferidas,
    // Espera a segunda cópia por um tempo. Se não der, ela continua em segundo plano.
    async garantir(md5, espera) {
      let r = await conferidas(md5);
      if (r.hd && r.google) return true;
      const origem = r.hd || r.google;
      if (!origem) return false;
      let relogio;
      const feita = await Promise.race([comecar(origem).then(() => true, () => false), new Promise((ok) => { relogio = setTimeout(ok, espera, false); })]);
      clearTimeout(relogio);
      if (!feita) return false;
      r = await conferidas(md5);
      return Boolean(r.hd && r.google);
    },
    situacao() {
      if (!banco.um("select 1 from contas where tipo = 'hd'")) return null;
      const s = banco.um(`select count(distinct a.md5) as total, count(distinct case when ${SEM_PAR.replace('a.md5 is not null and a.tamanho > 0 and ', '')} then a.md5 end) as faltam
        from arquivos a join contas c on c.id = a.conta_id where a.md5 is not null and a.tamanho > 0 and (c.tipo = 'hd' or a.do_painel = 1)`);
      return { ...s, copiando: andando.size > 0, motivo: s.faltam ? [...falhas.values()].at(-1)?.motivo || null : null };
    },
  };
}
