import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { test } from 'node:test';
import { ambiente, CREDENCIAL } from './ajuda.js';

async function ligado(t, emails) {
  const a = await ambiente(t, emails);
  await new Promise((r) => a.painel.servidor.listen(0, '127.0.0.1', r));
  const porta = a.painel.servidor.address().port;
  a.pedir = (metodo, caminho, { corpo, cab = {}, cookie = a.cookie } = {}) => new Promise((ok, erro) => {
    const r = http.request({ port: porta, host: '127.0.0.1', method: metodo, path: caminho, headers: { ...(metodo !== 'GET' && { 'x-painel': '1' }), ...(cookie && { cookie }), ...cab } }, async (res) => {
      const p = []; for await (const x of res) p.push(x);
      const dados = Buffer.concat(p);
      let json; try { json = JSON.parse(dados); } catch { /* não é JSON */ }
      ok({ status: res.statusCode, cab: res.headers, dados, json });
    });
    r.on('error', erro);
    r.end(corpo && !Buffer.isBuffer(corpo) ? JSON.stringify(corpo) : corpo);
  });
  a.criarSenha = async () => { const r = await a.pedir('POST', '/api/senha', { corpo: { senha: 'senha-de-teste' } }); a.cookie = r.cab['set-cookie'][0].split(';')[0]; return r; };
  a.fora = { host: 'pc.rede.ts.net', 'x-forwarded-for': '100.64.0.2' };
  return a;
}

test('sem senha nada é mostrado', async (t) => {
  const a = await ligado(t);
  await a.criarSenha();
  for (const [m, c] of [['GET', '/api/fotos'], ['GET', '/api/contas'], ['GET', '/api/arquivos?busca=a'], ['POST', '/api/envios'], ['GET', '/api/arquivos/1/x/baixar'], ['GET', '/api/arquivos/1/x/miniatura'], ['POST', '/api/arquivos/1/x/lixeira'], ['DELETE', '/api/contas/1'], ['POST', '/api/credencial']]) {
    assert.equal((await a.pedir(m, c, { cookie: 'painel=errado' })).status, 401, `${m} ${c}`);
  }
  const e = (await a.pedir('GET', '/api/estado', { cookie: '' })).json;
  assert.equal(e.logado, false);
  assert.ok(!('endereco' in e));
});

test('de fora do PC não dá para criar senha, trocar credencial nem ligar conta', async (t) => {
  const a = await ligado(t);
  assert.equal((await a.pedir('POST', '/api/senha', { corpo: { senha: 'invasor-123' }, cab: a.fora })).status, 403);
  await a.criarSenha();
  assert.equal((await a.pedir('POST', '/api/credencial', { corpo: JSON.parse(CREDENCIAL), cab: a.fora })).status, 403);
  assert.equal((await a.pedir('POST', '/api/contas', { cab: a.fora })).status, 403);
  // fingir o endereço local não adianta, porque o Tailscale marca o pedido
  assert.equal((await a.pedir('POST', '/api/contas', { cab: { 'x-forwarded-for': '100.64.0.2' } })).status, 403);
  assert.equal((await a.pedir('GET', '/api/fotos', { cab: a.fora })).status, 200);
});

test('endereço estranho e pedido vindo de outro site são recusados', async (t) => {
  const a = await ligado(t);
  await a.criarSenha();
  assert.equal((await a.pedir('GET', '/api/fotos', { cab: { host: 'site-ruim.com' } })).status, 421);
  assert.equal((await a.pedir('POST', '/api/atualizar', { cab: { origin: 'https://site-ruim.com' } })).status, 403);
  assert.equal((await a.pedir('POST', '/api/atualizar', { cab: { 'x-painel': '' } })).status, 403);
});

test('cinco senhas erradas bloqueiam, e sessão antiga cai ao trocar a senha', async (t) => {
  const a = await ligado(t);
  await a.criarSenha();
  const velho = a.cookie;
  const trocar = (cookie) => a.pedir('POST', '/api/senha', { corpo: { senha: 'outra-senha-boa' }, cookie });
  assert.equal((await trocar('')).status, 401);
  assert.equal((await trocar(velho)).status, 200);
  assert.equal((await a.pedir('GET', '/api/fotos', { cookie: velho })).status, 401);
  for (let i = 0; i < 5; i++) assert.equal((await a.pedir('POST', '/api/entrar', { corpo: { senha: 'x' } })).status, 401);
  assert.equal((await a.pedir('POST', '/api/entrar', { corpo: { senha: 'outra-senha-boa' } })).status, 429);
});

test('cookie é protegido e exige HTTPS fora do PC', async (t) => {
  const a = await ligado(t);
  await a.criarSenha();
  const c = (await a.pedir('POST', '/api/entrar', { corpo: { senha: 'senha-de-teste' }, cab: a.fora })).cab['set-cookie'][0];
  for (const x of ['HttpOnly', 'SameSite=Lax', 'Secure']) assert.ok(c.includes(x), x);
});

test('baixa com o nome certo, em pedaços, e PDF para documentos do Google', async (t) => {
  const a = await ligado(t);
  await a.criarSenha();
  const id = a.ids['a@gmail.com'];
  const bytes = crypto.randomBytes(5000);
  const f = a.drive.por('a@gmail.com', { name: 'Vídeo "ação" 🎬.mp4', mimeType: 'video/mp4' }, bytes);
  const doc = a.drive.por('a@gmail.com', { name: 'Ata', mimeType: 'application/vnd.google-apps.document' });
  const html = a.drive.por('a@gmail.com', { name: 'x.html', mimeType: 'text/html' }, Buffer.from('<script>1</script>'));
  await a.painel.indice.sincronizarTodas();
  const r = await a.pedir('GET', `/api/arquivos/${id}/${f.id}/baixar`);
  assert.ok(r.dados.equals(bytes));
  assert.ok(r.cab['content-disposition'].includes(`filename*=UTF-8''${encodeURIComponent(f.name)}`));
  const pedaco = await a.pedir('GET', `/api/arquivos/${id}/${f.id}/ver`, { cab: { range: 'bytes=100-199' } });
  assert.equal(pedaco.status, 206);
  assert.ok(pedaco.dados.equals(bytes.subarray(100, 200)));
  assert.ok((await a.pedir('GET', `/api/arquivos/${id}/${doc.id}/baixar`)).cab['content-disposition'].includes('Ata.pdf'));
  assert.equal((await a.pedir('GET', `/api/arquivos/${id}/${html.id}/ver`)).status, 400);
  assert.equal((await a.pedir('GET', `/api/arquivos/${id}/${f.id}/miniatura`)).dados.toString(), 'mini');
});

test('arquivo antigo nunca é apagado; o enviado pelo painel vai para a lixeira', async (t) => {
  const a = await ligado(t, { 'a@gmail.com': {} });
  await a.criarSenha();
  const id = a.ids['a@gmail.com'];
  const antigo = a.drive.por('a@gmail.com', { name: 'antigo.jpg' });
  await a.painel.indice.sincronizar(id);
  const antes = a.drive.pedidos.length;
  assert.equal((await a.pedir('POST', `/api/arquivos/${id}/${antigo.id}/lixeira`)).status, 403);
  assert.ok(!a.drive.pedidos.slice(antes).some((p) => p.startsWith('PATCH')));
  const bytes = crypto.randomBytes(100);
  const e = (await a.pedir('POST', '/api/envios', { corpo: { nome: 'n.jpg', mime: 'image/jpeg', tamanho: 100, data: Date.now() } })).json;
  assert.equal((await a.pedir('PUT', `/api/envios/${e.id}?inicio=0`, { corpo: bytes })).json.estado, 'conferido');
  const novo = a.painel.indice.fotos().itens.find((f) => f.nome === 'n.jpg');
  assert.equal((await a.pedir('POST', `/api/arquivos/${id}/${novo.id}/lixeira`)).status, 200);
  assert.equal(a.drive.contas.get('a@gmail.com').arquivos.get(novo.id).trashed, true);
  assert.equal(antigo.trashed, false);
});

test('pedido estragado não derruba o servidor', async (t) => {
  const a = await ligado(t);
  await a.criarSenha();
  assert.equal((await a.pedir('POST', '/api/envios', { corpo: Buffer.from('{ruim') })).status, 400);
  assert.equal((await a.pedir('GET', '/api/arquivos/1/%E0%A4%A/baixar')).status, 400);
  assert.equal((await a.pedir('GET', '/..%2f..%2fpackage.json')).status, 404);
  assert.equal((await a.pedir('GET', '/api/estado')).status, 200);
});
