// Sonda analítica linear para o bairro. Este arquivo é a fonte do RGBE,
// sem captura externa. Executar com node scripts/bake-sky.mjs.
import { writeFileSync } from 'node:fs';
import { TextEncoder } from 'node:util';
import { URL } from 'node:url';
const width = 512,
  height = 256;
const bytes = [
  ...new TextEncoder().encode(
    '#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ' + height + ' +X ' + width + '\n',
  ),
];
const line = new Uint8Array(width * 4);
const sun = [-0.5, 0.78, 0.38];
const power = Math.hypot(...sun);
for (let v = 0; v < height; v++) {
  const elevation = Math.PI * (0.5 - (v + 0.5) / height);
  const y = Math.sin(elevation);
  for (let u = 0; u < width; u++) {
    const phi = 2 * Math.PI * ((u + 0.5) / width - 0.5);
    const x = Math.cos(elevation) * Math.cos(phi);
    const z = Math.cos(elevation) * Math.sin(phi);
    const dot = Math.max(0, (sun[0] * x + sun[1] * y + sun[2] * z) / power);
    const glare = 2.6 * dot ** 24 + 13 * dot ** 330 + 135 * dot ** 3000;
    const haze = Math.exp(-Math.abs(y) * 4.8);
    const block = Math.floor(u / 8);
    const roof = 0.005 + 0.24 * Math.cos(block * 4.51) ** 4;
    const front = y > -0.21 && y < roof && Math.cos(phi * 3) > -0.42;
    const window = front && u % 4 < 2 && v % 6 < 3;
    const bounce = 0.15 + 0.37 * Math.sin(block * 3.9) ** 2;
    const rgb = front
      ? window
        ? [0.09, 0.22, 0.36]
        : [bounce * 1.6, bounce, bounce * 0.82]
      : y < 0
        ? [0.33 + 0.12 * haze, 0.26 + 0.38 * haze, 0.26 + 0.68 * haze]
        : [
            0.39 + 1.3 * haze + glare,
            0.78 + 1.07 * haze + 0.86 * glare,
            1.42 + 0.59 * haze + 0.65 * glare,
          ];
    const e = Math.floor(Math.log2(Math.max(...rgb))) + 1;
    for (let i = 0; i < 3; i++) line[i * width + u] = rgb[i] * 2 ** (8 - e);
    line[3 * width + u] = e + 128;
  }
  bytes.push(2, 2, width >> 8, width & 255);
  for (let i = 0; i < line.length; ) {
    const end = (Math.floor(i / width) + 1) * width;
    let run = 1;
    while (run < 127 && i + run < end && line[i] === line[i + run]) run++;
    if (run >= 4) {
      bytes.push(128 + run, line[i]);
      i += run;
    } else {
      const start = i++;
      while (i < end && i - start < 128) {
        if (
          i + 3 < end &&
          line[i] === line[i + 1] &&
          line[i] === line[i + 2] &&
          line[i] === line[i + 3]
        )
          break;
        i++;
      }
      bytes.push(i - start, ...line.subarray(start, i));
    }
  }
}
writeFileSync(new URL('../public/arara/env_rio.hdr', import.meta.url), Uint8Array.from(bytes));
