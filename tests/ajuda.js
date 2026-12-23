import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { montar } from '../src/montar.js';
import { criarDriveFalso } from './drive-falso.js';

export const CREDENCIAL = JSON.stringify({ installed: { client_id: 'id-de-teste', client_secret: 'segredo-de-teste' } });

export async function ambiente(t, emails = { 'a@gmail.com': {}, 'b@gmail.com': {} }) {
  const drive = await criarDriveFalso();
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'painel-'));
  const chave = crypto.randomBytes(32);
  const opcoes = { caminhoBanco: path.join(pasta, 'p.db'), chave, urls: drive.urls, esperar: async () => {}, enderecoExterno: () => 'https://pc.rede.ts.net' };
  const a = { drive, painel: montar(opcoes) };
  a.reiniciar = () => { a.painel.banco.fechar(); a.painel = montar(opcoes); };
  a.ligar = async (email) => {
    const url = new URL(a.painel.contas.iniciarLogin('http://127.0.0.1/oauth/retorno'));
    return a.painel.contas.concluirLogin({ state: url.searchParams.get('state'), code: email });
  };
  a.painel.banco.guardarAjuste('credencial', a.painel.cofre.fechar(CREDENCIAL));
  a.ids = {};
  for (const [email, o] of Object.entries(emails)) { drive.adicionarConta(email, o); a.ids[email] = await a.ligar(email); }
  t.after(async () => {
    for (const s of [a.painel.servidor, a.painel.servidorExterno]) if (s.listening) { s.closeAllConnections(); await new Promise((r) => s.close(r)); }
    a.painel.banco.fechar();
    await drive.fechar();
    fs.rmSync(pasta, { recursive: true, force: true });
  });
  return a;
}
