/* AEGO Barber · gerador de QR Code (modo byte, correção M, versões 1–20) que devolve SVG.
   Pequeno e sem dependências; baseado no algoritmo de referência (ISO/IEC 18004). Usado no Pix copia e cola. */
const ECC_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
const BLOCOS_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];

function bit(x, i) { return ((x >>> i) & 1) !== 0; }
function modulosBrutos(v) {
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
  return r;
}
function capacidade(v) { return Math.floor(modulosBrutos(v) / 8) - ECC_M[v] * BLOCOS_M[v]; }
function gfMul(x, y) { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 0xff; }
function divisor(grau) {
  const r = new Array(grau).fill(0); r[grau - 1] = 1; let raiz = 1;
  for (let i = 0; i < grau; i++) {
    for (let j = 0; j < r.length; j++) { r[j] = gfMul(r[j], raiz); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
    raiz = gfMul(raiz, 0x02);
  }
  return r;
}
function resto(dados, div) {
  const r = new Array(div.length).fill(0);
  for (const b of dados) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= gfMul(c, f); }); }
  return r;
}
function alinhamentos(v) {
  if (v === 1) return [];
  const n = Math.floor(v / 7) + 2, passo = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, r = [6];
  for (let p = v * 4 + 17 - 7; r.length < n; p -= passo) r.splice(1, 0, p);
  return r;
}

export function qrMatriz(texto) {
  const bytes = Array.from(new TextEncoder().encode(String(texto)));
  let v = 1;
  for (; v <= 20; v++) { const cc = v < 10 ? 8 : 16; if (4 + cc + bytes.length * 8 <= capacidade(v) * 8) break; }
  if (v > 20) throw new Error('qr: texto grande demais');
  const cap = capacidade(v) * 8, bits = [];
  const por = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  por(4, 4); por(bytes.length, v < 10 ? 8 : 16); bytes.forEach((b) => por(b, 8));
  por(0, Math.min(4, cap - bits.length)); por(0, (8 - bits.length % 8) % 8);
  const dados = [];
  for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; dados.push(b); }
  for (let p = 0xec; dados.length < cap / 8; p ^= 0xec ^ 0x11) dados.push(p);
  // blocos + correção de erros, intercalados
  const nb = BLOCOS_M[v], ecl = ECC_M[v], brutos = Math.floor(modulosBrutos(v) / 8);
  const curtos = nb - brutos % nb, tamCurto = Math.floor(brutos / nb), div = divisor(ecl), blocos = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const d = dados.slice(k, k + tamCurto - ecl + (i < curtos ? 0 : 1)); k += d.length;
    const e = resto(d, div); if (i < curtos) d.push(0); blocos.push(d.concat(e));
  }
  const final = [];
  for (let i = 0; i < blocos[0].length; i++) blocos.forEach((b, j) => { if (i !== tamCurto - ecl || j >= curtos) final.push(b[i]); });

  const n = v * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const fn = Array.from({ length: n }, () => new Array(n).fill(false));
  const pos = (x, y, d) => { m[y][x] = d; fn[y][x] = true; };
  for (let i = 0; i < n; i++) { pos(6, i, i % 2 === 0); pos(i, 6, i % 2 === 0); }
  [[3, 3], [n - 4, 3], [3, n - 4]].forEach(([x, y]) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)), xx = x + dx, yy = y + dy;
      if (xx >= 0 && xx < n && yy >= 0 && yy < n) pos(xx, yy, d !== 2 && d !== 4);
    }
  });
  const al = alinhamentos(v), na = al.length;
  for (let i = 0; i < na; i++) for (let j = 0; j < na; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) pos(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const formato = (mask) => {
    const d = (0 << 3) | mask; let r = d;            // nível M = 00
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412;
    for (let i = 0; i <= 5; i++) pos(8, i, bit(b, i));
    pos(8, 7, bit(b, 6)); pos(8, 8, bit(b, 7)); pos(7, 8, bit(b, 8));
    for (let i = 9; i < 15; i++) pos(14 - i, 8, bit(b, i));
    for (let i = 0; i < 8; i++) pos(n - 1 - i, 8, bit(b, i));
    for (let i = 8; i < 15; i++) pos(8, n - 15 + i, bit(b, i));
    pos(8, n - 8, true);
  };
  formato(0);
  if (v >= 7) {
    let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (v << 12) | r;
    for (let i = 0; i < 18; i++) { const a = n - 11 + i % 3, c = Math.floor(i / 3); pos(a, c, bit(b, i)); pos(c, a, bit(b, i)); }
  }
  let k = 0;
  for (let dir = n - 1; dir >= 1; dir -= 2) {
    if (dir === 6) dir = 5;
    for (let vt = 0; vt < n; vt++) for (let j = 0; j < 2; j++) {
      const x = dir - j, sobe = ((dir + 1) & 2) === 0, y = sobe ? n - 1 - vt : vt;
      if (!fn[y][x] && k < final.length * 8) { m[y][x] = bit(final[k >>> 3], 7 - (k & 7)); k++; }
    }
  }
  const MASK = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
    (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
  const aplicar = (q) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fn[y][x] && MASK[q](x, y)) m[y][x] = !m[y][x]; };
  const penal = () => {   // regras 1, 2 e 4 (suficiente para escolher uma boa máscara)
    let p = 0, escuros = 0;
    for (let a = 0; a < 2; a++) for (let i = 0; i < n; i++) {
      let run = 1;
      for (let j = 1; j <= n; j++) {
        const cur = j < n ? (a ? m[j][i] : m[i][j]) : null, ant = a ? m[j - 1][i] : m[i][j - 1];
        if (cur === ant) run++; else { if (run >= 5) p += run - 2; run = 1; }
      }
    }
    for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3; }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) escuros++;
    return p + Math.floor(Math.abs(escuros * 20 - n * n * 10) / (n * n)) * 10;
  };
  let melhor = 0, menor = Infinity;
  for (let q = 0; q < 8; q++) { aplicar(q); formato(q); const p = penal(); if (p < menor) { menor = p; melhor = q; } aplicar(q); }
  aplicar(melhor); formato(melhor);
  return m;
}

export function qrSvg(texto, cor = '#211f1b') {
  const m = qrMatriz(texto), n = m.length, b = 4, t = n + b * 2;
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) d += `M${x + b} ${y + b}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" shape-rendering="crispEdges"><rect width="${t}" height="${t}" fill="#fff"/><path fill="${cor}" d="${d}"/></svg>`;
}
