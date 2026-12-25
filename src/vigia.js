// Mantém ligado o programa do endereço da internet: se ele cair, anota o motivo e liga de novo.
import { spawn } from 'node:child_process';

export function vigiar({ programa, args = [], antes = () => {}, registrar = console.log, esperaMinima = 2000, esperaMaxima = 60000 }) {
  let filho = null;
  let espera = esperaMinima;
  let relogio = null;
  let parado = false;

  function ligar() {
    antes();
    const inicio = Date.now();
    let saida = '';
    let terminou = false;
    // a entrada fica aberta: quando o painel fecha, o programa percebe e fecha junto
    filho = spawn(programa, args, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
    filho.stdin.on('error', () => {});
    filho.stderr.on('data', (b) => { saida = (saida + b).slice(-4000); });
    const caiu = (motivo) => {
      if (terminou) return;
      terminou = true;
      filho = null;
      if (parado) return;
      if (Date.now() - inicio > 10 * esperaMaxima) espera = esperaMinima; // ficou bastante tempo ligado
      registrar(`O endereço da internet caiu (${motivo}). Religando em ${espera / 1000} s.${saida ? `\n${saida.trim()}` : ''}`);
      relogio = setTimeout(ligar, espera);
      espera = Math.min(espera * 2, esperaMaxima);
    };
    filho.on('error', (e) => caiu(e.message));
    filho.on('close', (codigo, sinal) => caiu(sinal || `código ${codigo}`));
  }
  ligar();
  return { parar() { parado = true; clearTimeout(relogio); filho?.stdin.end(); }, pid: () => filho?.pid };
}
