// Genera imágenes placeholder (color sólido + etiqueta) para cualquier
// foto/portada real que todavía no exista en disco. Se usa desde
// projects.js como fallback transparente: en cuanto la foto real
// aparece en projects/<slug>/, deja de generarse su placeholder.
import sharp from 'sharp';

const HUES = [6, 24, 48, 96, 160, 190, 210, 260, 290, 330];
export const RATIOS = [
  [3, 4], [4, 3], [1, 1], [2, 3], [3, 2], [16, 9],
  [9, 16], [4, 3], [3, 4], [1, 1], [21, 9], [3, 2], [2, 3], [4, 3],
];
const BASE_LONG_EDGE = 1600;

export function hashIndex(str, mod) {
  let h = 0;
  for (const c of str) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % mod;
}

function dims(ratioW, ratioH) {
  if (ratioW >= ratioH) {
    const w = BASE_LONG_EDGE;
    const h = Math.round((BASE_LONG_EDGE * ratioH) / ratioW);
    return { w, h };
  }
  const h = BASE_LONG_EDGE;
  const w = Math.round((BASE_LONG_EDGE * ratioW) / ratioH);
  return { w, h };
}

function escapeXml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function placeholderDims(seedIndex) {
  const [rw, rh] = RATIOS[seedIndex % RATIOS.length];
  return dims(rw, rh);
}

export async function placeholderJpeg({ seedKey, seedIndex, label }) {
  const { w, h } = placeholderDims(seedIndex);
  const hue = HUES[(hashIndex(seedKey, 997) + seedIndex * 37) % HUES.length];
  const bg = `hsl(${hue}, 38%, 42%)`;
  const fg = `hsl(${hue}, 38%, 90%)`;
  const lines = label.split('\n');
  const longest = Math.max(...lines.map((l) => l.length));
  const fontSize = Math.max(12, Math.min(Math.round(w / 14), Math.round((w * 0.86) / (longest * 0.58))));
  const subSize = Math.round(fontSize * 0.5);
  const lineHeight = fontSize * 1.25;
  const startY = h / 2 - ((lines.length - 1) * lineHeight) / 2;
  const textLines = lines
    .map((line, i) => `<tspan x="50%" y="${startY + i * lineHeight}">${escapeXml(line)}</tspan>`)
    .join('');
  const svg = `
    <svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="${bg}"/>
      <text font-family="monospace" font-size="${fontSize}" fill="${fg}" text-anchor="middle">${textLines}</text>
      <text x="50%" y="${startY + lines.length * lineHeight + subSize * 0.3}" font-family="monospace"
        font-size="${subSize}" fill="${fg}" text-anchor="middle">${w}×${h} — placeholder</text>
    </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
}
