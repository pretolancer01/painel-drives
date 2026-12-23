import crypto from 'node:crypto';
import { ErroPainel } from './google.js';

const DURACAO = 90 * 86400000;
const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');
const derivar = (senha, sal) => crypto.scryptSync(senha.normalize('NFC'), sal, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });

export function criarSenha({ banco }) {
  let erros = 0;
  let livreEm = 0;
  function abrirSessao() {
    const token = crypto.randomBytes(32).toString('base64url');
    banco.rodar('delete from sessoes where expira < ?', Date.now());
    banco.rodar('insert into sessoes values (?, ?)', hash(token), Date.now() + DURACAO);
    return token;
  }
  return {
    DURACAO,
    definida: () => Boolean(banco.ajuste('senha')),
    definir(senha) {
      if (typeof senha !== 'string' || senha.length < 8 || senha.length > 200) throw new ErroPainel(400, 'senha', 'Use uma senha com pelo menos 8 caracteres.');
      const sal = crypto.randomBytes(16);
      banco.guardarAjuste('senha', `${sal.toString('base64')}.${derivar(senha, sal).toString('base64')}`);
      banco.rodar('delete from sessoes');
      return abrirSessao();
    },
    entrar(senha) {
      if (livreEm > Date.now()) throw new ErroPainel(429, 'bloqueado', `Muitas tentativas. Espere ${Math.ceil((livreEm - Date.now()) / 60000)} min.`);
      const [sal, certo] = (banco.ajuste('senha') || '').split('.').map((x) => Buffer.from(x, 'base64'));
      if (!certo || typeof senha !== 'string' || senha.length > 200 || !crypto.timingSafeEqual(derivar(senha, sal), certo)) {
        if (++erros >= 5) { erros = 0; livreEm = Date.now() + 15 * 60000; }
        throw new ErroPainel(401, 'senha', 'Senha errada.');
      }
      erros = 0;
      return abrirSessao();
    },
    valida: (token) => Boolean(token && banco.um('select 1 as ok from sessoes where hash = ? and expira > ?', hash(token), Date.now())),
    sair: (token) => banco.rodar('delete from sessoes where hash = ?', hash(token || '')),
    redefinir() { banco.rodar("delete from ajustes where chave = 'senha'"); banco.rodar('delete from sessoes'); },
  };
}
