import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';
import { RESERVA } from '../src/config.js';
import { MD5 } from '../src/md5.js';
import { ambiente } from './ajuda.js';

const P = 512 * 1024;
const md5 = (b) => crypto.createHash('md5').update(b).digest('hex');
const dados = { nome: 'Praia "verão" 🏖️.jpg', mime: 'image/jpeg', data: Date.UTC(2026, 6, 15) };

async function enviarTudo(a, bytes, e, aoPassar = () => {}) {
  for (let voltas = 0; e.estado === 'enviando'; voltas++) {
    assert.ok(voltas < 40, 'não terminou');
    try { e = await a.painel.envio.receberParte(e.id, e.proximo, bytes.subarray(e.proximo, e.proximo + P)); } catch { e = await a.painel.envio.consultar(e.id); }
    aoPassar(e);
  }
  return e;
}
const enviados = (a) => [...a.drive.contas.values()].flatMap((c) => [...c.arquivos.values()]).filter((f) => f.appProperties?.painel === '1' && !f.trashed);

test('MD5 próprio é igual ao do Node, inclusive guardando o estado no meio', () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 1000, 300001]) {
    const b = crypto.randomBytes(n);
    const meio = new MD5().atualizar(b.subarray(0, n / 3));
    assert.equal(new MD5(meio.exportar()).atualizar(b.subarray(n / 3)).final(), md5(b), `tamanho ${n}`);
  }
});

for (const [nome, falhas] of Object.entries({
  'sem falhas': [], 'conexão cai antes de guardar': [null, 'antes'], 'Google guarda só metade da parte': ['metade', null, 'metade'],
  'resposta se perde no meio': [null, 'depois'], 'resposta final se perde': [null, null, null, 'depois'],
})) {
  test(`envio: ${nome}`, async (t) => {
    const a = await ambiente(t);
    a.drive.falhas.envio = [...falhas];
    const bytes = crypto.randomBytes(P * 3 + 12345);
    const e = await enviarTudo(a, bytes, await a.painel.envio.iniciar({ ...dados, tamanho: bytes.length }));
    assert.equal(e.estado, 'conferido');
    const l = enviados(a);
    assert.equal(l.length, 1);
    assert.ok(l[0].dados.equals(bytes));
    assert.equal(l[0].name, dados.nome);
    assert.equal(a.painel.indice.fotos().itens[0].nome, dados.nome);
  });
}

test('servidor reinicia no meio: continua de onde parou e confere', async (t) => {
  const a = await ambiente(t);
  const bytes = crypto.randomBytes(P * 4 + 7);
  let e = await a.painel.envio.iniciar({ ...dados, tamanho: bytes.length });
  e = await a.painel.envio.receberParte(e.id, 0, bytes.subarray(0, P));
  a.reiniciar();
  const volta = await a.painel.envio.iniciar({ ...dados, tamanho: bytes.length });
  assert.equal(volta.id, e.id);
  assert.equal(volta.proximo, P);
  assert.equal((await enviarTudo(a, bytes, volta)).estado, 'conferido');
});

test('envio que venceu no Google recomeça do zero', async (t) => {
  const a = await ambiente(t);
  const bytes = crypto.randomBytes(P * 2);
  let e = await a.painel.envio.iniciar({ ...dados, tamanho: bytes.length });
  e = await a.painel.envio.receberParte(e.id, 0, bytes.subarray(0, P));
  a.drive.sessoes.clear();
  assert.equal((await enviarTudo(a, bytes, e)).estado, 'conferido');
});

test('arquivo que chega diferente nunca aparece como enviado', async (t) => {
  const a = await ambiente(t);
  a.drive.falhas.corromper = true;
  const bytes = crypto.randomBytes(P + 1);
  const e = await enviarTudo(a, bytes, await a.painel.envio.iniciar({ ...dados, tamanho: bytes.length }));
  assert.equal(e.estado, 'falhou');
  assert.equal(enviados(a).length, 0);
  assert.equal(a.painel.indice.fotos().itens.length, 0);
});

test('avisa quando o arquivo já existe em qualquer conta', async (t) => {
  const a = await ambiente(t);
  const bytes = crypto.randomBytes(1000);
  a.drive.por('b@gmail.com', { name: 'antiga.jpg' }, bytes);
  await a.painel.indice.sincronizarTodas();
  const pedido = { ...dados, tamanho: 1000 };
  assert.deepEqual(await a.painel.envio.iniciar(pedido), { conferirMd5: true });
  assert.equal((await a.painel.envio.iniciar({ ...pedido, md5: md5(bytes) })).repetido.nome, 'antiga.jpg');
  assert.equal((await a.painel.envio.iniciar({ ...pedido, md5: md5(bytes), repetir: true })).estado, 'enviando');
});

test('escolhe a conta com mais espaço, respeita a reserva e o que já está sendo enviado', async (t) => {
  const M = 1024 * 1024;
  const a = await ambiente(t, { 'a@gmail.com': { limite: RESERVA + 30 * M }, 'b@gmail.com': { limite: RESERVA + 50 * M } });
  const pedir = (nome, tamanho) => a.painel.envio.iniciar({ ...dados, nome, tamanho });
  assert.equal((await pedir('1', 40 * M)).conta, 'b@gmail.com');
  assert.equal((await pedir('2', 20 * M)).conta, 'a@gmail.com');
  await assert.rejects(pedir('3', 20 * M), { codigo: 'sem-espaco' });
  await assert.rejects(pedir('vazio', 0), { codigo: 'vazio' });
});

test('dois envios ao mesmo tempo criam uma pasta só e não contam o mesmo espaço', async (t) => {
  const M = 1024 * 1024;
  const a = await ambiente(t, { 'a@gmail.com': { limite: RESERVA + 30 * M }, 'b@gmail.com': { limite: RESERVA + 30 * M } });
  const l = await Promise.all(['x', 'y'].map((nome) => a.painel.envio.iniciar({ ...dados, nome, tamanho: 20 * M })));
  assert.deepEqual(l.map((e) => e.conta).sort(), ['a@gmail.com', 'b@gmail.com']);
  await Promise.all(['p', 'q', 'r'].map((nome) => a.painel.envio.iniciar({ ...dados, nome, tamanho: M })));
  for (const c of a.drive.contas.values()) assert.equal([...c.arquivos.values()].filter((f) => f.name === 'Painel Drives').length, 1);
});

test('pasta apagada no Drive é recriada', async (t) => {
  const a = await ambiente(t, { 'a@gmail.com': {} });
  await a.painel.envio.iniciar({ ...dados, nome: '1', tamanho: 10 });
  for (const f of a.drive.contas.get('a@gmail.com').arquivos.values()) f.trashed = true;
  assert.equal((await a.painel.envio.iniciar({ ...dados, nome: '2', tamanho: 10 })).estado, 'enviando');
});

test('conta de instituição só recebe fotos novas se o dono liberar', async (t) => {
  const a = await ambiente(t, { 'eu@gmail.com': {}, 'eu@faculdade.edu.br': { limite: 1e14 } });
  const inst = a.ids['eu@faculdade.edu.br'];
  const pedir = (nome) => a.painel.envio.iniciar({ ...dados, nome, tamanho: 10 });
  assert.deepEqual(a.painel.contas.listar().map((c) => c.recebe), [1, 0]);
  assert.equal((await pedir('1')).conta, 'eu@gmail.com');
  a.painel.contas.definirRecebe(inst, true);
  assert.equal((await pedir('2')).conta, 'eu@faculdade.edu.br');
  await a.ligar('eu@faculdade.edu.br'); // entrar de novo mantém a escolha
  assert.equal(a.painel.contas.listar()[1].recebe, 1);
  for (const id of Object.values(a.ids)) a.painel.contas.definirRecebe(id, false);
  await assert.rejects(pedir('3'), { codigo: 'sem-espaco' });
});

test('banco criado antes da escolha por conta é atualizado sem perder contas', async (t) => {
  const a = await ambiente(t, { 'eu@gmail.com': {}, 'eu@faculdade.edu.br': {} });
  a.painel.banco.rodar('alter table contas drop column recebe');
  a.reiniciar();
  assert.deepEqual(a.painel.contas.listar().map((c) => c.recebe), [1, 0]);
});
