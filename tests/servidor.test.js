import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { test } from 'node:test';
import { ambiente, CREDENCIAL } from './ajuda.js';

async function ligado(t, emails) {
  const a = await ambiente(t, emails);
  await new Promise((r) => a.painel.servidor.listen(0, '127.0.0.1', r));
  await new Promise((r) => a.painel.servidorExterno.listen(0, '127.0.0.1', r));
  const porta = a.painel.servidor.address().port;
  const fora = a.painel.servidorExterno.address().port;
  a.aparelho = `aparelho=${a.painel.aparelhos.parear(a.painel.aparelhos.convidar().codigo, 'Teste')}`;
  a.pedir = (metodo, caminho, { corpo, cab = {}, externo = 'x-forwarded-for' in cab && 'host' in cab, cookie = externo ? `${a.cookie}; ${a.aparelho}` : a.cookie } = {}) => new Promise((ok, erro) => {
    const r = http.request({ port: externo ? fora : porta, host: '127.0.0.1', method: metodo, path: caminho, headers: { ...(metodo !== 'GET' && { 'x-painel': '1' }), ...(cookie && { cookie }), ...cab } }, async (res) => {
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
  for (const [m, c] of [['GET', '/api/fotos'], ['GET', '/api/contas'], ['GET', '/api/arquivos?busca=a'], ['POST', '/api/envios'], ['GET', '/api/arquivos/1/x/baixar'], ['GET', '/api/arquivos/1/x/miniatura'], ['DELETE', '/api/arquivos/1/x'], ['DELETE', '/api/contas/1'], ['POST', '/api/credencial']]) {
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

test('apagar é permanente, só do arquivo escolhido, e devolve o espaço', async (t) => {
  const a = await ligado(t, { 'a@gmail.com': { uso: 5000 } });
  await a.criarSenha();
  const id = a.ids['a@gmail.com'];
  const foto = a.drive.por('a@gmail.com', { name: 'apagar.jpg' }, crypto.randomBytes(1000));
  const fica = a.drive.por('a@gmail.com', { name: 'fica.jpg' }, crypto.randomBytes(10));
  const pasta = a.drive.por('a@gmail.com', { name: 'Família', mimeType: a.drive.PASTA });
  await a.painel.indice.sincronizar(id);
  const no = a.drive.contas.get('a@gmail.com').arquivos;
  const url = `/api/arquivos/${id}/${foto.id}`;
  assert.equal((await a.pedir('DELETE', url, { cookie: '' })).status, 401);
  assert.equal((await a.pedir('DELETE', url, { cab: { 'x-painel': '0' } })).status, 403);
  assert.equal((await a.pedir('DELETE', url, { cab: a.fora, cookie: a.cookie })).status, 403); // celular não autorizado
  assert.ok(no.has(foto.id));
  assert.equal((await a.pedir('DELETE', `/api/arquivos/${id}/${pasta.id}`)).json.codigo, 'pasta');
  assert.equal((await a.pedir('DELETE', url, { cab: a.fora })).status, 200);
  assert.ok(!no.has(foto.id) && no.has(fica.id) && no.has(pasta.id));
  assert.deepEqual(a.painel.indice.fotos().itens.map((f) => f.nome), ['fica.jpg']);
  assert.equal(a.painel.contas.listar()[0].uso, 4000);
  assert.equal((await a.pedir('DELETE', url)).status, 404);
});

test('resposta perdida ao apagar não vira erro', async (t) => {
  const a = await ligado(t, { 'a@gmail.com': {} });
  await a.criarSenha();
  const foto = a.drive.por('a@gmail.com', { name: 'x.jpg' });
  await a.painel.indice.sincronizarTodas();
  a.drive.falhas.apagar = 'depois';
  assert.equal((await a.pedir('DELETE', `/api/arquivos/1/${foto.id}`)).status, 200);
  assert.equal(a.painel.indice.fotos().itens.length, 0);
});

test('conta ligada com a permissão antiga só apaga o que o painel enviou, até ser liberada', async (t) => {
  const a = await ligado(t, { 'a@gmail.com': {} });
  await a.criarSenha();
  const id = a.ids['a@gmail.com'];
  a.painel.banco.rodar('alter table contas drop column apaga'); // banco de antes desta versão
  a.drive.contas.get('a@gmail.com').total = false;
  const { servidor, servidorExterno } = a.painel;
  for (const s of [servidor, servidorExterno]) { s.closeAllConnections(); await new Promise((r) => s.close(r)); }
  a.reiniciar();
  assert.equal(a.painel.contas.listar()[0].apaga, 0);
  const antigo = a.drive.por('a@gmail.com', { name: 'antigo.jpg' });
  const novo = a.drive.por('a@gmail.com', { name: 'novo.jpg', appProperties: { painel: '1' } });
  await a.painel.indice.sincronizar(id);
  const antes = a.drive.pedidos.length;
  await assert.rejects(a.painel.arquivos.apagar(id, antigo.id), { codigo: 'liberar' });
  assert.ok(!a.drive.pedidos.slice(antes).some((p) => p.startsWith('DELETE')));
  await a.painel.arquivos.apagar(id, novo.id);
  assert.match(a.painel.contas.iniciarLogin('http://x', 'a@gmail.com'), /login_hint=a%40gmail\.com/);
  assert.equal(await a.ligar('a@gmail.com'), id);
  await a.painel.arquivos.apagar(id, antigo.id);
  assert.equal(a.drive.contas.get('a@gmail.com').arquivos.size, 0);
});

test('pedido estragado não derruba o servidor', async (t) => {
  const a = await ligado(t);
  await a.criarSenha();
  assert.equal((await a.pedir('POST', '/api/envios', { corpo: Buffer.from('{ruim') })).status, 400);
  assert.equal((await a.pedir('GET', '/api/arquivos/1/%E0%A4%A/baixar')).status, 400);
  assert.equal((await a.pedir('GET', '/..%2f..%2fpackage.json')).status, 404);
  assert.equal((await a.pedir('GET', '/api/estado')).status, 200);
});

test('pelo endereço público, aparelho não autorizado não vê nem a tela de senha', async (t) => {
  const a = await ligado(t, { 'a@gmail.com': {} });
  await a.criarSenha();
  const foto = a.drive.por('a@gmail.com', { name: 'x.jpg' });
  await a.painel.indice.sincronizarTodas();
  const base = `/api/arquivos/1/${foto.id}`;
  for (const cookie of ['', a.cookie, `${a.cookie}; aparelho=inventado`]) {
    for (const [m, c] of [['GET', '/'], ['GET', '/index.html'], ['GET', '/app.js'], ['GET', '//parear'], ['GET', '/parear/../app.js'], ['GET', '/%70arear'], ['GET', '/oauth/retorno'], ['GET', '/api/estado'], ['GET', '/api/fotos'], ['GET', `${base}/baixar`], ['GET', `${base}/miniatura`], ['POST', '/api/entrar'], ['POST', '/api/senha'], ['POST', '/api/convites'], ['GET', '/api/parear'], ['POST', '/parear'], ['PUT', '/api/envios/x?inicio=0'], ['HEAD', '/']]) {
      const r = await a.pedir(m, c, { cab: a.fora, cookie, corpo: m === 'POST' ? { senha: 'senha-de-teste' } : undefined });
      assert.equal(r.status, 403, `${m} ${c} com "${cookie}"`);
    }
  }
  for (const c of ['/parear', '/montar', '/montar.js', '/passos.js']) assert.equal((await a.pedir('GET', c, { cab: a.fora, cookie: '' })).status, 200, c);
  for (let i = 0; i < 10; i++) await a.pedir('POST', '/api/entrar', { cab: a.fora, cookie: '', corpo: { senha: `chute${i}` } });
  // senhas tentadas por estranhos não bloqueiam o dono
  assert.equal((await a.pedir('POST', '/api/entrar', { corpo: { senha: 'senha-de-teste' } })).status, 200);
});

test('a porta pública nunca é tratada como este computador', async (t) => {
  const a = await ligado(t);
  await a.criarSenha();
  const local = `127.0.0.1:${a.painel.servidor.address().port}`;
  for (const cab of [{ host: local }, { host: 'site-ruim.com' }, { host: `127.0.0.1:${a.painel.servidorExterno.address().port}` }]) {
    assert.equal((await a.pedir('GET', '/api/estado', { externo: true, cab })).status, 421);
  }
  const soHost = { cab: { host: 'pc.rede.ts.net' }, externo: true };
  assert.equal((await a.pedir('POST', '/api/convites', soHost)).status, 403);
  assert.equal((await a.pedir('GET', '/api/estado', soHost)).json.local, false);
  assert.equal((await a.pedir('GET', '/api/estado', { cab: { host: 'pc.rede.ts.net' } })).status, 421); // e a porta local não atende a internet
});

test('QR code vale uma vez, vence, e o aparelho ainda precisa da senha', async (t) => {
  const a = await ligado(t);
  await a.criarSenha();
  const convite = async () => new URL((await a.pedir('POST', '/api/convites')).json.link).hash.slice(1);
  const parear = (codigo) => a.pedir('POST', '/api/parear', { cab: a.fora, cookie: '', corpo: { codigo, nome: 'Celular novo' } });
  const velho = await convite();
  const codigo = await convite();
  assert.equal((await parear(velho)).status, 403); // gerar outro cancela o anterior
  const r = await parear(codigo);
  assert.equal(r.status, 200);
  for (const x of ['HttpOnly', 'Secure', 'SameSite=Lax']) assert.ok(r.cab['set-cookie'][0].includes(x), x);
  assert.equal((await parear(codigo)).status, 403);
  assert.equal((await parear({ $ne: 1 })).status, 403);
  const cookie = r.cab['set-cookie'][0].split(';')[0];
  assert.equal((await a.pedir('GET', '/api/estado', { cab: a.fora, cookie })).json.logado, false);
  assert.equal((await a.pedir('GET', '/api/fotos', { cab: a.fora, cookie })).status, 401);
  assert.equal((await a.pedir('POST', '/api/entrar', { cab: a.fora, cookie, corpo: { senha: 'senha-de-teste' } })).status, 200);
});

test('bloquear um celular corta só ele, na hora, e só pelo computador', async (t) => {
  const a = await ligado(t);
  await a.criarSenha();
  const outro = `aparelho=${a.painel.aparelhos.parear(a.painel.aparelhos.convidar().codigo, 'Perdido')}`;
  const ver = (ap) => a.pedir('GET', '/api/fotos', { cab: a.fora, cookie: `${a.cookie}; ${ap}` });
  assert.equal((await ver(outro)).status, 200);
  const { id } = (await a.pedir('GET', '/api/aparelhos')).json.aparelhos.find((x) => x.nome === 'Perdido');
  assert.equal((await a.pedir('DELETE', `/api/aparelhos/${id}`, { cab: a.fora })).status, 403);
  assert.equal((await a.pedir('DELETE', `/api/aparelhos/${id}`)).status, 200);
  assert.equal((await ver(outro)).status, 403);
  assert.equal((await ver(a.aparelho)).status, 200);
});

test('código de convite vencido é recusado', async (t) => {
  const { criarAparelhos } = await import('../src/aparelhos.js');
  const a = await ambiente(t, {});
  let hora = 1e12;
  const ap = criarAparelhos({ banco: a.painel.banco, agora: () => hora });
  const { codigo } = ap.convidar();
  hora += 20 * 60000 + 1;
  assert.throws(() => ap.parear(codigo, 'x'), { codigo: 'convite' });
});

const formulario = (bytes, nome = 'IMG_0001.HEIC', mime = 'image/heic') => Buffer.concat([Buffer.from(`--xyz\r\nContent-Disposition: form-data; name="foto"; filename="${nome}"\r\nContent-Type: ${mime}\r\n\r\n`), bytes, Buffer.from('\r\n--xyz--\r\n')]);
async function comAtalho(t, emails = { 'a@gmail.com': {} }) {
  const a = await ligado(t, emails);
  await a.criarSenha();
  const u = new URL((await a.pedir('POST', '/api/atalhos', { cab: a.fora })).json.link);
  a.caminho = u.pathname + u.search;
  a.k = u.searchParams.get('k');
  a.atalho = (corpo, tipo = 'multipart/form-data; boundary=xyz', caminho = a.caminho) => a.pedir('POST', caminho, { cab: { host: 'pc.rede.ts.net', 'content-type': tipo, 'content-length': corpo.length, 'x-painel': '' }, externo: true, cookie: '', corpo });
  a.no = () => [...a.drive.contas.values()].flatMap((c) => [...c.arquivos.values()]).filter((f) => f.appProperties?.painel === '1' && !f.trashed);
  return a;
}

test('atalho do iPhone: formulário e arquivo direto chegam inteiros, com nome, tipo e data', async (t) => {
  const a = await comAtalho(t);
  const foto = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic....2024:05:06 07:08:09'), crypto.randomBytes(9e6), Buffer.from('\r\n--xyz')]);
  assert.equal(String((await a.atalho(formulario(foto, 'Praia é 1.HEIC'))).dados), 'SALVO ok');
  const [f] = a.no();
  assert.ok(f.dados.equals(foto));
  assert.deepEqual([f.name, f.mimeType, f.createdTime], ['Praia é 1.HEIC', 'image/heic', new Date(2024, 4, 6, 7, 8, 9).toISOString()]);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), crypto.randomBytes(1000)]);
  assert.equal(String((await a.atalho(jpg, 'application/octet-stream')).dados), 'SALVO ok');
  assert.match(a.no().find((x) => x.mimeType === 'image/jpeg').name, /^iPhone .*\.jpg$/);
  assert.equal(String((await a.atalho(formulario(foto))).dados), 'SALVO repetidas');
  assert.equal(a.no().length, 2);
  const { quando, ...u } = (await a.pedir('GET', '/api/atalhos')).json.ultimo;
  assert.deepEqual(u, { ok: 2, repetidas: 1, falhas: 0, erro: null });
});

test('atalho do iPhone: vídeo grande passa em partes e não se repete', async (t) => {
  const a = await comAtalho(t);
  const video = Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('ftypqt  '), crypto.randomBytes(70 * 1024 * 1024)]);
  a.drive.falhas.envio = [null, 'metade', 'depois'];
  assert.equal(String((await a.atalho(formulario(video, 'IMG_9.MOV', 'video/quicktime'))).dados), 'SALVO ok');
  assert.ok(a.no()[0].dados.equals(video));
  assert.equal(String((await a.atalho(formulario(video, 'IMG_9.MOV', 'video/quicktime'))).dados), 'SALVO repetidas');
  assert.equal(a.no().length, 1);
});

test('atalho do iPhone: várias fotos juntas, vazio ou cortado não viram arquivo estragado', async (t) => {
  const a = await comAtalho(t);
  const um = formulario(Buffer.from('aaa'));
  assert.equal((await a.atalho(Buffer.concat([um.subarray(0, -4), Buffer.from('\r\nContent-Disposition: form-data; name="b"; filename="b.jpg"\r\n\r\nbbb\r\n--xyz--\r\n')]))).status, 400);
  assert.equal((await a.atalho(formulario(Buffer.alloc(0)))).status, 400);
  assert.equal((await a.atalho(Buffer.from('oi'))).status, 400);
  await assert.rejects(new Promise((ok, erro) => {
    const r = http.request({ port: a.painel.servidorExterno.address().port, host: '127.0.0.1', method: 'POST', path: a.caminho, headers: { host: 'pc.rede.ts.net', 'content-type': 'image/jpeg', 'content-length': 5000 } }, ok);
    r.on('error', erro);
    r.write('metade', () => setTimeout(() => r.destroy(new Error('caiu')), 50));
  }), /caiu/);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(a.no().length, 0);
  assert.equal(a.painel.atalho.ultimo().falhas, 4);
});

test('a chave do atalho só envia, só pela porta pública, e pode ser bloqueada', async (t) => {
  const a = await comAtalho(t);
  const foto = formulario(Buffer.from('foto'));
  for (const c of ['/api/atalho', '/api/atalho?k=', '/api/atalho?k=inventada', `/api/atalho?k=${a.aparelho.split('=')[1]}`]) assert.equal((await a.atalho(foto, undefined, c)).status, 403, c);
  // como cookie de aparelho, ou em outra rota, não abre nada
  assert.equal((await a.pedir('GET', '/api/fotos', { cab: a.fora, cookie: `${a.cookie}; aparelho=${a.k}` })).status, 403);
  assert.equal((await a.pedir('GET', a.caminho, { cab: a.fora, cookie: '' })).status, 403);
  assert.equal((await a.pedir('GET', `/api/fotos?k=${a.k}`, { cab: a.fora, cookie: '' })).status, 403);
  assert.equal((await a.pedir('POST', '/api/atalhos', { cab: a.fora, cookie: a.aparelho })).status, 401); // criar chave exige a senha
  const { id } = (await a.pedir('GET', '/api/aparelhos')).json.aparelhos.find((x) => x.tipo === 'atalho');
  await a.pedir('DELETE', `/api/aparelhos/${id}`);
  assert.equal((await a.atalho(foto)).status, 403);
  assert.equal(a.no().length, 0);
});

test('atalho do iPhone: só responde SALVO se a cópia existir no Drive agora', async (t) => {
  const a = await comAtalho(t);
  const foto = formulario(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), crypto.randomBytes(500)]), 'a.jpg', 'image/jpeg');
  assert.equal(String((await a.atalho(foto)).dados), 'SALVO ok');
  a.no()[0].trashed = true; // foi para a lixeira do Drive e o painel ainda não sabe
  assert.equal(String((await a.atalho(foto)).dados), 'SALVO ok');
  assert.equal(a.no().length, 1);
  assert.equal(String((await a.atalho(foto)).dados), 'SALVO repetidas');
  // vídeo com mesmo nome e tamanho, mas outro conteúdo, nunca é dado como guardado
  const video = (x) => formulario(Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('ftypqt  '), Buffer.alloc(65 * 1024 * 1024, x)]), 'V.MOV', 'video/quicktime');
  assert.equal(String((await a.atalho(video(1))).dados), 'SALVO ok');
  assert.equal(String((await a.atalho(video(1))).dados), 'SALVO repetidas');
  const r = await a.atalho(video(2));
  assert.equal(r.status, 409);
  assert.doesNotMatch(String(r.dados), /salvo/i);
  a.drive.falhas.envio = Array(40).fill('antes');
  assert.doesNotMatch(String((await a.atalho(formulario(crypto.randomBytes(400)))).dados), /salvo/i);
});

test('atalho do iPhone com HD: SALVO só com as duas cópias conferidas', async (t) => {
  const a = await comAtalho(t);
  await a.porHd('E');
  const foto = (n) => formulario(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(500, n)]), `${n}.jpg`, 'image/jpeg');
  assert.equal(String((await a.atalho(foto(1))).dados), 'SALVO ok');
  assert.equal(a.no().length, 1);
  assert.equal(String((await a.atalho(foto(1))).dados), 'SALVO repetidas');
  a.no()[0].trashed = true; // a cópia do Google sumiu: refaz antes de dizer que está salvo
  assert.equal(String((await a.atalho(foto(1))).dados), 'SALVO repetidas');
  assert.equal(a.no().length, 1);
  a.drive.contas.get('a@gmail.com').limite = 1;
  a.painel.banco.rodar('update contas set espaco_em = 0');
  const r = await a.atalho(foto(2)); // só coube no HD
  assert.equal(r.status, 200);
  assert.match(String(r.dados), /^RECEBIDO/);
  assert.doesNotMatch(String(r.dados), /salvo/i);
  a.drive.contas.get('a@gmail.com').limite = 1e12;
  a.painel.banco.rodar('update contas set espaco_em = 0');
  a.mover('E', 'fora-E'); // sem o HD, uma cópia só: não libera apagar
  await a.painel.olharHd();
  assert.doesNotMatch(String((await a.atalho(foto(3))).dados), /salvo/i);
  assert.doesNotMatch(String((await a.atalho(foto(1))).dados), /salvo/i);
});

test('HD: só o computador liga um disco; baixar em pedaços funciona', async (t) => {
  const a = await ligado(t, {});
  await a.criarSenha();
  const { raiz, id } = await a.porHd();
  assert.equal((await a.pedir('GET', '/api/discos', { cab: a.fora })).status, 403);
  assert.equal((await a.pedir('POST', '/api/discos', { cab: a.fora, corpo: { raiz } })).status, 403);
  assert.equal((await a.pedir('GET', '/api/discos')).json.discos[0].ligado, true);
  assert.equal((await a.pedir('POST', '/api/discos', { corpo: { raiz: 'C:\\' } })).status, 404);
  assert.equal((await a.pedir('POST', '/api/discos', { corpo: { raiz } })).status, 409);
  const e = await a.painel.envio.iniciar({ nome: 'v.mp4', mime: 'video/mp4', tamanho: 10 });
  await a.painel.envio.receberParte(e.id, 0, Buffer.from('0123456789'));
  const f = a.painel.indice.fotos().itens[0];
  const caminho = `/api/arquivos/${id}/${f.id}`;
  assert.equal(String((await a.pedir('GET', `${caminho}/ver`)).dados), '0123456789');
  const r = await a.pedir('GET', `${caminho}/ver`, { cab: { range: 'bytes=2-4' } });
  assert.deepEqual([r.status, String(r.dados)], [206, '234']);
  assert.equal(String((await a.pedir('GET', `${caminho}/ver`, { cab: { range: 'bytes=-3' } })).dados), '789');
  assert.equal((await a.pedir('GET', `${caminho}/ver`, { cab: { range: 'bytes=50-' } })).status, 416);
});
