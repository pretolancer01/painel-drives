import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { vigiar } from '../src/vigia.js';

const ate = async (f) => { for (let i = 0; i < 200; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 25)); } assert.fail('demorou demais'); };
const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test('vigia: religa quando o programa cai, anota o motivo e fecha junto com o painel', async (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'vigia-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const marca = path.join(pasta, 'vezes');
  // cai na primeira vez, fica ligado nas outras até a entrada fechar
  const codigo = `const fs=require('fs');fs.appendFileSync(${JSON.stringify(marca)},'x');if(fs.readFileSync(${JSON.stringify(marca)}).length===1){console.error('panic: teste');process.exitCode=2}else{process.stdin.resume();process.stdin.on('end',()=>process.exit(0))}`;
  const notas = [];
  let antes = 0;
  const v = vigiar({ programa: process.execPath, args: ['-e', codigo], antes: () => antes++, registrar: (x) => notas.push(x), esperaMinima: 20, esperaMaxima: 100 });
  t.after(() => v.parar());
  const vezes = () => (fs.existsSync(marca) ? fs.readFileSync(marca).length : 0);
  await ate(() => vezes() === 2);
  assert.match(notas[0], /código 2.*\npanic: teste/s);
  process.kill(v.pid()); // alguém fecha o programa à força
  await ate(() => vezes() === 3);
  assert.equal(notas.length, 2);
  assert.equal(antes, 3);
  const pid = v.pid();
  v.parar();
  await ate(() => !vivo(pid));
  assert.equal(notas.length, 2);
});

test('vigia: programa que não abre não derruba o painel', async (t) => {
  const notas = [];
  const v = vigiar({ programa: 'nao-existe-mesmo.exe', registrar: (x) => notas.push(x), esperaMinima: 10, esperaMaxima: 20 });
  t.after(() => v.parar());
  await ate(() => notas.length >= 3);
});
