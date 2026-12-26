import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { RESERVA } from '../src/config.js';
import { nomeSeguro } from '../src/hd.js';
import { ambiente } from './ajuda.js';
import { png } from './png.js';

const P = 512 * 1024;
const DATA = Date.UTC(2026, 6, 15, 12);
const enviar = async (a, bytes, nome = 'Praia.jpg', mime = 'image/jpeg') => {
  let e = await a.painel.envio.iniciar({ nome, mime, data: DATA, tamanho: bytes.length, repetir: true });
  while (e.estado === 'enviando') e = await a.painel.envio.receberParte(e.id, e.proximo, bytes.subarray(e.proximo, e.proximo + P));
  return e;
};
const noGoogle = (a) => [...a.drive.contas.values()].flatMap((c) => [...c.arquivos.values()]).filter((f) => f.appProperties?.painel === '1' && !f.trashed);
const noHd = (raiz) => fs.readdirSync(path.join(raiz, 'Painel Drives'), { recursive: true, withFileTypes: true }).filter((d) => d.isFile() && !d.name.startsWith('.') && !d.parentPath.includes(`${path.sep}.`)).map((d) => path.join(d.parentPath, d.name));
const fotos = (a) => a.painel.indice.fotos().itens;

test('HD: foto nova vai para o HD, ganha a segunda cópia no Google e aparece uma vez só', async (t) => {
  const a = await ambiente(t);
  const { raiz } = await a.porHd();
  fs.writeFileSync(path.join(raiz, 'meu arquivo.txt'), 'não mexa');
  const bytes = crypto.randomBytes(P * 3 + 77);
  const e = await enviar(a, bytes);
  assert.equal(e.estado, 'conferido');
  assert.equal(e.conta, 'HD 1 TB');
  assert.deepEqual(noHd(raiz), [path.join(raiz, 'Painel Drives', '2026-07', 'Praia.jpg')]);
  assert.ok(fs.readFileSync(noHd(raiz)[0]).equals(bytes));
  assert.equal(fs.statSync(noHd(raiz)[0]).mtimeMs, DATA);
  assert.equal(fotos(a)[0].copias, 1);
  await a.painel.copias.andar();
  assert.equal(noGoogle(a).length, 1);
  assert.ok(noGoogle(a)[0].dados.equals(bytes));
  assert.equal(noGoogle(a)[0].createdTime, new Date(DATA).toISOString());
  assert.equal(fotos(a).length, 1);
  assert.deepEqual([fotos(a)[0].copias, fotos(a)[0].tipo], [2, 'hd']);
  await a.painel.indice.sincronizarTodas(); // reler tudo não muda nada nem copia de novo
  await a.painel.copias.andar();
  assert.equal(fotos(a).length, 1);
  assert.equal(noGoogle(a).length, 1);
  assert.equal(fs.readFileSync(path.join(raiz, 'meu arquivo.txt'), 'utf8'), 'não mexa');
  assert.equal(a.painel.indice.buscar('meu arquivo').itens.length, 0);
});

test('HD: nomes iguais não se sobrescrevem e nomes perigosos ficam dentro da pasta', async (t) => {
  const a = await ambiente(t, {});
  const { raiz, id } = await a.porHd();
  for (const n of ['a.jpg', 'A.JPG', '..\\..\\fora.jpg', '../../fora.jpg', 'CON.jpg', 'x:y?.jpg', '...']) await enviar(a, crypto.randomBytes(50), n);
  assert.equal(noHd(raiz).length, 7);
  assert.deepEqual(fs.readdirSync(raiz), ['Painel Drives']);
  assert.equal(nomeSeguro('nul'), '_nul');
  assert.equal(nomeSeguro(`${'é'.repeat(400)}.heic`).length, 125);
  for (const ruim of ['../../x', '..', '.painel-hd.json', 'a/../../x', 'C:/x', 'a\\b', '']) await assert.rejects(a.painel.hd.lerParte(id, `h${Buffer.from(ruim).toString('base64url')}`, 0, 1), { codigo: 'nao-achei' }, ruim);
});

test('HD desligado: nada some, foto nova vai para o Google e é copiada quando ele volta em outra letra', async (t) => {
  const a = await ambiente(t);
  const { id } = await a.porHd('E');
  await enviar(a, crypto.randomBytes(900), 'só no hd.jpg');
  a.mover('E', 'fora-E');
  await a.painel.olharHd();
  assert.equal(a.painel.contas.conta(id).estado, 'desconectado');
  await a.painel.indice.sincronizarTodas();
  assert.equal(fotos(a).length, 1);
  await assert.rejects(a.painel.indice.sincronizar(id), { codigo: 'desconectado' });
  assert.equal(fotos(a).length, 1);
  const nova = crypto.randomBytes(800);
  assert.match((await enviar(a, nova, 'nova.jpg')).conta, /@gmail/);
  const raiz = a.mover('fora-E', 'G');
  await a.painel.olharHd();
  await a.painel.copias.andar();
  assert.equal(a.painel.contas.conta(id).estado, 'ativa');
  assert.equal(noHd(raiz).length, 2);
  assert.ok(noHd(raiz).some((f) => fs.readFileSync(f).equals(nova)));
  assert.equal(noGoogle(a).length, 2);
  assert.deepEqual(fotos(a).map((f) => [f.tipo, f.copias]), [['hd', 2], ['hd', 2]]);
});

test('HD tirado no meio do envio: o painel avisa, e enviar de novo usa o Google', async (t) => {
  const a = await ambiente(t);
  await a.porHd('E');
  const bytes = crypto.randomBytes(P * 3);
  const pedido = { nome: 'v.mp4', mime: 'video/mp4', data: DATA, tamanho: bytes.length, repetir: true };
  let e = await a.painel.envio.iniciar(pedido);
  e = await a.painel.envio.receberParte(e.id, 0, bytes.subarray(0, P));
  a.mover('E', 'fora-E');
  await assert.rejects(a.painel.envio.receberParte(e.id, P, bytes.subarray(P, P * 2)), { codigo: 'desconectado' });
  assert.match((await a.painel.envio.iniciar(pedido)).conta, /@gmail/);
});

test('HD: envio continua depois de reiniciar, e a resposta final perdida não duplica', async (t) => {
  const a = await ambiente(t, {});
  const { raiz } = await a.porHd();
  const bytes = crypto.randomBytes(P * 2 + 5);
  let e = await a.painel.envio.iniciar({ nome: 'v.mp4', mime: 'video/mp4', data: DATA, tamanho: bytes.length });
  await a.painel.envio.receberParte(e.id, 0, bytes.subarray(0, P));
  a.reiniciar();
  e = await a.painel.envio.consultar(e.id);
  assert.equal(e.proximo, P);
  await a.painel.envio.receberParte(e.id, P, bytes.subarray(P, P * 2));
  // o HD terminou, mas o painel caiu antes de anotar
  const s = a.painel.cofre.abrir(a.painel.banco.um('select sessao from envios').sessao);
  await a.painel.hd.gravar(a.painel.contas.todas()[0].id, s, P * 2, bytes.subarray(P * 2));
  e = await a.painel.envio.receberParte(e.id, P * 2, bytes.subarray(P * 2));
  assert.equal(e.estado, 'conferido');
  assert.equal(noHd(raiz).length, 1);
});

test('HD: arquivo gravado com defeito não vira enviado', async (t) => {
  const a = await ambiente(t, {});
  const { raiz } = await a.porHd();
  const bytes = crypto.randomBytes(P * 2);
  const e = await a.painel.envio.iniciar({ nome: 'v.mp4', mime: 'video/mp4', data: DATA, tamanho: bytes.length });
  await a.painel.envio.receberParte(e.id, 0, bytes.subarray(0, P));
  const dir = path.join(raiz, 'Painel Drives', '.envios');
  const parte = path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.parte')));
  const f = fs.openSync(parte, 'r+'); fs.writeSync(f, Buffer.from([bytes[9] ^ 1]), 0, 1, 9); fs.closeSync(f);
  assert.equal((await a.painel.envio.receberParte(e.id, P, bytes.subarray(P))).estado, 'falhou');
  assert.equal(noHd(raiz).length, 0);
  assert.equal(fotos(a).length, 0);
});

test('apagar tira as duas cópias e elas não voltam; com o HD desligado, recusa', async (t) => {
  const a = await ambiente(t);
  const { raiz } = await a.porHd('E');
  await enviar(a, crypto.randomBytes(700), '1.jpg');
  await enviar(a, crypto.randomBytes(701), '2.jpg');
  await a.painel.copias.andar();
  const [x, y] = fotos(a);
  await a.painel.arquivos.apagar(x.conta, x.id);
  await a.painel.indice.sincronizarTodas();
  await a.painel.copias.andar();
  assert.deepEqual([noHd(raiz).length, noGoogle(a).length, fotos(a).length], [1, 1, 1]);
  a.mover('E', 'fora-E');
  await a.painel.olharHd();
  const [g] = fotos(a); // agora é a do Google que aparece
  assert.deepEqual([g.tipo, g.nome], ['google', y.nome]);
  await assert.rejects(a.painel.arquivos.apagar(g.conta, g.id), { codigo: 'desconectado' });
  assert.equal(noGoogle(a).length, 1);
});

test('foto apagada durante a segunda cópia não reaparece', async (t) => {
  const a = await ambiente(t);
  const { raiz } = await a.porHd();
  await enviar(a, crypto.randomBytes(5000));
  const [f] = fotos(a);
  const copia = a.painel.copias.andar();
  await a.painel.arquivos.apagar(f.conta, f.id);
  await copia;
  await a.painel.copias.andar();
  assert.deepEqual([noHd(raiz).length, noGoogle(a).length, fotos(a).length], [0, 0, 0]);
});

test('Google cheio: fica com uma cópia no HD, e a menor ainda entra', async (t) => {
  const a = await ambiente(t, { 'a@gmail.com': { limite: RESERVA + 5000 } });
  const { raiz } = await a.porHd();
  await enviar(a, crypto.randomBytes(9000), 'grande.jpg');
  await enviar(a, crypto.randomBytes(3000), 'pequena.jpg');
  await a.painel.copias.andar();
  assert.equal(noHd(raiz).length, 2);
  assert.deepEqual(noGoogle(a).map((f) => f.name), ['pequena.jpg']);
  const s = a.painel.copias.situacao();
  assert.deepEqual([s.total, s.faltam], [2, 1]);
  assert.match(s.motivo, /espaço/);
});

test('arquivo colocado, trocado ou tirado da pasta pelo Windows é percebido', async (t) => {
  const a = await ambiente(t, {});
  const { raiz, id } = await a.porHd();
  const f = path.join(raiz, 'Painel Drives', 'Viagem', 'x.HEIC');
  fs.mkdirSync(path.dirname(f));
  fs.writeFileSync(f, 'um');
  await a.painel.indice.sincronizar(id);
  assert.deepEqual([fotos(a)[0].nome, fotos(a)[0].mime], ['x.HEIC', 'image/heic']);
  assert.deepEqual(a.painel.indice.pasta({ conta: id }).itens.map((i) => i.nome), ['Viagem']);
  const antes = a.painel.banco.um("select md5 from arquivos where nome = 'x.HEIC'").md5;
  fs.writeFileSync(f, 'dois');
  await a.painel.indice.sincronizar(id);
  assert.notEqual(a.painel.banco.um("select md5 from arquivos where nome = 'x.HEIC'").md5, antes);
  fs.rmSync(path.dirname(f), { recursive: true });
  await a.painel.indice.sincronizar(id);
  assert.equal(fotos(a).length, 0);
});

test('miniatura de foto que só está no HD é feita aqui', async (t) => {
  const a = await ambiente(t, {});
  await a.porHd();
  await enviar(a, png(500, (x, y) => [x * 255, y * 255, 90]), 'f.png', 'image/png');
  const [f] = fotos(a);
  const m = await a.painel.arquivos.miniatura(f.conta, f.id, 360);
  assert.match(m.tipo, /^image\/(jpeg|png)$/);
  assert.ok(m.dados.length > 100);
  await a.painel.arquivos.apagar(f.conta, f.id);
});

test('tirar o HD do painel não apaga nada, e ligar de novo reconhece tudo', async (t) => {
  const a = await ambiente(t, {});
  const { raiz, id } = await a.porHd();
  await enviar(a, crypto.randomBytes(100));
  await assert.rejects(a.painel.hd.conectar(raiz), { codigo: 'disco' });
  await a.painel.contas.remover(id);
  assert.equal(noHd(raiz).length, 1);
  const outro = await a.painel.hd.conectar(raiz);
  await a.painel.indice.sincronizar(outro);
  assert.equal(fotos(a).length, 1);
});
