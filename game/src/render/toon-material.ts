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
  laneStripe: 0xffffff,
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

export interface ToonMaterialOptions {
  /** Cor base chapada (hex ou `THREE.ColorRepresentation`). */
  readonly color: THREE.ColorRepresentation;
  /** Cor da sombra colorida do bioma (padrão índigo `#2B235A`). */
  readonly shadowColor?: THREE.ColorRepresentation;
  /** Quantidade de bandas de iluminação cel-shading (2 ou 3; padrão 3). */
  readonly bands?: 2 | 3;
  /** Cor do rim light (padrão ciano claro `#8CF0FF`). */
  readonly rimColor?: THREE.ColorRepresentation;
  /** Força do rim light `[0..2]` (padrão 0.45). */
  readonly rimStrength?: number;
  /** Expoente de foco do rim light (padrão 3.0). */
  readonly rimPower?: number;
  /** Cor emissiva opcional (ex.: fone over-ear, moeda, portal, wall-run). */
  readonly emissiveColor?: THREE.ColorRepresentation;
  /** Intensidade emissiva inicial (padrão 0). */
  readonly emissiveStrength?: number;
  /** Textura pequena (≤256px) para listras/setas/guias. */
  readonly map?: THREE.Texture | null;
  /** Modo de composição da textura (`'replace'` preserva cores exatas; `'alpha'` mistura por alpha; `'multiply'` multiplica suavemente). Padrão `'replace'`. */
  readonly mapBlendMode?: 'replace' | 'alpha' | 'multiply';
  /** Repetição UV da textura (padrão `(1, 1)`). */
  readonly uvScale?: readonly [number, number];
  /** Se verdadeiro, aplica névoa colorida integrada ao shader (padrão `true`). */
  readonly fogEnabled?: boolean;
  /** Cor da névoa (padrão `URBAN_PALETTE.fogColor`). */
  readonly fogColor?: THREE.ColorRepresentation;
  /** Distância inicial da névoa em metros (padrão 36 m). */
  readonly fogNear?: number;
  /** Distância final da névoa em metros (padrão 130 m). */
  readonly fogFar?: number;
  /** Intensidade do halftone inline `[0..1]` (padrão 0.16; desligado em presets baixos). */
  readonly halftoneStrength?: number;
  /** Lado de renderização (padrão `THREE.FrontSide`). */
  readonly side?: THREE.Side;
  /** Transparência opcional (padrão `false`). */
  readonly transparent?: boolean;
  /** Opacidade `[0..1]` (padrão 1.0). */
  readonly opacity?: number;
}

const DEFAULT_LIGHT_DIR = new THREE.Vector3(0.42, 0.78, 0.46).normalize();

const TOON_VERTEX_SHADER = /* glsl */ `
uniform vec2 uUvScale;

varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec2 vToonUv;

void main() {
  vToonUv = uv * uUvScale;

  vec4 localPosition = vec4(position, 1.0);
  vec3 localNormal = normal;

  #ifdef USE_INSTANCING
    localPosition = instanceMatrix * localPosition;
    localNormal = mat3(instanceMatrix) * localNormal;
  #endif

  vec4 worldPosition = modelMatrix * localPosition;
  vWorldPos = worldPosition.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * localNormal);

  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const TOON_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uBaseColor;
uniform vec3 uShadowColor;
uniform vec3 uLightDir;
uniform float uBands;
uniform vec3 uRimColor;
uniform float uRimStrength;
uniform float uRimPower;
uniform vec3 uEmissiveColor;
uniform float uEmissiveStrength;
uniform sampler2D uMap;
uniform float uUseMap;
uniform float uMapMode;
uniform float uFogEnabled;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uHalftoneStrength;
uniform float uOpacity;

varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec2 vToonUv;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 L = normalize(uLightDir);
  vec3 V = normalize(cameraPosition - vWorldPos);

  vec3 albedo = uBaseColor;
  if (uUseMap > 0.5) {
    vec4 tex = texture2D(uMap, vToonUv);
    if (uMapMode > 1.5) {
      // 'replace': usa as cores saturadas da textura diretamente (zero canal zerado).
      albedo = tex.rgb;
    } else if (uMapMode > 0.5) {
      // 'alpha': compõe padrão sobre uBaseColor pela máscara alpha.
      albedo = mix(uBaseColor, tex.rgb, tex.a);
    } else {
      // 'multiply': evita preto puro misturando levemente com uBaseColor.
      albedo = mix(uBaseColor, uBaseColor * tex.rgb, 0.85);
    }
  }

  float ndl = dot(N, L) * 0.5 + 0.5;
  float shade;
  if (uBands < 2.5) {
    // 2 bandas Hi-Fi Rush bem nítidas com AA suave contra shimmer.
    shade = smoothstep(0.46, 0.52, ndl);
  } else {
    // 3 bandas: sombra índigo -> mid-tone -> luz chapada saturada.
    float mid = smoothstep(0.32, 0.37, ndl);
    float lit = smoothstep(0.66, 0.72, ndl);
    shade = mix(0.0, 0.56, mid);
    shade = mix(shade, 1.0, lit);
  }

  // Sombra colorida (nunca preto puro): mistura albedo com matiz índigo vibrante do bioma.
  vec3 shadowTint = mix(uShadowColor, albedo * (uShadowColor * 1.65 + vec3(0.08, 0.06, 0.14)), 0.55);
  shadowTint = max(shadowTint, uShadowColor * 0.65);
  vec3 color = mix(shadowTint, albedo, shade);

  // Halftone inline sutil apenas em área sombreada (sem pós fullscreen).
  if (uHalftoneStrength > 0.001 && shade < 0.75) {
    vec2 cell = fract(gl_FragCoord.xy * 0.16) - 0.5;
    float dist = length(cell);
    float dotMask = step(dist, 0.24 * (1.0 - shade));
    color = mix(color, uShadowColor * 0.88, dotMask * uHalftoneStrength);
  }

  // Rim light direcionado para cima/lados para destacar silhueta do jogador e obstáculos.
  float fresnel = 1.0 - max(dot(N, V), 0.0);
  float rimMask = smoothstep(0.45, 0.82, pow(fresnel, uRimPower));
  float rimUpBias = clamp(N.y * 0.45 + 0.75, 0.35, 1.15);
  color += uRimColor * rimMask * uRimStrength * rimUpBias;

  // Emissivo rítmico (fones, moedas, wall-run, portal).
  color += uEmissiveColor * uEmissiveStrength;

  // Fog colorida urbana integrada (zero custo extra de pós-processamento).
  if (uFogEnabled > 0.5) {
    float camDist = length(cameraPosition - vWorldPos);
    float fogFactor = smoothstep(uFogNear, uFogFar, camDist);
    color = mix(color, uFogColor, fogFactor);
  }

  gl_FragColor = vec4(color, uOpacity);
  #include <colorspace_fragment>
}
`;

export interface ToonUniformMap {
  [uniform: string]: THREE.IUniform<unknown>;
  uBaseColor: THREE.IUniform<THREE.Color>;
  uShadowColor: THREE.IUniform<THREE.Color>;
  uLightDir: THREE.IUniform<THREE.Vector3>;
  uBands: THREE.IUniform<number>;
  uRimColor: THREE.IUniform<THREE.Color>;
  uRimStrength: THREE.IUniform<number>;
  uRimPower: THREE.IUniform<number>;
  uEmissiveColor: THREE.IUniform<THREE.Color>;
  uEmissiveStrength: THREE.IUniform<number>;
  uMap: THREE.IUniform<THREE.Texture | null>;
  uUseMap: THREE.IUniform<number>;
  uMapMode: THREE.IUniform<number>;
  uUvScale: THREE.IUniform<THREE.Vector2>;
  uFogEnabled: THREE.IUniform<number>;
  uFogColor: THREE.IUniform<THREE.Color>;
  uFogNear: THREE.IUniform<number>;
  uFogFar: THREE.IUniform<number>;
  uHalftoneStrength: THREE.IUniform<number>;
  uOpacity: THREE.IUniform<number>;
}

export type ToonShaderMaterial = THREE.ShaderMaterial & {
  uniforms: ToonUniformMap;
};

const fallbackWhiteTexture = createFallbackDataTexture();

function createFallbackDataTexture(): THREE.DataTexture {
  const data = new Uint8Array([255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

/** Cria um `ShaderMaterial` cel-shaded leve compatível com WebGL2/WebGL1 e `InstancedMesh`. */
export function createToonMaterial(options: ToonMaterialOptions): ToonShaderMaterial {
  const map = options.map ?? null;
  const uvScale = options.uvScale ?? [1, 1];
  const blendMode = options.mapBlendMode ?? 'replace';
  const mapModeValue = blendMode === 'replace' ? 2 : blendMode === 'alpha' ? 1 : 0;
  const uniforms: ToonUniformMap = {
    uBaseColor: { value: new THREE.Color(options.color) },
    uShadowColor: { value: new THREE.Color(options.shadowColor ?? URBAN_PALETTE.shadowIndigo) },
    uLightDir: { value: DEFAULT_LIGHT_DIR.clone() },
    uBands: { value: options.bands ?? 3 },
    uRimColor: { value: new THREE.Color(options.rimColor ?? 0x8ef2ff) },
    uRimStrength: { value: options.rimStrength ?? 0.42 },
    uRimPower: { value: options.rimPower ?? 2.8 },
    uEmissiveColor: { value: new THREE.Color(options.emissiveColor ?? 0x000000) },
    uEmissiveStrength: { value: options.emissiveStrength ?? 0 },
    uMap: { value: map ?? fallbackWhiteTexture },
    uUseMap: { value: map ? 1 : 0 },
    uMapMode: { value: mapModeValue },
    uUvScale: { value: new THREE.Vector2(uvScale[0], uvScale[1]) },
    uFogEnabled: { value: options.fogEnabled === false ? 0 : 1 },
    uFogColor: { value: new THREE.Color(options.fogColor ?? URBAN_PALETTE.fogColor) },
    uFogNear: { value: options.fogNear ?? 38 },
    uFogFar: { value: options.fogFar ?? 135 },
    uHalftoneStrength: { value: options.halftoneStrength ?? 0.14 },
    uOpacity: { value: options.opacity ?? 1 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: TOON_VERTEX_SHADER,
    fragmentShader: TOON_FRAGMENT_SHADER,
    side: options.side ?? THREE.FrontSide,
    transparent: options.transparent ?? false,
    depthWrite: !(options.transparent ?? false),
    toneMapped: false,
  }) as ToonShaderMaterial;

  return material;
}

/** Atualiza uniform de halftone em lote sem alocar (usado ao trocar preset de qualidade). */
export function setMaterialsHalftone(
  materials: readonly ToonShaderMaterial[],
  enabled: boolean,
  strength = 0.14,
): void {
  const value = enabled ? strength : 0;
  for (let i = 0; i < materials.length; i += 1) {
    const mat = materials[i];
    if (mat) {
      mat.uniforms.uHalftoneStrength.value = value;
    }
  }
}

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

  ctx.fillStyle = bgHex ?? '#FFFFFF';
  ctx.fillRect(0, 0, size, size);

  switch (kind) {
    case 'stripes':
      drawHazardStripes(ctx, size, bgHex ?? '#FF2E4D');
      break;
    case 'arrows_up':
      drawChevrons(ctx, size, 'up', bgHex ?? '#FF2E4D', '#342A6E', '#FFF4A3');
      break;
    case 'arrows_down':
      drawChevrons(ctx, size, 'down', bgHex ?? '#FF2E4D', '#342A6E', '#FFFFFF');
      break;
    case 'chevron_side':
      drawChevrons(ctx, size, 'right', bgHex ?? '#00E5B0', '#2B235A', '#FFFFFF');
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
  ctx.fillStyle = '#FFFFFF';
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
  ctx.fillStyle = '#FFFFFF';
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
  ctx.fillStyle = '#FFFFFF';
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
  ctx.fillStyle = '#FFFFFF';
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
