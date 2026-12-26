// Um HD deste computador como se fosse uma conta. Só usa a pasta "Painel Drives" dele.
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ErroPainel } from './google.js';

const PASTA_MIME = 'application/vnd.google-apps.folder';
const RAIZ = 'Painel Drives';
const MARCA = '.painel-hd.json';
const ENVIOS = '.envios';
const MINIATURAS = '.miniaturas';
const SEMANA = 7 * 86400000;
const TIPOS = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', avif: 'image/avif', bmp: 'image/bmp', tif: 'image/tiff', tiff: 'image/tiff', dng: 'image/x-adobe-dng',
  mov: 'video/quicktime', mp4: 'video/mp4', m4v: 'video/x-m4v', '3gp': 'video/3gpp', avi: 'video/x-msvideo', mkv: 'video/x-matroska', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', pdf: 'application/pdf',
};
const NAVEGADOR = /^image\/(jpeg|png|webp|gif)$/; // abre sem converter
const idDe = (rel) => (rel ? `h${Buffer.from(rel).toString('base64url')}` : 'raiz');
const recursoDaPasta = (rel) => ({ id: idDe(rel), name: path.posix.basename(rel), mimeType: PASTA_MIME, parents: [idDe(path.posix.dirname(rel).replace(/^\.$/, ''))] });

export function nomeSeguro(nome) {
  let n = nome.replace(/[<>:"/\\|?*\p{Cc}]/gu, '_').replace(/^[. ]+|[. ]+$/g, '').toWellFormed();
  const fim = path.extname(n).slice(0, 20);
  n = [...n.slice(0, n.length - path.extname(n).length)].slice(0, 120).join('').trimEnd() || 'arquivo';
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) n = `_${n}`;
  return n + fim;
}

export function discosDoWindows() {
  const comando = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; ConvertTo-Json -Compress @(Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -in 2,3 -and $_.Size -and $_.DeviceID -ne $env:SystemDrive } | Select-Object DeviceID,VolumeName,FileSystem,Size,FreeSpace)";
  return new Promise((ok, erro) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', comando], { windowsHide: true, timeout: 30000 }, (e, saida) => {
      if (e) { erro(new ErroPainel(500, 'discos', 'Não consegui ler a lista de discos do Windows.')); return; }
      ok(JSON.parse(saida.trim() || '[]').map((d) => ({ raiz: `${d.DeviceID}\\`, nome: d.VolumeName || '', formato: d.FileSystem || '', total: Number(d.Size), livre: Number(d.FreeSpace) })));
    });
  });
}

export function criarHd({ banco, listarDiscos = discosDoWindows, raizes = () => [...'DEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => `${l}:\\`), ffmpeg = 'ffmpeg' }) {
  const filas = new Map();
  function emFila(chave, fn) {
    const r = (filas.get(chave) || Promise.resolve()).then(fn, fn);
    const fim = r.catch(() => {}).finally(() => { if (filas.get(chave) === fim) filas.delete(chave); });
    filas.set(chave, fim);
    return r;
  }
  const conta = (id) => banco.um("select * from contas where id = ? and tipo = 'hd'", id);
  const base = (id) => path.join(conta(id).caminho, RAIZ);
  const marcaDe = async (raiz) => { try { return JSON.parse(await fsp.readFile(path.join(raiz, RAIZ, MARCA), 'utf8')).id || null; } catch { return null; } };

  function local(id, arquivo) {
    const rel = arquivo === 'raiz' ? '' : arquivo.startsWith('h') ? Buffer.from(arquivo.slice(1), 'base64url').toString() : null;
    if (rel === null || idDe(rel) !== arquivo || rel.split('/').some((p, i) => p === '..' || p.startsWith('.') || (!p && (rel || i))) || /[\\:\0]/.test(rel)) throw new ErroPainel(404, 'nao-achei', 'Arquivo não encontrado.');
    return path.join(base(id), ...rel.split('/'));
  }

  const presente = async (id) => { const c = conta(id); return Boolean(c) && await marcaDe(c.caminho) === c.disco; };
  async function exigir(id) {
    if (await presente(id)) return;
    banco.rodar("update contas set estado = 'desconectado' where id = ?", id);
    throw new ErroPainel(503, 'desconectado', `O ${conta(id)?.email || 'HD'} está desconectado do computador.`);
  }
  // erro do disco: ou o HD saiu, ou o arquivo tem problema
  async function falhou(id, e) {
    if (e instanceof ErroPainel) throw e;
    await exigir(id);
    if (e.code === 'ENOENT') throw new ErroPainel(404, 'nao-achei', 'O arquivo não está mais no HD.');
    if (e.code === 'ENOSPC') throw new ErroPainel(507, 'sem-espaco', 'O HD ficou sem espaço.');
    if (e.code === 'EBUSY' || e.code === 'EPERM' || e.code === 'EACCES') throw new ErroPainel(502, 'hd', 'O Windows não deixou mexer neste arquivo do HD. Tente de novo.');
    throw new ErroPainel(502, 'hd', `O HD respondeu com erro (${e.code || 'desconhecido'}).`);
  }
  const cuidar = (fn) => async (id, ...x) => { await exigir(id); try { return await fn(id, ...x); } catch (e) { return falhou(id, e); } };

  async function somar(arquivo) {
    const soma = crypto.createHash('md5');
    for await (const p of fs.createReadStream(arquivo, { highWaterMark: 1024 * 1024 })) soma.update(p);
    return soma.digest('hex');
  }
  async function atualizarEspaco(id) {
    const s = await fsp.statfs(conta(id).caminho);
    banco.rodar('update contas set limite = ?, uso = ?, espaco_em = ? where id = ?', s.blocks * s.bsize, (s.blocks - s.bavail) * s.bsize, Date.now(), id);
  }

  async function recurso(id, rel, mime, md5) {
    const s = await fsp.stat(path.join(base(id), ...rel.split('/')));
    const pai = path.posix.dirname(rel);
    return {
      id: idDe(rel), name: path.posix.basename(rel), mimeType: mime || TIPOS[path.extname(rel).slice(1).toLowerCase()] || 'application/octet-stream',
      size: String(s.size), md5Checksum: md5, createdTime: new Date(Math.floor(s.mtimeMs)).toISOString(),
      parents: [idDe(pai === '.' ? '' : pai)], appProperties: { painel: '1' }, pasta: pai === '.' ? null : recursoDaPasta(pai),
    };
  }

  async function abrirEnvio(id, dados) {
    const pasta = path.join(base(id), ENVIOS);
    await fsp.mkdir(pasta, { recursive: true });
    const sessao = crypto.randomUUID();
    await fsp.writeFile(path.join(pasta, `${sessao}.json`), JSON.stringify(dados));
    await fsp.writeFile(path.join(pasta, `${sessao}.parte`), '');
    return sessao;
  }

  // Devolve quanto o HD já tem, igual ao Google: { no_google, recurso } ou { venceu: true }
  async function gravar(id, sessao, inicio, bytes) {
    const ficha = path.join(base(id), ENVIOS, `${sessao}.json`);
    const parte = path.join(base(id), ENVIOS, `${sessao}.parte`);
    let d;
    try { d = JSON.parse(await fsp.readFile(ficha, 'utf8')); } catch (e) { await exigir(id); if (e.code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e; return { venceu: true }; }
    if (d.pronto) {
      try { return { no_google: d.tamanho, recurso: await recurso(id, d.pronto, d.mime, d.md5) }; } catch { return { venceu: true }; }
    }
    let tem;
    try { tem = (await fsp.stat(parte)).size; } catch (e) { if (e.code === 'ENOENT') return { venceu: true }; throw e; }
    if (bytes && inicio === tem) {
      const f = await fsp.open(parte, 'r+');
      try {
        for (let n = 0; n < bytes.length;) n += (await f.write(bytes, n, bytes.length - n, inicio + n)).bytesWritten;
        if (inicio + bytes.length >= d.tamanho) await f.sync();
      } finally { await f.close(); }
      tem += bytes.length;
    }
    if (tem < d.tamanho) return { no_google: tem };
    const md5 = await somar(parte); // relê do disco o que foi gravado
    const quando = new Date(d.data);
    await fsp.utimes(parte, quando, quando);
    const mes = quando.toISOString().slice(0, 7);
    const rel = await emFila(`nome-${id}`, async () => {
      const pasta = path.join(base(id), mes);
      await fsp.mkdir(pasta, { recursive: true });
      const nome = nomeSeguro(d.nome);
      const fim = path.extname(nome);
      const inicioDoNome = nome.slice(0, nome.length - fim.length);
      for (let n = 1; ; n++) { // nunca escreve por cima de outro arquivo
        const tentativa = n === 1 ? nome : `${inicioDoNome} (${n})${fim}`;
        if (await fsp.access(path.join(pasta, tentativa)).then(() => true, () => false)) continue;
        await fsp.writeFile(ficha, JSON.stringify({ ...d, md5, pronto: `${mes}/${tentativa}` }));
        await fsp.rename(parte, path.join(pasta, tentativa));
        return `${mes}/${tentativa}`;
      }
    });
    return { no_google: d.tamanho, recurso: await recurso(id, rel, d.mime, md5) };
  }

  async function cancelar(id, sessao) {
    for (const f of ['json', 'parte']) await fsp.rm(path.join(base(id), ENVIOS, `${sessao}.${f}`), { force: true });
  }

  async function lerParte(id, arquivo, inicio, tamanho) {
    const f = await fsp.open(local(id, arquivo), 'r');
    try {
      const b = Buffer.alloc(tamanho);
      let n = 0;
      while (n < tamanho) {
        const { bytesRead } = await f.read(b, n, tamanho - n, inicio + n);
        if (!bytesRead) break;
        n += bytesRead;
      }
      return b.subarray(0, n);
    } finally { await f.close(); }
  }

  async function abrirLeitura(id, arquivo, faixa) {
    const f = await fsp.open(local(id, arquivo), 'r');
    try {
      const { size } = await f.stat();
      const m = /^bytes=(\d*)-(\d*)$/.exec(faixa || '');
      let de = 0;
      let ate = size - 1;
      if (m && (m[1] || m[2])) {
        if (m[1]) { de = Number(m[1]); if (m[2]) ate = Math.min(Number(m[2]), ate); } else de = Math.max(size - Number(m[2]), 0);
        if (de > ate) { await f.close(); return { status: 416 }; }
      }
      const parcial = Boolean(m && (m[1] || m[2]));
      return { status: parcial ? 206 : 200, cab: { 'content-length': ate - de + 1, ...(parcial && { 'content-range': `bytes ${de}-${ate}/${size}` }) }, fluxo: f.createReadStream({ start: de, end: Math.max(ate, de) }) };
    } catch (e) { await f.close().catch(() => {}); throw e; }
  }

  const arquivoDaMiniatura = (id, a, lado) => path.join(base(id), MINIATURAS, `${a.md5}-${lado}.jpg`);
  async function apagar(id, arquivo) {
    const a = banco.um('select md5 from arquivos where conta_id = ? and id = ?', id, arquivo);
    await fsp.rm(local(id, arquivo), { force: true, maxRetries: 3, retryDelay: 200 });
    if (a?.md5) for (const lado of [360, 1600]) await fsp.rm(arquivoDaMiniatura(id, a, lado), { force: true }).catch(() => {});
  }

  async function miniatura(id, a, lado) {
    const origem = local(id, a.id);
    const pronta = a.md5 && arquivoDaMiniatura(id, a, lado);
    if (pronta) { try { return { tipo: 'image/jpeg', dados: await fsp.readFile(pronta) }; } catch { /* ainda não foi feita */ } }
    const dados = await new Promise((ok) => {
      execFile(ffmpeg, ['-v', 'error', '-nostdin', '-protocol_whitelist', 'file', '-i', origem, '-frames:v', '1', '-vf', `scale=${lado}:${lado}:force_original_aspect_ratio=decrease:force_divisible_by=2`, '-pix_fmt', 'yuvj420p', '-q:v', '4', '-c:v', 'mjpeg', '-f', 'image2pipe', 'pipe:1'],
        { windowsHide: true, timeout: 60000, maxBuffer: 32 * 1024 * 1024, encoding: 'buffer' }, (e, saida) => ok(e || !saida.length ? null : saida));
    });
    if (dados) {
      if (pronta) await fsp.mkdir(path.dirname(pronta), { recursive: true }).then(() => fsp.writeFile(pronta, dados)).catch(() => {});
      return { tipo: 'image/jpeg', dados };
    }
    if (NAVEGADOR.test(a.mime) && a.tamanho < 20 * 1024 * 1024) return { tipo: a.mime, dados: await fsp.readFile(origem) };
    return null;
  }

  return {
    conta, exigir, presente, atualizarEspaco,
    abrirEnvio: cuidar(abrirEnvio), gravar: cuidar(gravar), cancelar: cuidar(cancelar), lerParte: cuidar(lerParte),
    abrirLeitura: cuidar(abrirLeitura), apagar: cuidar(apagar), miniatura: cuidar(miniatura),

    // true: está lá, inteiro. false: não está. null: não dá para saber agora.
    async confere(id, a) {
      if (!await presente(id)) return null;
      try {
        const f = local(id, a.id);
        return (await fsp.stat(f)).size === a.tamanho && await somar(f) === a.md5;
      } catch (e) { return e.code === 'ENOENT' && await presente(id) ? false : null; }
    },

    async discos() {
      const usados = new Set(banco.todos("select disco from contas where tipo = 'hd'").map((c) => c.disco));
      const l = await listarDiscos();
      return Promise.all(l.map(async (d) => ({ ...d, ligado: usados.has(await marcaDe(d.raiz)) })));
    },

    async conectar(raiz) {
      const d = (await listarDiscos()).find((x) => x.raiz === raiz);
      if (!d) throw new ErroPainel(404, 'disco', 'Este HD não está mais conectado.');
      let disco = await marcaDe(raiz);
      if (disco && banco.um('select 1 from contas where disco = ?', disco)) throw new ErroPainel(409, 'disco', 'Este HD já faz parte do painel.');
      try {
        await fsp.mkdir(path.join(raiz, RAIZ), { recursive: true });
        if (!disco) {
          disco = crypto.randomUUID();
          await fsp.writeFile(path.join(raiz, RAIZ, MARCA), JSON.stringify({ id: disco, aviso: 'O Painel Drives reconhece este HD por aqui. Não apague.' }));
        }
      } catch { throw new ErroPainel(502, 'hd', 'O Windows não deixou gravar neste HD.'); }
      const grande = d.total >= 0.9e12 ? `${Math.round(d.total / 1e12 * 10) / 10} TB`.replace('.', ',') : `${Math.round(d.total / 1e9)} GB`;
      const nome = `HD ${grande}`;
      let unico = nome;
      for (let n = 2; banco.um('select 1 from contas where email = ?', unico); n++) unico = `${nome} (${n})`;
      banco.rodar("insert into contas (email, nome, refresh, tipo, caminho, disco, formato, raiz, recebe, apaga) values (?, ?, '', 'hd', ?, ?, ?, 'raiz', 1, 1)", unico, d.nome || null, raiz, disco, d.formato);
      const { id } = banco.um('select id from contas where disco = ?', disco);
      await atualizarEspaco(id);
      return id;
    },

    // Procura cada HD, mesmo que o Windows tenha trocado a letra. Devolve os que acabaram de voltar.
    async verificar() {
      const voltaram = [];
      for (const c of banco.todos("select * from contas where tipo = 'hd'")) {
        let onde = await marcaDe(c.caminho) === c.disco ? c.caminho : null;
        for (const r of onde ? [] : raizes()) if (await marcaDe(r) === c.disco) { onde = r; break; }
        const estado = onde ? 'ativa' : 'desconectado';
        if (estado !== c.estado || (onde && onde !== c.caminho)) banco.rodar('update contas set estado = ?, caminho = ?, erro = null where id = ?', estado, onde || c.caminho, c.id);
        if (onde && c.estado !== 'ativa') voltaram.push(c.id);
      }
      return voltaram;
    },

    // Lê a pasta do painel. Só calcula o MD5 do que é novo ou mudou. "guardar(f)" recebe f = null para o que continua igual.
    async varrer(id, guardar) {
      await exigir(id);
      try {
        const limite = Date.now() - SEMANA;
        for (const f of await fsp.readdir(path.join(base(id), ENVIOS)).catch(() => [])) {
          const alvo = path.join(base(id), ENVIOS, f);
          if ((await fsp.stat(alvo).catch(() => null))?.mtimeMs < limite && f.endsWith('.json')) await cancelar(id, f.slice(0, -5)).catch(() => {});
        }
        const pastas = [''];
        while (pastas.length) {
          const rel = pastas.pop();
          for (const d of await fsp.readdir(path.join(base(id), ...rel.split('/')), { withFileTypes: true })) {
            if (d.name.startsWith('.') || /^(desktop\.ini|thumbs\.db)$/i.test(d.name)) continue;
            const r = rel ? `${rel}/${d.name}` : d.name;
            if (d.isDirectory()) { guardar(idDe(r), recursoDaPasta(r)); pastas.push(r); continue; }
            if (!d.isFile()) continue;
            const inteiro = path.join(base(id), ...r.split('/'));
            const s = await fsp.stat(inteiro).catch((e) => { if (e.code === 'ENOENT') return null; throw e; });
            if (!s) continue;
            const velho = banco.um('select tamanho, data, md5 from arquivos where conta_id = ? and id = ?', id, idDe(r));
            if (velho?.md5 && velho.tamanho === s.size && velho.data === Math.floor(s.mtimeMs)) { guardar(idDe(r), null); continue; }
            let f;
            try { f = await recurso(id, r, null, await somar(inteiro)); } catch (e) {
              if (['EBUSY', 'EPERM', 'EACCES', 'ENOENT'].includes(e.code)) { if (velho) guardar(idDe(r), null); continue; } // em uso por outro programa: fica para a próxima
              throw e;
            }
            guardar(idDe(r), f);
          }
        }
        await exigir(id); // saiu no meio: a lista está incompleta e não vale
      } catch (e) { await falhou(id, e); }
    },
  };
}
