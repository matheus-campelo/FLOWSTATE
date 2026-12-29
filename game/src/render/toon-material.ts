import * as THREE from 'three';

import type { ObstacleVisualCue } from '../core/contracts';

/**
 * Paleta urbana Hi-Fi Rush (Parkour M0).
 * Regra de arte: cores chapadas saturadas, sombra índigo (NUNCA preto puro).
 */
export const URBAN_PALETTE = {
  /** Céu ciano chapado (banda superior). */
  skyTop: 0x1aa8ff,
  /** Céu ciano médio (banda central). */
  skyMid: 0x29c7ff,
  /** Céu ciano claro (banda próxima do horizonte). */
  skyLow: 0x7ae7ff,
  /** Horizonte e névoa colorida urbana. */
  fogColor: 0xa2e9ff,
  /** Sombra cel-shading urbana (índigo vibrante, nunca preto puro). */
  shadowIndigo: 0x342a6e,
  /** Contorno dark ink índigo (nunca preto puro). */
  outlineInk: 0x1e1640,
  /** Luz solar direcional quente (suave para não estourar saturação). */
  sunWarm: 0xfff6e0,

  /** Concreto claro quente dos telhados jogáveis. */
  concreteLight: 0xefe9dc,
  /** Borda/mureta quente de telhado. */
  concreteTrim: 0xd9cbb8,
  /** Laje lateral / corpo de edifício jogável. */
  concreteMid: 0xc2c6db,
  /** Faixa pintada de pista. */
  laneStripe: 0xf4f1e9,
  /** Asfalto/pista contrastante para faixas laterais. */
  rooftopDeck: 0x525075,

  /** Laranja vibrante (assinatura urbana). */
  accentOrange: 0xff6b2b,
  /** Perigo vermelho/laranja saturado (obstáculos fatais / viga aérea). */
  dangerRed: 0xff2e4d,
  /** Amarelo moeda/coletável. */
  coinYellow: 0xffd426,
  /** Turquesa vibrante (wall-run / flow). */
  wallRunTurquoise: 0x00e5b0,
  /** Ciano elétrico (detalhes rítmicos / portal / rim light). */
  electricCyan: 0x00e0ff,
  /** Magenta vibrante (portal / grafite / pop urbano). */
  accentMagenta: 0xff3da5,

  /** Horizonte urbano (prédios chunky sem outline, valores mais suaves). */
  skylineFar: 0x6baee8,
  skylineMid: 0x558fd8,
  skylineNear: 0x4573be,

  /** Protagonista urbano (Hi-Fi Rush / Jet Set Radio). */
  heroJacket: 0xff5a1f,
  heroJacketTrim: 0x00e0ff,
  heroPants: 0x2f4396,
  heroSkin: 0xf7bfa0,
  heroHair: 0x2b2868,
  heroHairHighlight: 0xff3da5,
  heroSneaker: 0xfaf8f2,
  heroSneakerSole: 0xff5a1f,
  heroHeadphoneFrame: 0x2a2359,
  heroHeadphoneGlow: 0xffe14d,
  heroBackpack: 0x16d9c4,
  shadowBlob: 0x2b235a,
} as const;

export type ToonTextureKind =
  | ObstacleVisualCue
  | 'rooftop_lanes'
  | 'sky_bands'
  | 'portal_stripe'
  | 'coin_face';

/**
 * Gera uma textura Canvas 2D pequena (≤256px) para leitura de obstáculo por
 * geometria + padrão + cor (acessibilidade). Em ambiente sem DOM retorna `null`.
 */
export function createCueTexture(
  kind: ToonTextureKind,
  sizePx = 128,
  bgHex?: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') {
    return null;
  }

  const size = Math.min(256, Math.max(64, Math.floor(sizePx)));
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  ctx.fillStyle = bgHex ?? '#F4F1E9';
  ctx.fillRect(0, 0, size, size);

  switch (kind) {
    case 'stripes':
      drawHazardStripes(ctx, size, bgHex ?? '#FF2E4D');
      break;
    case 'arrows_up':
      drawChevrons(ctx, size, 'up', bgHex ?? '#FF2E4D', '#342A6E', '#FFF4A3');
      break;
    case 'arrows_down':
      drawChevrons(ctx, size, 'down', bgHex ?? '#FF2E4D', '#342A6E', '#F4F1E9');
      break;
    case 'chevron_side':
      drawChevrons(ctx, size, 'right', bgHex ?? '#00E5B0', '#2B235A', '#F4F1E9');
      break;
    case 'rail_glow':
      drawRailLines(ctx, size);
      break;
    case 'rooftop_lanes':
      drawRooftopLanes(ctx, size);
      break;
    case 'sky_bands':
      drawSkyBands(ctx, size);
      break;
    case 'portal_stripe':
      drawPortalStripes(ctx, size);
      break;
    case 'coin_face':
      drawCoinFace(ctx, size);
      break;
    case 'none':
      break;
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = kind === 'sky_bands' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  texture.wrapT = kind === 'sky_bands' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function drawHazardStripes(ctx: CanvasRenderingContext2D, s: number, baseHex: string): void {
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, s, s);
  // Listras diagonais índigo saturadas (nunca preto puro) para alto contraste gráfico.
  ctx.fillStyle = '#342A6E';
  const step = s / 4;
  ctx.beginPath();
  for (let x = -s; x < s * 2; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x + step * 0.44, 0);
    ctx.lineTo(x + step * 0.44 - s, s);
    ctx.lineTo(x - s, s);
    ctx.closePath();
  }
  ctx.fill();
  // Faixas de aviso amarelas superior e inferior com friso claro.
  ctx.fillStyle = '#FFE14D';
  ctx.fillRect(0, 0, s, s * 0.1);
  ctx.fillRect(0, s * 0.9, s, s * 0.1);
  ctx.fillStyle = '#F4F1E9';
  ctx.fillRect(0, s * 0.1, s, s * 0.025);
  ctx.fillRect(0, s * 0.875, s, s * 0.025);
}

function drawChevrons(
  ctx: CanvasRenderingContext2D,
  s: number,
  dir: 'up' | 'down' | 'right',
  baseHex: string,
  darkInk: string,
  accent: string,
): void {
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, s, s);

  ctx.save();
  ctx.translate(s * 0.5, s * 0.5);
  if (dir === 'down') {
    ctx.rotate(Math.PI);
  } else if (dir === 'right') {
    ctx.rotate(Math.PI * 0.5);
  }

  // Moldura lateral contrastada em índigo (nunca preto puro).
  ctx.fillStyle = darkInk;
  ctx.fillRect(-s * 0.5, -s * 0.5, s * 0.11, s);
  ctx.fillRect(s * 0.39, -s * 0.5, s * 0.11, s);

  // Dois chevrons bem gordos e legíveis em movimento.
  const drawOne = (yOffset: number, stroke: string, width: number): void => {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.3, yOffset + s * 0.15);
    ctx.lineTo(0, yOffset - s * 0.15);
    ctx.lineTo(s * 0.3, yOffset + s * 0.15);
    ctx.stroke();
  };

  drawOne(-s * 0.17, darkInk, s * 0.19);
  drawOne(-s * 0.17, accent, s * 0.1);
  drawOne(s * 0.21, darkInk, s * 0.19);
  drawOne(s * 0.21, accent, s * 0.1);

  ctx.restore();
}

function drawRailLines(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.fillStyle = '#00D8FF';
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = '#F4F1E9';
  ctx.fillRect(0, s * 0.2, s, s * 0.18);
  ctx.fillRect(0, s * 0.62, s, s * 0.18);
}

function drawRooftopLanes(ctx: CanvasRenderingContext2D, s: number): void {
  // Concreto quente claro com juntas gráficas de placas e 3 faixas legíveis.
  ctx.fillStyle = '#EFE9DC';
  ctx.fillRect(0, 0, s, s);

  // Faixa alternada sutil para percepção forte de velocidade!
  ctx.fillStyle = '#E5DFD2';
  ctx.fillRect(0, 0, s, s * 0.5);

  // Linhas divisórias das 3 faixas (1/3 e 2/3 da largura).
  ctx.fillStyle = '#F4F1E9';
  const lane1 = s / 3;
  const lane2 = (s * 2) / 3;
  const dashH = s * 0.34;
  ctx.fillRect(lane1 - s * 0.02, s * 0.08, s * 0.04, dashH);
  ctx.fillRect(lane1 - s * 0.02, s * 0.58, s * 0.04, dashH);
  ctx.fillRect(lane2 - s * 0.02, s * 0.08, s * 0.04, dashH);
  ctx.fillRect(lane2 - s * 0.02, s * 0.58, s * 0.04, dashH);

  // Bordas externas vibrantes laranja com friso índigo (guiam o olho no celular).
  ctx.fillStyle = '#FF6B2B';
  ctx.fillRect(0, 0, s * 0.042, s);
  ctx.fillRect(s * 0.958, 0, s * 0.042, s);
  ctx.fillStyle = '#342A6E';
  ctx.fillRect(s * 0.042, 0, s * 0.012, s);
  ctx.fillRect(s * 0.946, 0, s * 0.012, s);

  // Junta longitudinal sutil.
  ctx.fillStyle = '#C9BFAE';
  ctx.fillRect(0, s * 0.49, s, s * 0.02);
  ctx.fillRect(0, s * 0.98, s, s * 0.02);
}

function drawSkyBands(ctx: CanvasRenderingContext2D, s: number): void {
  // Bandas chapadas estilo cartoon Hi-Fi Rush (zero gradiente fotográfico).
  ctx.fillStyle = '#189BFF';
  ctx.fillRect(0, 0, s, s * 0.28);
  ctx.fillStyle = '#29C7FF';
  ctx.fillRect(0, s * 0.28, s, s * 0.24);
  ctx.fillStyle = '#60DCFF';
  ctx.fillRect(0, s * 0.52, s, s * 0.2);
  ctx.fillStyle = '#9CEAFF';
  ctx.fillRect(0, s * 0.72, s, s * 0.14);
  ctx.fillStyle = '#D4F7FF';
  ctx.fillRect(0, s * 0.86, s, s * 0.14);
}

function drawPortalStripes(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.fillStyle = '#FF3DA5';
  ctx.fillRect(0, 0, s, s);
  const band = s / 6;
  for (let i = 0; i < 6; i += 2) {
    ctx.fillStyle = i === 2 ? '#FFE14D' : '#00E0FF';
    ctx.fillRect(0, i * band, s, band);
  }
}

function drawCoinFace(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.fillStyle = '#FFD426';
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = '#FFA400';
  ctx.fillRect(s * 0.12, s * 0.12, s * 0.76, s * 0.76);
  ctx.fillStyle = '#F4F1E9';
  ctx.beginPath();
  ctx.moveTo(s * 0.5, s * 0.2);
  ctx.lineTo(s * 0.62, s * 0.42);
  ctx.lineTo(s * 0.84, s * 0.5);
  ctx.lineTo(s * 0.62, s * 0.58);
  ctx.lineTo(s * 0.5, s * 0.8);
  ctx.lineTo(s * 0.38, s * 0.58);
  ctx.lineTo(s * 0.16, s * 0.5);
  ctx.lineTo(s * 0.38, s * 0.42);
  ctx.closePath();
  ctx.fill();
}
