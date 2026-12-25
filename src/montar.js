// Junta as peças. Usado pelo programa de verdade e pelos testes.
import { criarAparelhos } from './aparelhos.js';
import { criarAtalho } from './atalho.js';
import { criarArquivos } from './arquivos.js';
import { abrirBanco } from './banco.js';
import { criarCofre } from './cofre.js';
import { criarContas } from './contas.js';
import { criarEnvio } from './envio.js';
import { criarGoogle, lerCredencial } from './google.js';
import { criarIndice } from './indice.js';
import { criarSenha } from './senha.js';
import { criarServidor } from './servidor.js';

export function montar({ caminhoBanco, chave, urls, esperar, enderecoExterno }) {
  const banco = abrirBanco(caminhoBanco);
  const cofre = criarCofre(chave);
  const google = criarGoogle({ urls, esperar, credencial: () => { const c = banco.ajuste('credencial'); return c ? lerCredencial(cofre.abrir(c)) : null; } });
  const senha = criarSenha({ banco });
  const contas = criarContas({ banco, cofre, google });
  const indice = criarIndice({ banco, contas, api: urls.api });
  const envio = criarEnvio({ banco, cofre, contas, indice, urls });
  const arquivos = criarArquivos({ banco, contas, indice, urls });
  const aparelhos = criarAparelhos({ banco });
  const pecas = { banco, cofre, senha, contas, indice, envio, arquivos, aparelhos, atalho: criarAtalho({ banco, envio, contas, urls }) };
  const comum = { ...pecas, enderecoExterno, porta: () => servidor.address()?.port };
  const servidor = criarServidor(comum);
  const servidorExterno = criarServidor({ ...comum, externo: true });
  return { ...pecas, servidor, servidorExterno };
}
