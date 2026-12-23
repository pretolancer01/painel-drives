// Imita as partes do Google que o painel usa. Só para testes e demonstração.
import crypto from 'node:crypto';
import http from 'node:http';
import { PERMISSOES } from '../src/config.js';

const PASTA = 'application/vnd.google-apps.folder';
const GB = 1024 ** 3;

export async function criarDriveFalso({ miniatura } = {}) {
  const contas = new Map(); // email -> { limite, uso, arquivos: Map, mudancas: [] }
  const sessoes = new Map();
  const acessos = new Map();
  const falhas = { revogadas: new Set(), escopo: PERMISSOES.join(' '), envio: [], pagina: 1000 };
  const pedidos = [];
  let base;

  function adicionarConta(email, { limite = 15 * GB, uso = 0 } = {}) {
    contas.set(email, { email, limite, uso, arquivos: new Map(), mudancas: [] });
  }
  function por(email, f, dados = Buffer.from('')) {
    const id = f.id || crypto.randomUUID();
    const c = contas.get(email);
    const pronto = {
      id, mimeType: 'image/jpeg', createdTime: new Date().toISOString(), parents: [`raiz-${email}`], trashed: false, ownedByMe: true,
      ...(f.mimeType !== PASTA && { size: String(dados.length), md5Checksum: crypto.createHash('md5').update(dados).digest('hex') }),
      ...(/^image|^video/.test(f.mimeType || 'image/jpeg') && { thumbnailLink: `${base}/mini/${id}=s220` }), ...f, dados,
    };
    c.arquivos.set(id, pronto);
    c.mudancas.push(id);
    return pronto;
  }
  const limpo = ({ dados, ...f }) => f;

  const servidor = http.createServer(async (req, res) => {
    const partes = [];
    for await (const p of req) partes.push(p);
    const corpo = Buffer.concat(partes);
    const u = new URL(req.url, base);
    pedidos.push(`${req.method} ${u.pathname}`);
    const json = (d, s = 200, h = {}) => { res.writeHead(s, { 'content-type': 'application/json', ...h }); res.end(JSON.stringify(d)); };
    const erro = (s, reason) => json({ error: { errors: [{ reason }] } }, s);

    if (u.pathname === '/login') { // na demonstração, entra direto na próxima conta ainda não ligada
      const email = [...contas.keys()].find((e) => !contas.get(e).ligada) || [...contas.keys()][0];
      contas.get(email).ligada = true;
      res.writeHead(302, { location: `${u.searchParams.get('redirect_uri')}?${new URLSearchParams({ state: u.searchParams.get('state'), code: email })}` });
      return res.end();
    }
    if (u.pathname === '/token') {
      const f = new URLSearchParams(corpo.toString());
      const email = f.get('code') || f.get('refresh_token').replace('refresh-', '');
      if (falhas.revogadas.has(email)) return json({ error: 'invalid_grant' }, 400);
      const token = crypto.randomUUID();
      if (f.get('code')) contas.get(email).total = falhas.escopo.split(' ').includes('https://www.googleapis.com/auth/drive');
      acessos.set(token, email);
      return json({ access_token: token, expires_in: 3600, scope: falhas.escopo, ...(f.get('code') && { refresh_token: `refresh-${email}` }) });
    }
    if (u.pathname === '/revogar') return json({});
    const c = contas.get(acessos.get((req.headers.authorization || '').replace('Bearer ', '')));
    if (!c) return erro(401, 'authError');

    if (u.pathname.startsWith('/mini/')) {
      const id = u.pathname.slice(6).replace(/=s\d+$/, '');
      const img = miniatura?.(c.arquivos.get(id)) || Buffer.from('mini');
      res.writeHead(200, { 'content-type': 'image/png' });
      return res.end(img);
    }
    if (u.pathname === '/api/about') return json({ user: { emailAddress: c.email, displayName: c.email.split('@')[0] }, storageQuota: { limit: String(c.limite), usage: String(c.uso) } });
    if (u.pathname === '/api/changes/startPageToken') return json({ startPageToken: String(c.mudancas.length) });
    if (u.pathname === '/api/changes') {
      const de = Number(u.searchParams.get('pageToken'));
      return json({ newStartPageToken: String(c.mudancas.length), changes: c.mudancas.slice(de).map((id) => ({ fileId: id, removed: !c.arquivos.has(id), file: c.arquivos.has(id) ? limpo(c.arquivos.get(id)) : undefined })) });
    }
    if (u.pathname === '/api/files/root') return json({ id: `raiz-${c.email}` });
    if (u.pathname === '/api/files' && req.method === 'GET') {
      const q = u.searchParams.get('q');
      const marca = /value='([^']+)'/.exec(q)?.[1];
      let l = [...c.arquivos.values()].filter((f) => !f.trashed && f.ownedByMe);
      if (marca) l = l.filter((f) => f.appProperties?.painelPasta === marca);
      const de = Number(u.searchParams.get('pageToken') || 0);
      return json({ files: l.slice(de, de + falhas.pagina).map(limpo), ...(de + falhas.pagina < l.length && { nextPageToken: String(de + falhas.pagina) }) });
    }
    if (u.pathname === '/api/files' && req.method === 'POST') { const m = JSON.parse(corpo); return json(limpo(por(c.email, { ...m, parents: m.parents || [`raiz-${c.email}`] }))); }
    const alvo = /^\/api\/files\/([^/]+)(\/export)?$/.exec(u.pathname);
    if (alvo) {
      const f = c.arquivos.get(decodeURIComponent(alvo[1]));
      if (!f) return erro(404, 'notFound');
      if (req.method === 'DELETE') { // apaga de vez, como o Google: só com permissão total ou se o app criou
        if (!c.total && f.appProperties?.painel !== '1') return erro(403, 'appNotAuthorizedToFile');
        c.arquivos.delete(f.id); c.mudancas.push(f.id); c.uso -= Number(f.size || 0);
        if (falhas.apagar === 'depois') { falhas.apagar = null; return req.socket.destroy(); }
        res.writeHead(204);
        return res.end();
      }
      if (req.method === 'PATCH') {
        if (f.appProperties?.painel !== '1') return erro(403, 'appNotAuthorizedToFile');
        Object.assign(f, JSON.parse(corpo)); c.mudancas.push(f.id);
        return json(limpo(f));
      }
      if (alvo[2]) { res.writeHead(200, { 'content-type': 'application/pdf' }); return res.end('%PDF'); }
      if (u.searchParams.get('alt') !== 'media') return json(limpo(f));
      const r = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
      if (!r) { res.writeHead(200, { 'content-type': f.mimeType, 'content-length': f.dados.length }); return res.end(f.dados); }
      const fim = r[2] ? Number(r[2]) : f.dados.length - 1;
      res.writeHead(206, { 'content-type': f.mimeType, 'content-range': `bytes ${r[1]}-${fim}/${f.dados.length}`, 'content-length': fim - r[1] + 1 });
      return res.end(f.dados.subarray(+r[1], fim + 1));
    }

    if (u.pathname === '/envio/files') {
      const meta = JSON.parse(corpo);
      if (!c.arquivos.has(meta.parents[0]) || c.arquivos.get(meta.parents[0]).trashed) return erro(404, 'notFound');
      const id = crypto.randomUUID();
      sessoes.set(id, { email: c.email, meta, total: Number(req.headers['x-upload-content-length']), dados: Buffer.alloc(0) });
      res.writeHead(200, { location: `${base}/sessao/${id}` });
      return res.end();
    }
    const s = sessoes.get(u.pathname.replace('/sessao/', ''));
    if (!s) return erro(404, 'notFound');
    if (req.method === 'DELETE') { sessoes.delete(u.pathname.replace('/sessao/', '')); return erro(499, 'cancelado'); }
    const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(req.headers['content-range']);
    const falha = m && falhas.envio.shift();
    if (falha === 'antes') return req.socket.destroy(); // caiu antes de guardar
    if (m && !s.pronto) {
      if (Number(m[1]) !== s.dados.length) return erro(400, 'posicao');
      if (Number(m[2]) + 1 < s.total && corpo.length % 262144) return erro(400, 'multiplo');
      s.dados = Buffer.concat([s.dados, falha === 'metade' ? corpo.subarray(0, 262144) : corpo]);
    }
    if (s.dados.length === s.total && !s.pronto) {
      const dados = falhas.corromper ? Buffer.concat([Buffer.from('X'), s.dados.subarray(1)]) : s.dados;
      s.pronto = por(s.email, s.meta, dados);
      c.uso += s.total;
    }
    if (falha === 'depois') return req.socket.destroy(); // guardou, mas a resposta se perdeu
    if (s.pronto) return json(limpo(s.pronto));
    res.writeHead(308, s.dados.length ? { range: `bytes=0-${s.dados.length - 1}` } : {});
    return res.end();
  });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${servidor.address().port}`;
  return {
    contas, sessoes, falhas, pedidos, adicionarConta, por, PASTA,
    urls: { login: `${base}/login`, token: `${base}/token`, revogar: `${base}/revogar`, api: `${base}/api`, envio: `${base}/envio`, miniaturas: new RegExp(`^${base}/`) },
    fechar: () => { servidor.closeAllConnections(); return new Promise((r) => servidor.close(r)); },
  };
}
