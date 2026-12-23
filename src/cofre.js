// Cifra as autorizações do Google. A chave fica protegida pelo Windows (DPAPI):
// só o mesmo usuário, neste mesmo computador, consegue abrir.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function dpapi(acao, base64) {
  const script = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security;
$b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim());
[Console]::Out.Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${acao}($b,$null,'CurrentUser')))`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
    { input: base64, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  if (r.status !== 0 || !r.stdout) throw new Error('O Windows não conseguiu abrir a chave do painel.');
  return r.stdout.trim();
}

export function chaveDoWindows(pasta) {
  const arquivo = path.join(pasta, 'chave.dpapi');
  if (fs.existsSync(arquivo)) return Buffer.from(dpapi('Unprotect', fs.readFileSync(arquivo, 'utf8')), 'base64');
  const chave = crypto.randomBytes(32);
  fs.writeFileSync(arquivo, dpapi('Protect', chave.toString('base64')), { flag: 'wx' });
  return chave;
}

export function criarCofre(chave) {
  return {
    fechar(texto) {
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', chave, iv);
      const dados = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), dados]).toString('base64');
    },
    abrir(cifrado) {
      const b = Buffer.from(cifrado, 'base64');
      const d = crypto.createDecipheriv('aes-256-gcm', chave, b.subarray(0, 12));
      d.setAuthTag(b.subarray(12, 28));
      return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
    },
  };
}
