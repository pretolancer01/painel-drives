import os from 'node:os';
import path from 'node:path';

export const PORTA = Number(process.env.PAINEL_PORTA || 8787);
export const PORTA_EXTERNA = Number(process.env.PAINEL_PORTA_EXTERNA || 8788); // só o Tailscale usa
export const PASTA_DADOS = process.env.PAINEL_DADOS || path.join(os.homedir(), 'PainelDrives-dados');
export const RESERVA = 500 * 1024 * 1024; // o Gmail usa o mesmo espaço da conta
export const PARTE = 8 * 1024 * 1024; // tamanho de cada parte do envio
export const MULTIPLO = 256 * 1024; // o Google só aceita partes múltiplas disto

// permissão total: só com ela o Google deixa apagar arquivos que não foram enviados pelo painel
export const PERMISSOES = ['https://www.googleapis.com/auth/drive'];

export const URLS = {
  login: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  revogar: 'https://oauth2.googleapis.com/revoke',
  api: 'https://www.googleapis.com/drive/v3',
  envio: 'https://www.googleapis.com/upload/drive/v3',
  // só estes endereços podem receber a autorização ao buscar miniaturas
  miniaturas: /^https:\/\/[a-z0-9.-]+\.(googleusercontent|google)\.com\//,
};
