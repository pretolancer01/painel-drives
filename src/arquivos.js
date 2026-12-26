// Miniatura, visualização, download e apagar.
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { falhaDoGoogle } from './contas.js';
import { ErroPainel } from './google.js';

const MEMORIA = 80 * 1024 * 1024;
const VALIDADE = 45 * 60000; // o endereço da miniatura vence em poucas horas
const DOCUMENTOS = /^application\/vnd\.google-apps\.(document|spreadsheet|presentation|drawing)$/;

export function criarArquivos({ banco, contas, indice, urls }) {
  const guardadas = new Map(); // miniaturas só na memória, nunca no disco
  let ocupado = 0;
  let ativas = 0;
  const espera = [];
  async function vaga(fn) {
    if (ativas >= 12) await new Promise((r) => espera.push(r));
    ativas++;
    try { return await fn(); } finally { ativas--; espera.shift()?.(); }
  }
  const endereco = (id) => `${urls.api}/files/${encodeURIComponent(id)}`;

  async function enderecoDaMiniatura(a, renovar) {
    if (!renovar && a.miniatura && a.miniatura_em > Date.now() - VALIDADE) return a.miniatura;
    const { thumbnailLink } = await contas.json(a.conta_id, `${endereco(a.id)}?fields=thumbnailLink`);
    banco.rodar('update arquivos set miniatura = ?, miniatura_em = ? where conta_id = ? and id = ?', thumbnailLink || null, Date.now(), a.conta_id, a.id);
    return thumbnailLink;
  }

  async function miniatura(conta, id, lado) {
    const a = indice.obter(conta, id);
    const chave = `${conta}/${id}/${lado}`;
    const pronta = guardadas.get(chave);
    if (pronta) { guardadas.delete(chave); guardadas.set(chave, pronta); return pronta; }
    if (contas.ehHd(conta)) { // a do Google já vem pronta, inclusive de HEIC e vídeo
      const g = a.md5 && banco.um("select a.conta_id, a.id from arquivos a join contas c on c.id = a.conta_id where a.md5 = ? and c.tipo = 'google' and c.estado = 'ativa' limit 1", a.md5);
      const doGoogle = g && await miniatura(g.conta_id, g.id, lado).catch(() => null);
      const m = doGoogle || await vaga(() => contas.hd.miniatura(conta, a, lado));
      if (!m) throw new ErroPainel(404, 'sem-miniatura', 'Este arquivo não tem miniatura.');
      return m;
    }
    return vaga(async () => {
      for (const renovar of [false, true]) {
        const link = await enderecoDaMiniatura(a, renovar);
        if (!link || !urls.miniaturas.test(link)) break;
        const r = await contas.chamar(conta, link.replace(/=s\d+(-[a-z])?$/, `=s${lado}`));
        const tipo = r.headers.get('content-type') || '';
        if (r.ok && /^image\/(jpeg|png|webp|gif)/.test(tipo)) {
          const item = { tipo, dados: Buffer.from(await r.arrayBuffer()) };
          guardadas.set(chave, item);
          ocupado += item.dados.length;
          for (const [k, v] of guardadas) { if (ocupado <= MEMORIA) break; guardadas.delete(k); ocupado -= v.dados.length; }
          return item;
        }
        await r.body?.cancel();
      }
      throw new ErroPainel(404, 'sem-miniatura', 'Este arquivo não tem miniatura.');
    });
  }

  async function transmitir(req, res, conta, id, baixar) {
    const a = indice.obter(conta, id);
    let url = `${endereco(id)}?alt=media`;
    let { nome, mime } = a;
    if (mime.startsWith('application/vnd.google-apps.')) {
      if (!DOCUMENTOS.test(mime)) throw new ErroPainel(400, 'tipo', 'Este tipo de item só abre no próprio Google Drive.');
      url = `${endereco(id)}/export?mimeType=application%2Fpdf`;
      mime = 'application/pdf';
      nome += '.pdf';
    }
    // só vídeo e áudio abrem direto no painel; o resto sempre é baixado
    if (!baixar && !/^(video|audio)\/[\w.+-]+$/.test(mime)) throw new ErroPainel(400, 'tipo', 'Baixe o arquivo para abrir.');
    const corte = new AbortController();
    res.on('close', () => corte.abort());
    const doHd = contas.ehHd(conta);
    const r = doHd ? await contas.hd.abrirLeitura(conta, id, req.headers.range)
      : await contas.chamar(conta, url, { signal: corte.signal, headers: req.headers.range ? { range: req.headers.range } : {} });
    if (doHd && r.status === 416) { res.writeHead(416).end(); return; }
    if (!doHd && !r.ok) {
      if (r.status === 416) { await r.body?.cancel(); res.writeHead(416).end(); return; }
      throw await falhaDoGoogle(r);
    }
    const cab = { 'content-type': /^[\w.+-]+\/[\w.+-]+$/.test(mime) ? mime : 'application/octet-stream', 'cache-control': 'private, no-store', 'accept-ranges': 'bytes' };
    if (doHd) Object.assign(cab, r.cab);
    else for (const c of ['content-length', 'content-range']) if (r.headers.get(c) && !r.headers.get('content-encoding')) cab[c] = r.headers.get(c);
    if (baixar) {
      const simples = nome.replace(/[^\x20-\x7e]|["\\%]/g, '_');
      const completo = encodeURIComponent(nome.toWellFormed()).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
      cab['content-disposition'] = `attachment; filename="${simples}"; filename*=UTF-8''${completo}`;
    }
    res.writeHead(r.status, cab);
    if (!doHd && !r.body) { res.end(); return; }
    await pipeline(doHd ? r.fluxo : Readable.fromWeb(r.body), res).catch(() => res.destroy());
  }

  // Permanente: não passa por nenhuma lixeira.
  async function apagar(conta, id) {
    const a = indice.obter(conta, id);
    if (a.mime === 'application/vnd.google-apps.folder') throw new ErroPainel(400, 'pasta', 'Pastas não podem ser apagadas por aqui, só os arquivos.');
    // foto no HD e no Google: saem as duas cópias, senão o painel faria a segunda de novo
    const iguais = a.md5 ? banco.todos('select * from arquivos where md5 = ?', a.md5) : [];
    const noHd = iguais.filter((x) => contas.ehHd(x.conta_id));
    const sobraNoHd = contas.ehHd(conta) && noHd.length > 1;
    const alvos = noHd.length && !sobraNoHd ? [...iguais.filter((x) => !contas.ehHd(x.conta_id)), ...noHd] : [a];
    for (const x of alvos) {
      const c = contas.conta(x.conta_id);
      if (c.tipo === 'hd') {
        if (!await contas.hd.presente(c.id)) throw new ErroPainel(409, 'desconectado', `Esta foto também está no ${c.email}, que está desconectado. Ligue o HD para apagar.`);
      } else if (!x.do_painel && !c.apaga) throw new ErroPainel(403, 'liberar', `Falta liberar o apagar na conta ${c.email}. No computador, abra Contas e clique em "Liberar apagar".`);
    }
    for (const x of alvos) {
      await contas.apagarArquivo(x.conta_id, x.id);
      indice.esquecer(x.conta_id, x.id);
      contas.liberarEspaco(x.conta_id, x.tamanho);
    }
  }

  return { miniatura, transmitir, apagar };
}
