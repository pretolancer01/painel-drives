import fs from 'node:fs';
import path from 'node:path';
import { chaveDoWindows } from './cofre.js';
import { PASTA_DADOS, PORTA, URLS } from './config.js';
import { montar } from './montar.js';

fs.mkdirSync(PASTA_DADOS, { recursive: true });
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

painel.servidor.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? 'O painel já está ligado.' : e);
  process.exit(1);
});
painel.servidor.requestTimeout = 0; // vídeos longos
painel.servidor.listen(PORTA, '127.0.0.1', () => {
  console.log(`Painel ligado em http://127.0.0.1:${PORTA}`);
  painel.indice.sincronizarTodas();
  setInterval(() => painel.indice.sincronizarTodas(), 5 * 60000).unref();
});
