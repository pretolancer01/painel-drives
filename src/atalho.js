// Recebe fotos do app Atalhos do iPhone: um arquivo por pedido, em formulário ou direto no corpo.
import { PARTE } from './config.js';
import { ErroPainel } from './google.js';
import { MD5 } from './md5.js';

const ESPERA = 40000; // quanto o iPhone espera pela segunda cópia
const PEQUENO = 64 * 1024 * 1024; // até aqui cabe na memória e dá para comparar com o que já existe
const FINAIS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'image/gif': 'gif', 'image/webp': 'webp', 'video/quicktime': 'mov', 'video/mp4': 'mp4', 'application/pdf': 'pdf' };

function tipoPelosBytes(b) {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (b.subarray(1, 4).toString('latin1') === 'PNG') return 'image/png';
  if (b.subarray(0, 4).toString('latin1') === 'GIF8') return 'image/gif';
  if (b.subarray(0, 4).toString('latin1') === '%PDF') return 'application/pdf';
  if (b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (b.subarray(4, 8).toString('latin1') !== 'ftyp') return null;
  const marca = b.subarray(8, 12).toString('latin1');
  return /^(hei|hev|mif|msf)/.test(marca) ? 'image/heic' : marca === 'qt  ' ? 'video/quicktime' : 'video/mp4';
}

// a data em que a foto foi tirada, gravada dentro do próprio arquivo
function dataPelosBytes(b) {
  const t = b.toString('latin1');
  const f = /((?:19|20)\d\d):([01]\d):([0-3]\d) ([0-2]\d):([0-5]\d):([0-5]\d)/.exec(t);
  const v = !f && /(20\d\d)-([01]\d)-([0-3]\d)T([0-2]\d):([0-5]\d):([0-5]\d)[+-]\d{4}/.exec(t);
  const m = f || v;
  const d = m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : NaN;
  return d > 0 ? d : undefined;
}

export function criarAtalho({ banco, envio, contas, copias }) {
  let ativos = 0;
  let lote = null; // { ok, repetidas, falhas, erro, quando }
  const contar = (campo, erro) => {
    if (!lote || lote.quando < Date.now() - 10 * 60000) lote = { ok: 0, repetidas: 0, falhas: 0, erro: null };
    lote[campo]++;
    if (erro) lote.erro = erro;
    lote.quando = Date.now();
  };

  // o iPhone pode apagar a foto depois do "salvo": pergunta se a cópia ainda está lá, inteira e fora da lixeira
  async function aindaGuardado(lista) {
    for (const c of lista.slice(0, 5)) if (await contas.confere(c)) return c;
    return null;
  }

  async function mandar(id, inicio, bytes) {
    for (let n = 0, de = inicio; ; n++) {
      const e = await envio.receberParte(id, de, bytes.subarray(de - inicio));
      if (e.estado === 'falhou') throw new ErroPainel(502, 'envio', e.erro);
      if (e.estado === 'conferido' || e.proximo >= inicio + bytes.length) return e;
      if (e.proximo < inicio || n >= 8) throw new ErroPainel(502, 'envio', 'O Google interrompeu este envio. Compartilhe de novo.');
      if (e.proximo === de) await new Promise((r) => setTimeout(r, 500 * n));
      de = e.proximo;
    }
  }

  function conferido(e) {
    if (e.estado !== 'conferido') throw new ErroPainel(502, 'envio', 'O Drive não confirmou este arquivo. Compartilhe de novo.');
    return { resultado: 'ok', md5: envio.arquivoDe(e.id).md5Checksum };
  }

  async function guardar(req) {
    const total = Number(req.headers['content-length']);
    if (!Number.isSafeInteger(total) || total <= 0) throw new ErroPainel(411, 'tamanho', 'O iPhone não informou o tamanho do arquivo.');
    const fluxo = req[Symbol.asyncIterator]();
    let b = Buffer.alloc(0);
    let lidos = 0;
    const encher = async (ate) => {
      const p = [b];
      let n = b.length;
      while (n < ate) {
        const { value, done } = await fluxo.next();
        if (done) break;
        p.push(value); n += value.length; lidos += value.length;
      }
      b = Buffer.concat(p);
    };
    let nome = '';
    let mime = (req.headers['content-type'] || '').split(';')[0].trim();
    let rodape = '';
    let cabecalho = 0;
    const divisa = /^multipart\/form-data;.*boundary="?([^";]+)"?/i.exec(req.headers['content-type'] || '')?.[1];
    if (divisa) {
      let fim = -1;
      while (fim < 0) {
        const antes = b.length;
        await encher(antes + 1);
        fim = b.indexOf('\r\n\r\n');
        if (fim < 0 && (b.length === antes || b.length > 65536)) throw new ErroPainel(400, 'formulario', 'O atalho não mandou um arquivo.');
      }
      const cab = b.subarray(0, fim).toString('utf8');
      nome = /filename\*=UTF-8''([^;\r\n]+)/i.exec(cab)?.[1] || '';
      try { nome = decodeURIComponent(nome); } catch { nome = ''; }
      nome ||= /filename="([^"\r\n]*)"/i.exec(cab)?.[1] || '';
      mime = /^content-type:\s*([^\s;]+)/im.exec(cab)?.[1] || '';
      rodape = `\r\n--${divisa}--\r\n`;
      cabecalho = fim + 4;
      b = b.subarray(cabecalho);
    }
    const tamanho = total - cabecalho - rodape.length;
    if (tamanho <= 0) throw new ErroPainel(400, 'vazio', 'O arquivo está vazio.');
    const pequeno = tamanho <= PEQUENO;
    await encher(pequeno ? tamanho + rodape.length : PARTE);
    const cortado = () => { throw new ErroPainel(400, 'cortado', 'O envio foi interrompido no iPhone.'); };
    const varios = (r) => { if (divisa && r.includes(`\r\n--${divisa}\r\n`)) conferirFim(Buffer.from('x')); };
    const conferirFim = (r) => { if (r.toString('latin1') !== rodape) throw new ErroPainel(400, 'formulario', 'O atalho deve mandar um arquivo por vez. Confira se ele repete com cada foto.'); };

    if (b.length < Math.min(tamanho, PARTE)) cortado();
    const amostra = b.subarray(0, Math.min(tamanho, b.length));
    mime = tipoPelosBytes(amostra) || (mime.includes('/') ? mime : 'application/octet-stream');
    const data = dataPelosBytes(amostra);
    nome = nome.split(/[\\/]/).pop().replace(/\p{Cc}/gu, '').trim().slice(0, 200);
    nome ||= `iPhone ${new Date(data || Date.now()).toLocaleString('sv').replace(/:/g, '-')}`;
    if (!/\.\w{2,5}$/.test(nome) && FINAIS[mime]) nome += `.${FINAIS[mime]}`;

    if (pequeno) {
      if (b.length < tamanho + rodape.length) cortado();
      conferirFim(b.subarray(tamanho));
      varios(amostra);
      const md5 = new MD5().atualizar(amostra).final();
      const tem = await copias.conferidas(md5);
      if (tem.hd || tem.google) return { resultado: 'repetidas', md5 };
      const e = await envio.iniciar({ nome, mime, tamanho, data, repetir: true });
      let fim = e;
      for (let i = 0; i < tamanho; i += PARTE) fim = await mandar(e.id, i, amostra.subarray(i, i + PARTE));
      return conferido(fim);
    }
    // grande: passa em partes. Se já houver um de mesmo nome e tamanho, só compara o conteúdo.
    const igual = await aindaGuardado(banco.todos('select conta_id, id, md5, tamanho from arquivos where nome = ? and tamanho = ? and md5 is not null', nome, tamanho));
    if (igual) {
      const soma = new MD5();
      for (let falta = tamanho; falta > 0;) {
        if (!b.length) await encher(1);
        if (!b.length) cortado();
        const p = b.subarray(0, falta);
        soma.atualizar(p);
        falta -= p.length;
        b = b.subarray(p.length);
      }
      await encher(rodape.length);
      conferirFim(b);
      if (soma.final() === igual.md5) return { resultado: 'repetidas', md5: igual.md5 };
      throw new ErroPainel(409, 'diferente', 'Já existe outro vídeo com o mesmo nome e tamanho. Envie este pelo painel.');
    }
    const e = await envio.iniciar({ nome, mime, tamanho, data, repetir: true });
    let fim = e;
    try {
      for (let i = 0; i < tamanho;) {
        const n = Math.min(PARTE, tamanho - i);
        const ultima = i + n === tamanho;
        await encher(ultima ? n + rodape.length : n);
        if (b.length < n) cortado();
        if (ultima) conferirFim(b.subarray(n)); // confere antes de fechar o arquivo no Drive
        varios(b.subarray(0, n));
        fim = await mandar(e.id, i, b.subarray(0, n));
        b = b.subarray(n);
        i += n;
      }
    } catch (erro) { await envio.cancelar(e.id).catch(() => {}); throw erro; }
    return conferido(fim);
  }

  return {
    ultimo: () => lote,
    async receber(req) {
      if (ativos >= 3) throw new ErroPainel(503, 'ocupado', 'O painel já está recebendo outros arquivos. Tente de novo.');
      ativos++;
      try {
        const { resultado, md5 } = await guardar(req);
        contar(resultado);
        const seguro = !copias.misto() || await copias.garantir(md5, ESPERA).catch(() => false);
        if (!seguro) copias.andar();
        return { resultado, seguro };
      } catch (e) {
        contar('falhas', e instanceof ErroPainel ? e.message : 'O envio foi interrompido.');
        throw e;
      } finally { ativos--; }
    },
  };
}
