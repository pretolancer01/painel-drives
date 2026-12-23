// Gera PNG simples sem biblioteca: ícone do painel e fotos da demonstração.
import zlib from 'node:zlib';

export function png(lado, cor) {
  const linhas = Buffer.alloc((lado * 3 + 1) * lado);
  for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) linhas.set(cor(x / lado, y / lado), y * (lado * 3 + 1) + 1 + x * 3);
  const bloco = (tipo, dados) => {
    const t = Buffer.concat([Buffer.from(tipo), dados]);
    const n = Buffer.alloc(4); n.writeUInt32BE(dados.length);
    const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(t));
    return Buffer.concat([n, t, c]);
  };
  const cab = Buffer.alloc(13);
  cab.writeUInt32BE(lado, 0); cab.writeUInt32BE(lado, 4); cab[8] = 8; cab[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco('IHDR', cab), bloco('IDAT', zlib.deflateSync(linhas)), bloco('IEND', Buffer.alloc(0))]);
}

// três fotos empilhadas sobre fundo verde
export const icone = (x, y) => {
  const dentro = (x0, y0, l, a) => x > x0 && x < x0 + l && y > y0 && y < y0 + a;
  if (dentro(0.24, 0.40, 0.52, 0.36)) {
    if (Math.hypot(x - 0.38, y - 0.50) < 0.045) return [250, 204, 21];
    if (y > 0.74 - Math.max(0, 0.20 - Math.abs(x - 0.58)) - 0.02) return [15, 118, 110];
    return [255, 255, 255];
  }
  if (dentro(0.29, 0.33, 0.42, 0.05)) return [153, 225, 217];
  if (dentro(0.34, 0.26, 0.32, 0.05)) return [94, 190, 180];
  return [15, 118, 110];
};
