import fs from 'node:fs';
import path from 'node:path';
import { format } from 'node:util';
import { chaveDoWindows } from './cofre.js';
import { PASTA_DADOS, PORTA, PORTA_EXTERNA, URLS } from './config.js';
import { montar } from './montar.js';
import { vigiar } from './vigia.js';

fs.mkdirSync(PASTA_DADOS, { recursive: true });
if (process.argv.includes('--registro')) { // ligado pelo atalho, sem janela: grava em arquivo
  const registro = path.join(PASTA_DADOS, 'painel.log');
  if (fs.existsSync(registro) && fs.statSync(registro).size > 1e6) fs.renameSync(registro, `${registro}.antigo`);
  const gravar = (...x) => { try { fs.appendFileSync(registro, `${new Date().toISOString()} ${format(...x)}\n`); } catch { /* disco cheio não derruba o painel */ } };
  console.log = gravar;
  console.error = gravar;
  process.on('uncaughtException', (e) => { gravar('Parou por erro:', e); process.exit(1); });
}
const arquivoEndereco = path.join(PASTA_DADOS, 'endereco.txt');
const painel = montar({
  caminhoBanco: path.join(PASTA_DADOS, 'painel.db'), chave: chaveDoWindows(PASTA_DADOS), urls: URLS,
  enderecoExterno: () => { try { return fs.readFileSync(arquivoEndereco, 'utf8').trim() || null; } catch { return null; } },
});

if (process.argv.includes('--redefinir-senha')) {
  painel.senha.redefinir();
  console.log('Senha apagada. Abra o painel neste PC para criar outra.');
  process.exit(0);
}

for (const s of [painel.servidor, painel.servidorExterno]) {
  s.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? 'O painel já está ligado, ou outro programa usa a mesma porta.' : e);
    process.exit(1);
  });
  s.requestTimeout = 3 * 3600000; // o atalho do iPhone manda um vídeo inteiro em um pedido só
}
painel.servidorExterno.maxConnections = 200;
painel.servidorExterno.listen(PORTA_EXTERNA, '127.0.0.1');
painel.servidor.listen(PORTA, '127.0.0.1', () => {
  console.log(`Painel ligado em http://127.0.0.1:${PORTA}`);
  const programa = path.join(import.meta.dirname, '..', 'endereco', 'painel-endereco.exe');
  if (fs.existsSync(programa)) {
    const antes = () => { for (const f of [arquivoEndereco, path.join(PASTA_DADOS, 'login.txt')]) fs.rmSync(f, { force: true }); };
    vigiar({ programa, args: ['-dados', PASTA_DADOS, '-vigiado'], antes });
  }
  painel.olharHd().then(() => painel.indice.sincronizarTodas());
  setInterval(() => painel.indice.sincronizarTodas(false), 5 * 60000).unref();
  setInterval(() => painel.olharHd(), 20000).unref();
});
