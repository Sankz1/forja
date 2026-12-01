// Genera launcher/Forja.ico: cuadrado redondeado violeta #8b7cff con una "F" oscura. Sin dependencias.
import fs from 'node:fs';
const sizes = [16, 32, 48];
function image(n) {
  const px = Buffer.alloc(n * n * 4);
  const r = n * 0.22;
  const inRound = (x, y) => {
    const cx = Math.min(Math.max(x, r), n - 1 - r), cy = Math.min(Math.max(y, r), n - 1 - r);
    return Math.hypot(x - cx, y - cy) <= r;
  };
  const u = n / 16;
  const inF = (x, y) => (x >= 4*u && x < 6.5*u && y >= 3*u && y < 13*u) || (x >= 4*u && x < 12*u && y >= 3*u && y < 5.5*u) || (x >= 4*u && x < 10*u && y >= 7*u && y < 9.2*u);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = ((n - 1 - y) * n + x) * 4; // BMP: filas de abajo arriba
    if (!inRound(x, y)) continue;
    const c = inF(x, y) ? [0x1a, 0x13, 0x12] : [0xff, 0x7c, 0x8b]; // BGR
    px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255;
  }
  const hdr = Buffer.alloc(40);
  hdr.writeUInt32LE(40, 0); hdr.writeInt32LE(n, 4); hdr.writeInt32LE(n * 2, 8);
  hdr.writeUInt16LE(1, 12); hdr.writeUInt16LE(32, 14); hdr.writeUInt32LE(px.length, 20);
  return Buffer.concat([hdr, px, Buffer.alloc(((n + 31) >> 5) * 4 * n)]); // + mascara AND vacia
}
const imgs = sizes.map(image);
const dir = Buffer.alloc(6 + 16 * sizes.length);
dir.writeUInt16LE(1, 2); dir.writeUInt16LE(sizes.length, 4);
let off = dir.length;
sizes.forEach((n, i) => {
  const e = 6 + i * 16;
  dir[e] = n; dir[e + 1] = n; dir.writeUInt16LE(1, e + 4); dir.writeUInt16LE(32, e + 6);
  dir.writeUInt32LE(imgs[i].length, e + 8); dir.writeUInt32LE(off, e + 12);
  off += imgs[i].length;
});
fs.writeFileSync(new URL('./Forja.ico', import.meta.url), Buffer.concat([dir, ...imgs]));
