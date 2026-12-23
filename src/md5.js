// MD5 com estado que pode ser guardado, para continuar um envio depois de reiniciar.
// O Google informa o MD5 de cada arquivo; aqui ele serve só para conferência, não para segurança.
const GIROS = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const K = Int32Array.from({ length: 64 }, (_, i) => Math.floor(2 ** 32 * Math.abs(Math.sin(i + 1))) | 0);

export class MD5 {
  constructor(estado) {
    const e = estado ? JSON.parse(estado) : { h: [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476], total: 0, resto: [] };
    this.h = Int32Array.from(e.h);
    this.total = e.total;
    this.resto = Uint8Array.from(e.resto);
  }

  exportar() { return JSON.stringify({ h: [...this.h], total: this.total, resto: [...this.resto] }); }

  atualizar(bytes) {
    this.total += bytes.length;
    let i = 0;
    if (this.resto.length) {
      i = Math.min(64 - this.resto.length, bytes.length);
      const junto = new Uint8Array(this.resto.length + i);
      junto.set(this.resto);
      junto.set(bytes.subarray(0, i), this.resto.length);
      this.resto = junto;
      if (junto.length < 64) return this;
      this.#blocos(junto, 0, 64);
    }
    const fim = i + Math.floor((bytes.length - i) / 64) * 64;
    this.#blocos(bytes, i, fim);
    this.resto = bytes.slice(fim);
    return this;
  }

  final() {
    const n = this.resto.length;
    const fim = new Uint8Array(n < 56 ? 64 : 128);
    fim.set(this.resto);
    fim[n] = 0x80;
    const v = new DataView(fim.buffer);
    v.setUint32(fim.length - 8, (this.total * 8) >>> 0, true);
    v.setUint32(fim.length - 4, Math.floor(this.total / 2 ** 29), true);
    const guardado = this.h.slice();
    this.#blocos(fim, 0, fim.length);
    const hex = [...new Uint8Array(this.h.buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
    this.h = guardado;
    return hex;
  }

  #blocos(d, inicio, fim) {
    let [a0, b0, c0, d0] = this.h;
    const m = new Int32Array(16);
    for (let p = inicio; p < fim; p += 64) {
      for (let j = 0, q = p; j < 16; j++, q += 4) m[j] = d[q] | (d[q + 1] << 8) | (d[q + 2] << 16) | (d[q + 3] << 24);
      let a = a0, b = b0, c = c0, e = d0;
      for (let i = 0; i < 64; i++) {
        let f, g;
        if (i < 16) { f = (b & c) | (~b & e); g = i; }
        else if (i < 32) { f = (e & b) | (~e & c); g = (5 * i + 1) & 15; }
        else if (i < 48) { f = b ^ c ^ e; g = (3 * i + 5) & 15; }
        else { f = c ^ (b | ~e); g = (7 * i) & 15; }
        const s = GIROS[(i >> 4) * 4 + (i & 3)];
        const t = (a + f + K[i] + m[g]) | 0;
        a = e; e = c; c = b;
        b = (b + ((t << s) | (t >>> (32 - s)))) | 0;
      }
      a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + e) | 0;
    }
    this.h = Int32Array.of(a0, b0, c0, d0);
  }
}
