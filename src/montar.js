// Junta as peças. Usado pelo programa de verdade e pelos testes.
import { criarAparelhos } from './aparelhos.js';
import { criarAtalho } from './atalho.js';
import { criarArquivos } from './arquivos.js';
import { abrirBanco } from './banco.js';
import { criarCofre } from './cofre.js';
import { criarContas } from './contas.js';
import { criarCopias } from './copias.js';
import { criarEnvio } from './envio.js';
import { criarGoogle, lerCredencial } from './google.js';
import { criarHd } from './hd.js';
import { criarIndice } from './indice.js';
import { criarSenha } from './senha.js';
import { criarServidor } from './servidor.js';

export function montar({ caminhoBanco, chave, urls, esperar, enderecoExterno, disco = {} }) {
  const banco = abrirBanco(caminhoBanco);
  const cofre = criarCofre(chave);
  const google = criarGoogle({ urls, esperar, credencial: () => { const c = banco.ajuste('credencial'); return c ? lerCredencial(cofre.abrir(c)) : null; } });
  const senha = criarSenha({ banco });
  const hd = criarHd({ banco, ...disco });
  const contas = criarContas({ banco, cofre, google, hd });
  const indice = criarIndice({ banco, contas, api: urls.api });
  const envio = criarEnvio({ banco, cofre, contas, indice, urls });
  const arquivos = criarArquivos({ banco, contas, indice, urls });
  const copias = criarCopias({ banco, contas, envio, indice });
  // Procura os HDs. O que acabou de voltar é relido, e as cópias que faltam continuam.
  let olhando = null;
  const olharHd = () => {
    olhando ||= (async () => {
      for (const id of await hd.verificar()) await indice.sincronizar(id).catch(() => {});
      copias.andar();
    })().catch((e) => console.error('HD:', e)).finally(() => { olhando = null; });
    return olhando;
  };
  const aparelhos = criarAparelhos({ banco });
  const pecas = { banco, cofre, senha, contas, indice, envio, arquivos, aparelhos, hd, copias, olharHd, atalho: criarAtalho({ banco, envio, contas, copias }) };
  const comum = { ...pecas, enderecoExterno, porta: () => servidor.address()?.port };
  const servidor = criarServidor(comum);
  const servidorExterno = criarServidor({ ...comum, externo: true });
  return { ...pecas, servidor, servidorExterno };
}
