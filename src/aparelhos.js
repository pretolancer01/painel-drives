// Celulares autorizados por QR code. Sem isto, ninguém passa pelo endereço público.
import crypto from 'node:crypto';
import { ErroPainel } from './google.js';

const VALIDADE = 20 * 60000;
export const DURACAO_APARELHO = 400 * 86400; // segundos; o navegador não aceita mais que isso
const hash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

export function criarAparelhos({ banco, agora = Date.now }) {
  let convite = null; // só um código vale por vez, e uma única vez
  return {
    convidar() {
      const codigo = crypto.randomBytes(24).toString('base64url');
      convite = { hash: hash(codigo), expira: agora() + VALIDADE };
      return { codigo, expira: convite.expira };
    },
    parear(codigo, nome) {
      if (typeof codigo !== 'string' || !convite || convite.expira < agora() || convite.hash !== hash(codigo)) {
        throw new ErroPainel(403, 'convite', 'Este código venceu ou já foi usado. Gere outro no computador.');
      }
      convite = null;
      const token = crypto.randomBytes(32).toString('base64url');
      banco.rodar('insert into aparelhos (nome, hash, criado_em, visto_em) values (?, ?, ?, ?)', String(nome || 'Celular').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Celular', hash(token), agora(), agora());
      return token;
    },
    // chave do app Atalhos: só serve para enviar, nunca para ver ou apagar
    criarAtalho() {
      const token = crypto.randomBytes(32).toString('base64url');
      banco.rodar("delete from aparelhos where tipo = 'atalho' and visto_em = criado_em and criado_em < ?", agora() - 7 * 86400000); // nunca usadas
      banco.rodar("insert into aparelhos (nome, hash, criado_em, visto_em, tipo) values ('Atalho do iPhone (só envia)', ?, ?, ?, 'atalho')", hash(token), agora(), agora());
      return token;
    },
    valido(token, tipo = 'tela') {
      const a = token && banco.um('select id, visto_em from aparelhos where hash = ? and tipo = ?', hash(token), tipo);
      if (!a) return false;
      if (a.visto_em < agora() - 60000) banco.rodar('update aparelhos set visto_em = ? where id = ?', agora(), a.id);
      return true;
    },
    listar: () => banco.todos('select id, nome, tipo, criado_em, visto_em from aparelhos order by visto_em desc'),
    bloquear: (id) => banco.rodar('delete from aparelhos where id = ?', id),
  };
}
