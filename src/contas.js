import crypto from 'node:crypto';
import { PERMISSOES } from './config.js';
import { ErroPainel } from './google.js';

export async function falhaDoGoogle(r) {
  const texto = await r.text().catch(() => '');
  let motivo = '';
  try { const e = JSON.parse(texto).error; motivo = e?.errors?.[0]?.reason || e?.status || ''; } catch { /* corpo sem JSON */ }
  if (motivo === 'storageQuotaExceeded') return new ErroPainel(507, 'sem-espaco', 'Esta conta ficou sem espaço.');
  if (r.status === 404) return new ErroPainel(404, 'nao-achei', 'O arquivo não está mais no Drive.');
  return new ErroPainel(502, 'google', `O Google respondeu com erro ${r.status}${motivo ? ` (${motivo})` : ''}.`);
}

export function criarContas({ banco, cofre, google, hd }) {
  const acessos = new Map(); // contaId -> { token, expira }
  const renovando = new Map();
  const logins = new Map(); // state -> { verificador, redirect, expira }

  const conta = (id) => {
    const c = banco.um('select * from contas where id = ?', id);
    if (!c) throw new ErroPainel(404, 'conta', 'Conta não encontrada.');
    return c;
  };

  async function acesso(id, forcar) {
    const atual = acessos.get(id);
    if (!forcar && atual && atual.expira > Date.now()) return atual.token;
    if (!renovando.has(id)) {
      renovando.set(id, (async () => {
        try {
          const t = await google.renovar(cofre.abrir(conta(id).refresh));
          acessos.set(id, { token: t.access_token, expira: Date.now() + (t.expires_in - 120) * 1000 });
          return t.access_token;
        } catch (e) {
          if (e.codigo === 'reautorizar') banco.rodar("update contas set estado = 'reautorizar' where id = ?", id);
          throw e;
        } finally { renovando.delete(id); }
      })());
    }
    return renovando.get(id);
  }

  async function chamar(id, url, opcoes = {}, tentativas) {
    const ir = async (forcar) => google.pedir(url, { ...opcoes, headers: { ...opcoes.headers, authorization: `Bearer ${await acesso(id, forcar)}` } }, tentativas);
    const r = await ir(false);
    if (r.status !== 401) return r;
    await r.body?.cancel();
    return ir(true);
  }

  async function json(id, url, opcoes) {
    const r = await chamar(id, url, opcoes);
    if (!r.ok) throw await falhaDoGoogle(r);
    return r.json();
  }

  const ehHd = (id) => conta(id).tipo === 'hd';
  const endereco = (arquivo) => `${google.urls.api}/files/${encodeURIComponent(arquivo)}`;

  async function atualizarEspaco(id) {
    if (ehHd(id)) { await hd.exigir(id); return hd.atualizarEspaco(id); }
    const { storageQuota: q = {} } = await json(id, `${google.urls.api}/about?fields=storageQuota`);
    banco.rodar('update contas set limite = ?, uso = ?, espaco_em = ? where id = ?', q.limit ? Number(q.limit) : null, Number(q.usage || 0), Date.now(), id);
  }

  return {
    conta, chamar, json, atualizarEspaco, ehHd, hd,

    async lerParte(id, arquivo, inicio, tamanho) {
      if (ehHd(id)) return hd.lerParte(id, arquivo, inicio, tamanho);
      const r = await chamar(id, `${endereco(arquivo)}?alt=media`, { headers: { range: `bytes=${inicio}-${inicio + tamanho - 1}` } });
      if (!r.ok) throw await falhaDoGoogle(r);
      return Buffer.from(await r.arrayBuffer());
    },

    // Permanente: não passa por nenhuma lixeira.
    async apagarArquivo(id, arquivo) {
      if (ehHd(id)) return hd.apagar(id, arquivo);
      const r = await chamar(id, endereco(arquivo), { method: 'DELETE' });
      if (!r.ok && r.status !== 404) throw await falhaDoGoogle(r); // 404: já não existe mais
      await r.body?.cancel();
    },

    // Pergunta agora se a cópia está lá, inteira e fora da lixeira. null: não deu para saber.
    async confere(a) {
      if (ehHd(a.conta_id)) return hd.confere(a.conta_id, a);
      try {
        const f = await json(a.conta_id, `${endereco(a.id)}?fields=trashed,md5Checksum,size`);
        return !f.trashed && f.md5Checksum === a.md5 && Number(f.size) === a.tamanho;
      } catch (e) { return e.codigo === 'nao-achei' ? false : null; }
    },

    todas: () => banco.todos('select * from contas order by id'),
    listar: () => banco.todos('select id, email, nome, tipo, caminho, formato, estado, limite, uso, sincronizada_em, erro, recebe, apaga, (select count(*) from arquivos a where a.conta_id = contas.id) as arquivos from contas order by id'),

    iniciarLogin(redirect, email) {
      for (const [k, v] of logins) if (v.expira < Date.now()) logins.delete(k);
      const state = crypto.randomBytes(24).toString('base64url');
      const verificador = crypto.randomBytes(48).toString('base64url');
      const desafio = crypto.createHash('sha256').update(verificador).digest('base64url');
      const url = google.urlDeLogin({ redirect, state, desafio, email });
      logins.set(state, { verificador, redirect, expira: Date.now() + 10 * 60000 });
      return url;
    },

    async concluirLogin({ state, code, erro }) {
      const l = logins.get(state);
      logins.delete(state);
      if (!l || l.expira < Date.now()) throw new ErroPainel(400, 'login', 'Este login venceu. Volte ao painel e tente de novo.');
      if (erro || !code) throw new ErroPainel(400, 'login', 'O login foi cancelado na página do Google.');
      const t = await google.trocarCodigo(code, l.verificador, l.redirect);
      const dadas = new Set((t.scope || '').split(' '));
      if (!t.refresh_token || PERMISSOES.some((p) => !dadas.has(p))) {
        await google.revogar(t.access_token);
        throw new ErroPainel(400, 'permissao', 'Faltou marcar a permissão do Google Drive. Tente de novo e marque a caixinha.');
      }
      const r = await google.pedir(`${google.urls.api}/about?fields=user(emailAddress,displayName),storageQuota`, { headers: { authorization: `Bearer ${t.access_token}` } });
      if (!r.ok) throw await falhaDoGoogle(r);
      const { user, storageQuota: q = {} } = await r.json();
      banco.rodar(`insert into contas (email, nome, refresh, limite, uso, espaco_em, recebe, apaga) values (?, ?, ?, ?, ?, ?, ?, 1)
        on conflict (email) do update set nome = excluded.nome, refresh = excluded.refresh, limite = excluded.limite,
        uso = excluded.uso, espaco_em = excluded.espaco_em, estado = 'ativa', erro = null, apaga = 1`,
      user.emailAddress.toLowerCase(), user.displayName || null, cofre.fechar(t.refresh_token), q.limit ? Number(q.limit) : null, Number(q.usage || 0), Date.now(),
      // conta de escola ou empresa: o Google informa o espaço da instituição inteira, e o acesso pode acabar
      user.emailAddress.toLowerCase().endsWith('@gmail.com') ? 1 : 0);
      const { id } = banco.um('select id from contas where email = ?', user.emailAddress.toLowerCase());
      acessos.set(id, { token: t.access_token, expira: Date.now() + (t.expires_in - 120) * 1000 });
      return id;
    },

    definirRecebe(id, sim) { conta(id); banco.rodar('update contas set recebe = ? where id = ?', sim ? 1 : 0, id); },

    liberarEspaco: (id, bytes) => banco.rodar('update contas set uso = max(uso - ?, 0) where id = ?', bytes, id),

    async remover(id) {
      const c = conta(id);
      if (c.tipo !== 'hd') await google.revogar(cofre.abrir(c.refresh)); // no HD, os arquivos ficam onde estão
      acessos.delete(id);
      banco.rodar('delete from contas where id = ?', id);
    },
  };
}
