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
  // HDs simulados: cada um é uma pasta. Tirar o HD = mudar o nome da pasta.
  const hds = path.join(pasta, 'hds');
  const letras = () => fs.readdirSync(hds).filter((d) => !d.startsWith('fora-')).map((d) => path.join(hds, d));
  fs.mkdirSync(hds);
  const disco = { raizes: letras, listarDiscos: async () => letras().map((raiz) => ({ raiz, nome: 'Fotos', formato: 'exFAT', total: 1e12, livre: 9e11 })) };
  const opcoes = { disco, caminhoBanco: path.join(pasta, 'p.db'), chave, urls: drive.urls, esperar: async () => {}, enderecoExterno: () => 'https://pc.rede.ts.net' };
  const a = { drive, painel: montar(opcoes) };
  a.porHd = async (nome = 'E') => { const raiz = path.join(hds, nome); fs.mkdirSync(raiz); return { raiz, id: await a.painel.hd.conectar(raiz) }; };
  a.mover = (de, para) => { fs.renameSync(path.join(hds, de), path.join(hds, para)); return path.join(hds, para); };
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
