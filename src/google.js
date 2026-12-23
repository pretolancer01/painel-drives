// Conversa com o Google: login (OAuth com PKCE) e chamadas com novas tentativas.
import { PERMISSOES } from './config.js';

export class ErroPainel extends Error {
  constructor(status, codigo, mensagem) { super(mensagem); this.status = status; this.codigo = codigo; }
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

export function lerCredencial(texto) {
  let c;
  try { c = JSON.parse(texto); } catch { throw new ErroPainel(400, 'credencial', 'Este arquivo não é um JSON válido.'); }
  if (c?.web) throw new ErroPainel(400, 'credencial', 'Esta credencial é do tipo "Web". Crie uma do tipo "App para computador" (Desktop app).');
  const { client_id: id, client_secret: segredo } = c?.installed || {};
  if (typeof id !== 'string' || typeof segredo !== 'string') throw new ErroPainel(400, 'credencial', 'Este arquivo não é a credencial baixada do Google.');
  return { id, segredo };
}

export function criarGoogle({ urls, credencial, esperar = pausa }) {
  const precisa = () => {
    const c = credencial();
    if (!c) throw new ErroPainel(409, 'sem-credencial', 'Falta escolher o arquivo da credencial do Google.');
    return c;
  };

  async function token(campos) {
    const { id, segredo } = precisa();
    const r = await pedir(urls.token, {
      method: 'POST', body: new URLSearchParams({ client_id: id, client_secret: segredo, ...campos }).toString(),
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    if (j.error === 'invalid_grant') throw new ErroPainel(401, 'reautorizar', 'O Google pediu para entrar de novo nesta conta.');
    throw new ErroPainel(502, 'google', `O Google recusou o login (${j.error || r.status}).`);
  }

  // Repete em falha de rede, limite de uso e erro do servidor. Só use com corpo em memória.
  async function pedir(url, opcoes = {}, tentativas = 4) {
    for (let n = 1; ; n++) {
      let r;
      try { r = await fetch(url, opcoes); } catch (e) {
        if (opcoes.signal?.aborted) throw e;
        if (n >= tentativas) throw new ErroPainel(503, 'sem-conexao', 'Sem conexão com o Google. Tente de novo em instantes.');
        await esperar(400 * 2 ** n);
        continue;
      }
      let repetir = r.status === 429 || r.status >= 500;
      if (r.status === 403) repetir = /rateLimitExceeded/i.test(await r.clone().text());
      if (!repetir || n >= tentativas) return r;
      await r.body?.cancel();
      await esperar(400 * 2 ** n);
    }
  }

  return {
    urls, pedir,
    urlDeLogin({ redirect, state, desafio, email }) {
      return `${urls.login}?${new URLSearchParams({
        client_id: precisa().id, redirect_uri: redirect, response_type: 'code', scope: PERMISSOES.join(' '),
        access_type: 'offline', prompt: email ? 'consent' : 'consent select_account', ...(email && { login_hint: email }), state,
        code_challenge: desafio, code_challenge_method: 'S256',
      })}`;
    },
    trocarCodigo: (code, verificador, redirect) => token({ grant_type: 'authorization_code', code, code_verifier: verificador, redirect_uri: redirect }),
    renovar: (refresh) => token({ grant_type: 'refresh_token', refresh_token: refresh }),
    async revogar(valor) {
      await pedir(urls.revogar, { method: 'POST', body: new URLSearchParams({ token: valor }).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } }, 1).catch(() => {});
    },
  };
}
