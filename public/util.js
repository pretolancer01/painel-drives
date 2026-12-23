export const $ = (s) => document.querySelector(s);

export function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...filhos.filter((f) => f !== null && f !== undefined && f !== false));
  return e;
}

export async function api(metodo, caminho, corpo) {
  let r;
  try {
    r = await fetch(caminho, { method: metodo, headers: metodo === 'GET' ? {} : { 'x-painel': '1' }, body: corpo instanceof Blob || corpo === undefined ? corpo : JSON.stringify(corpo) });
  } catch { throw Object.assign(new Error('Sem conexão com o computador do painel.'), { codigo: 'sem-conexao' }); }
  const j = await r.json().catch(() => ({ erro: 'O computador do painel não respondeu.', codigo: 'sem-conexao' }));
  if (r.ok && !j.codigo) return j;
  if (r.status === 401 && j.codigo === 'entrar') location.reload();
  throw Object.assign(new Error(j.erro), { codigo: j.codigo });
}

let apagar;
export function recado(texto) {
  const r = $('#recado');
  r.textContent = texto;
  r.hidden = false;
  clearTimeout(apagar);
  apagar = setTimeout(() => { r.hidden = true; }, 6000);
}
// mostra o erro em vez de falhar em silêncio
export const tentar = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { recado(e.message); } };

export function tamanho(n) {
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1000 && i < 4) { n /= 1024; i++; }
  return `${n.toLocaleString('pt-BR', { maximumFractionDigits: i > 1 && n < 100 ? 1 : 0 })} ${u[i]}`;
}
export const quando = (ms) => new Date(ms).toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' });
export const link = (a, acao) => `/api/arquivos/${a.conta}/${encodeURIComponent(a.id)}/${acao}`;
export const ehMidia = (a) => /^(image|video)\//.test(a.mime);
