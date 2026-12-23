import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lerCredencial } from '../src/google.js';
import { dataDoArquivo } from '../src/indice.js';
import { ambiente } from './ajuda.js';

test('junta as fotos de todas as contas por data, em páginas, sem repetir nem pular', async (t) => {
  const a = await ambiente(t);
  const mesma = '2026-05-05T10:00:00Z';
  for (let i = 0; i < 25; i++) a.drive.por(i % 2 ? 'a@gmail.com' : 'b@gmail.com', { name: `f${i}.jpg`, createdTime: i < 10 ? mesma : new Date(Date.UTC(2026, 0, i)).toISOString() });
  a.drive.por('a@gmail.com', { name: 'nota.pdf', mimeType: 'application/pdf' });
  a.drive.falhas.pagina = 4;
  await a.painel.indice.sincronizarTodas();
  const vistos = [];
  let antes;
  do { const p = a.painel.indice.fotos({ antes, limite: 7 }); vistos.push(...p.itens); antes = p.proximo; } while (antes);
  assert.equal(new Set(vistos.map((f) => f.id)).size, 25);
  assert.equal(vistos.length, 25);
  assert.deepEqual(vistos.map((f) => f.data), vistos.map((f) => f.data).toSorted((x, y) => y - x));
});

test('depois da primeira leitura acompanha novo, apagado e renomeado', async (t) => {
  const a = await ambiente(t, { 'a@gmail.com': {} });
  const id = a.ids['a@gmail.com'];
  const velho = a.drive.por('a@gmail.com', { name: 'velho.jpg' });
  const outro = a.drive.por('a@gmail.com', { name: 'outro.jpg' });
  await a.painel.indice.sincronizar(id);
  const c = a.drive.contas.get('a@gmail.com');
  velho.trashed = true; c.mudancas.push(velho.id);
  outro.name = 'Praça.jpg'; c.mudancas.push(outro.id);
  a.drive.por('a@gmail.com', { name: 'novo.jpg' });
  a.drive.por('a@gmail.com', { name: 'de-outra-pessoa.jpg', ownedByMe: false });
  await a.painel.indice.sincronizar(id);
  assert.deepEqual(a.painel.indice.fotos().itens.map((f) => f.nome).sort(), ['Praça.jpg', 'novo.jpg']);
  assert.equal(a.painel.indice.buscar('PRACA').itens.length, 1);
  assert.equal(a.painel.indice.buscar('100%_').itens.length, 0);
});

test('conta sem autorização é avisada e as outras continuam', async (t) => {
  const a = await ambiente(t);
  a.drive.por('b@gmail.com', { name: 'b.jpg' });
  a.reiniciar(); // esquece os acessos guardados na memória
  a.drive.falhas.revogadas.add('a@gmail.com');
  await a.painel.indice.sincronizarTodas();
  const l = a.painel.contas.listar();
  assert.deepEqual(l.map((c) => c.estado), ['reautorizar', 'ativa']);
  assert.equal(a.painel.indice.fotos().itens.length, 1);
  a.drive.falhas.revogadas.clear();
  assert.equal(await a.ligar('a@gmail.com'), a.ids['a@gmail.com']);
  assert.equal(a.painel.contas.listar()[0].estado, 'ativa');
});

test('recusa conta quando o usuário desmarca uma permissão', async (t) => {
  const a = await ambiente(t, {});
  a.drive.adicionarConta('c@gmail.com');
  a.drive.falhas.escopo = 'https://www.googleapis.com/auth/drive.file';
  await assert.rejects(a.ligar('c@gmail.com'), { codigo: 'permissao' });
  assert.equal(a.painel.contas.listar().length, 0);
});

test('login com código de estado desconhecido ou repetido é recusado', async (t) => {
  const a = await ambiente(t, {});
  a.drive.adicionarConta('c@gmail.com');
  await assert.rejects(a.painel.contas.concluirLogin({ state: 'x', code: 'c@gmail.com' }), { codigo: 'login' });
  const state = new URL(a.painel.contas.iniciarLogin('http://x')).searchParams.get('state');
  await a.painel.contas.concluirLogin({ state, code: 'c@gmail.com' });
  await assert.rejects(a.painel.contas.concluirLogin({ state, code: 'c@gmail.com' }), { codigo: 'login' });
});

test('autorização fica cifrada no banco', async (t) => {
  const a = await ambiente(t, { 'a@gmail.com': {} });
  assert.ok(!JSON.stringify(a.painel.contas.todas()).includes('refresh-a@gmail.com'));
});

test('credencial errada é explicada', () => {
  assert.throws(() => lerCredencial('{"web":{}}'), /computador/);
  assert.throws(() => lerCredencial('oi'), { codigo: 'credencial' });
});

test('data da câmera vale mais que a de criação; data absurda é ignorada', () => {
  const criado = '2026-01-02T00:00:00Z';
  assert.equal(dataDoArquivo({ createdTime: criado, imageMediaMetadata: { time: '2020:03:04 05:06:07' } }), new Date(2020, 2, 4, 5, 6, 7).getTime());
  assert.equal(dataDoArquivo({ createdTime: criado, imageMediaMetadata: { time: '0000:00:00 00:00:00' } }), Date.parse(criado));
});
