// Aberta no iPhone pelo QR code do computador. A chave vem depois do "#", que não passa pela rede.
import { guia } from './passos.js';

const chave = location.hash.slice(1);
if (/^[\w-]{43}$/.test(chave)) document.querySelector('#guia').replaceChildren(...guia(() => Promise.resolve(`${location.origin}/api/atalho?k=${chave}`)));
else document.querySelector('#texto').textContent = 'No computador, abra o Painel Drives, vá em Contas e clique em "Mostrar QR code do atalho". Depois aponte a câmera deste iPhone.';
