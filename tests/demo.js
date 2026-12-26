// Abre o painel com contas e fotos inventadas, sem falar com o Google: npm run demo
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { montar } from '../src/montar.js';
import { criarDriveFalso } from './drive-falso.js';
import { png } from './png.js';

const GB = 1024 ** 3;
const drive = await criarDriveFalso({ miniatura: (f) => { const h = crypto.createHash('md5').update(f?.id || '').digest(); return png(96, (x, y) => [h[0] * (1 - y) + h[3] * y, h[1] * (1 - x) + h[4] * x, h[2]].map((v) => v & 255)); } });
for (let c = 1; c <= 6; c++) {
  const email = `conta${c}@gmail.com`;
  drive.adicionarConta(email, { uso: c * 1.9 * GB });
  const p = drive.por(email, { name: 'Família', mimeType: drive.PASTA });
  for (let i = 0; i < 60; i++) drive.por(email, { name: `IMG_${c}${String(i).padStart(3, '0')}.jpg`, parents: [i % 3 ? p.id : `raiz-${email}`], createdTime: new Date(Date.now() - (i * 7 + c) * 3600000).toISOString() }, crypto.randomBytes(2000 + i));
  drive.por(email, { name: 'Batismo <no rio> & festa.mp4', mimeType: 'video/mp4', videoMediaMetadata: { durationMillis: '83000' } }, crypto.randomBytes(900));
  drive.por(email, { name: 'Lista de compras.pdf', mimeType: 'application/pdf' }, crypto.randomBytes(500));
}
// um HD de mentira: uma pasta temporária
const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'hd-demo-'));
const disco = { raizes: () => [raiz], listarDiscos: async () => [{ raiz, nome: 'Fotos da família', formato: 'exFAT', total: 1e12, livre: 9.3e11 }] };
const painel = montar({ disco, caminhoBanco: ':memory:', chave: crypto.randomBytes(32), urls: drive.urls, enderecoExterno: () => 'https://meu-pc.exemplo.ts.net' });
painel.banco.guardarAjuste('credencial', painel.cofre.fechar('{"installed":{"client_id":"demo","client_secret":"demo"}}'));
const porta = Number(process.env.PORT || 8799);
painel.servidor.listen(porta, '127.0.0.1', () => console.log(`Demonstração em http://127.0.0.1:${porta}`));
