import * as THREE from 'three';

import type { ObstacleVisualCue } from '../core/contracts';

/**
 * Paleta estrutural de zona Hi-Fi Rush.
 * Regra de arte: cores chapadas saturadas, sombra índigo/roxa (NUNCA preto puro).
 */
export interface ZonePalette {
  readonly skyTop: number;
  readonly skyMid: number;
  readonly skyLow: number;
  readonly fogColor: number;
  readonly shadowIndigo: number;
  readonly outlineInk: number;
  readonly sunWarm: number;

  readonly concreteLight: number;
  readonly concreteTrim: number;
  readonly concreteMid: number;
  readonly laneStripe: number;
  readonly rooftopDeck: number;

  readonly accentOrange: number;
  readonly dangerRed: number;
  readonly coinYellow: number;
  readonly wallRunTurquoise: number;
  readonly electricCyan: number;
  readonly accentMagenta: number;

  readonly skylineFar: number;
  readonly skylineMid: number;
  readonly skylineNear: number;

  readonly heroJacket: number;
  readonly heroJacketTrim: number;
  readonly heroPants: number;
  readonly heroSkin: number;
  readonly heroHair: number;
  readonly heroHairHighlight: number;
  readonly heroSneaker: number;
  readonly heroSneakerSole: number;
  readonly heroHeadphoneFrame: number;
  readonly heroHeadphoneGlow: number;
  readonly heroBackpack: number;
  readonly shadowBlob: number;
}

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
} as const satisfies ZonePalette;

/**
 * Paleta Orla/Skate pôr do sol Hi-Fi Rush (Skate M1).
 * Bandas quentes rosa/magenta/laranja, sombra roxa/índigo (nunca preto puro),
 * asfalto quente de orla e detalhes turquesa/coral.
 */
export const ORLA_SKATE_PALETTE = {
  /** Céu topo violeta-magenta saturado. */
  skyTop: 0x6b2fa0,
  /** Céu médio rosa-magenta vibrante. */
  skyMid: 0xff3f8e,
  /** Céu baixo laranja-coral pôr do sol. */
  skyLow: 0xff9b42,
  /** Horizonte e névoa dourado-pêssego da orla. */
  fogColor: 0xffbc75,
  /** Sombra longa roxa/índigo (nunca preto puro). */
  shadowIndigo: 0x3b236b,
  /** Contorno ink violeta-índigo profundo (nunca preto puro). */
  outlineInk: 0x231447,
  /** Luz solar quente de fim de tarde. */
  sunWarm: 0xffd299,

  /** Asfalto quente de orla iluminado pelo pôr do sol. */
  concreteLight: 0xe6c7b5,
  /** Mureta/guia coral-areia da orla. */
  concreteTrim: 0xff8c69,
  /** Lateral/estrutura quente lavanda-coral. */
  concreteMid: 0x9b6d9e,
  /** Faixa pintada amarelo-creme de pista de skate. */
  laneStripe: 0xfff3d6,
  /** Deck/apoio violeta-berinjela de orla. */
  rooftopDeck: 0x4f3269,

  /** Coral-laranja vibrante de rampa/calçadão. */
  accentOrange: 0xff6e40,
  /** Perigo vermelho-coral saturado. */
  dangerRed: 0xff2957,
  /** Amarelo sol de pôr do sol. */
  coinYellow: 0xffe033,
  /** Turquesa tropical vibrante (assinatura de pista de skate na orla). */
  wallRunTurquoise: 0x00e5cc,
  /** Ciano elétrico (rail_glow pulsante). */
  electricCyan: 0x1bf2ff,
  /** Magenta pôr do sol. */
  accentMagenta: 0xff2fa6,

  /** Silhuetas da orla/palmeiras em valores suaves roxo-magenta. */
  skylineFar: 0x9e5aa3,
  skylineMid: 0x793b8a,
  skylineNear: 0x57286d,

  /** Protagonista mantém contraste alto contra o pôr do sol quente. */
  heroJacket: 0xff5a1f,
  heroJacketTrim: 0x1bf2ff,
  heroPants: 0x2c3e99,
  heroSkin: 0xf7bfa0,
  heroHair: 0x2b2868,
  heroHairHighlight: 0xff3da5,
  heroSneaker: 0xfaf8f2,
  heroSneakerSole: 0x00e5cc,
  heroHeadphoneFrame: 0x2a2359,
  heroHeadphoneGlow: 0xffe033,
  heroBackpack: 0x16d9c4,
  shadowBlob: 0x2f1954,
} as const satisfies ZonePalette;

export type ToonTextureKind =
  | ObstacleVisualCue
  | 'rooftop_lanes'
  | 'sky_bands'
  | 'sky_bands_orla'
  | 'skate_lanes'
  | 'ramp_boost'
  | 'billboard_hq'
  | 'portal_stripe'
  | 'coin_face';

// ============================================================================
// Toon ShaderMaterial com Halftone / Hatching Procedural Inline (Zero Pós-FX)
// ============================================================================

export interface ToonUniformMap {
  [uniform: string]: THREE.IUniform<unknown>;
  uColor: THREE.IUniform<THREE.Color>;
  uShadowColor: THREE.IUniform<THREE.Color>;
  uRimColor: THREE.IUniform<THREE.Color>;
  uLightDir: THREE.IUniform<THREE.Vector3>;
  uLightColor: THREE.IUniform<THREE.Color>;
  uFogColor: THREE.IUniform<THREE.Color>;
  uFogDensity: THREE.IUniform<number>;
  uEmissive: THREE.IUniform<THREE.Color>;
  uEmissiveIntensity: THREE.IUniform<number>;
  uHalftoneEnabled: THREE.IUniform<number>;
  uHalftoneScale: THREE.IUniform<number>;
  uHalftoneOpacity: THREE.IUniform<number>;
  uBands: THREE.IUniform<number>;
  uRimPower: THREE.IUniform<number>;
  uRimStrength: THREE.IUniform<number>;
  uMap: THREE.IUniform<THREE.Texture | null>;
  uHasMap: THREE.IUniform<number>;
}

export type ToonShaderMaterial = THREE.ShaderMaterial & {
  uniforms: ToonUniformMap;
};

export interface ToonMaterialOptions {
  readonly color?: number;
  readonly shadowColor?: number;
  readonly rimColor?: number;
  readonly lightDir?: THREE.Vector3;
  readonly lightColor?: number;
  readonly fogColor?: number;
  readonly fogDensity?: number;
  readonly emissive?: number;
  readonly emissiveIntensity?: number;
  readonly halftoneEnabled?: boolean;
  readonly halftoneScale?: number;
  readonly halftoneOpacity?: number;
  readonly bands?: 2 | 3;
  readonly rimPower?: number;
  readonly rimStrength?: number;
  readonly map?: THREE.Texture | null;
}

export interface ToonUniformPatch {
  readonly color?: number;
  readonly shadowColor?: number;
  readonly rimColor?: number;
  readonly lightColor?: number;
  readonly fogColor?: number;
  readonly fogDensity?: number;
  readonly halftoneEnabled?: boolean;
  readonly halftoneOpacity?: number;
  readonly emissiveIntensity?: number;
}

/**
 * Helper GLSL inline compartilhado para halftone + hachura diagonal em espaço de tela.
 * Aplicado apenas dentro da banda de sombra escura (zero pós-processamento fullscreen).
 */
export const HALFTONE_GLSL_SNIPPET = /* glsl */ `
float fsHalftoneHatch(vec2 fragCoord, float shadowMask, float scalePx) {
  vec2 cell = fract(fragCoord / max(2.0, scalePx)) - 0.5;
  float dotDist = length(cell);
  float dotRadius = mix(0.0, 0.36, shadowMask);
  float dots = 1.0 - smoothstep(dotRadius - 0.06, dotRadius + 0.06, dotDist);

  float diag = fract((fragCoord.x + fragCoord.y) / max(3.0, scalePx * 1.4));
  float hatch = step(0.76, diag) * smoothstep(0.45, 0.95, shadowMask);

  return clamp(max(dots * 0.72, hatch * 0.55), 0.0, 1.0);
}
`;

const TOON_VERTEX_SHADER = /* glsl */ `
varying vec3 vNormalWorld;
varying vec3 vWorldPos;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec4 localPos = vec4(position, 1.0);
  mat3 nMat = mat3(modelMatrix);

  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
    nMat = mat3(modelMatrix) * mat3(instanceMatrix);
  #endif

  vec4 worldPos = modelMatrix * localPos;
  vWorldPos = worldPos.xyz;
  vNormalWorld = normalize(nMat * normal);

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const TOON_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uShadowColor;
uniform vec3 uRimColor;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uEmissive;
uniform float uEmissiveIntensity;
uniform float uHalftoneEnabled;
uniform float uHalftoneScale;
uniform float uHalftoneOpacity;
uniform float uBands;
uniform float uRimPower;
uniform float uRimStrength;
uniform sampler2D uMap;
uniform float uHasMap;

varying vec3 vNormalWorld;
varying vec3 vWorldPos;
varying vec2 vUv;

${HALFTONE_GLSL_SNIPPET}

void main() {
  vec3 N = normalize(vNormalWorld);
  vec3 L = normalize(uLightDir);
  vec3 V = normalize(cameraPosition - vWorldPos);

  vec3 base = uColor;
  if (uHasMap > 0.5) {
    base *= texture2D(uMap, vUv).rgb;
  }

  float ndl = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);
  float litBand;
  float shadowMask;

  if (uBands > 2.5) {
    float stepLow = smoothstep(0.32, 0.36, ndl);
    float stepHigh = smoothstep(0.68, 0.72, ndl);
    litBand = stepLow * 0.55 + stepHigh * 0.45;
    shadowMask = 1.0 - stepLow;
  } else {
    litBand = smoothstep(0.46, 0.52, ndl);
    shadowMask = 1.0 - litBand;
  }

  vec3 shadowCol = mix(base * 0.42, base * uShadowColor * 1.45, 0.75);
  vec3 litCol = base * uLightColor;
  vec3 col = mix(shadowCol, litCol, litBand);

  // Halftone + hachura diagonal procedural inline somente na banda de sombra escura.
  if (uHalftoneEnabled > 0.5 && shadowMask > 0.05) {
    float pat = fsHalftoneHatch(gl_FragCoord.xy, shadowMask, uHalftoneScale);
    vec3 inkTint = uShadowColor * 0.72;
    col = mix(col, inkTint, pat * uHalftoneOpacity * shadowMask);
  }

  // Rim light complementar nítida estilo Hi-Fi Rush.
  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), uRimPower);
  float rimCut = smoothstep(0.42, 0.62, rim);
  col += uRimColor * rimCut * uRimStrength;

  // Emissivo rítmico desacoplado.
  col += uEmissive * uEmissiveIntensity;

  // Neblina exponencial colorida do bioma.
  float dist = length(cameraPosition - vWorldPos);
  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

  gl_FragColor = vec4(col, 1.0);
}
`;

const DEFAULT_LIGHT_DIR = new THREE.Vector3(-0.5, 0.78, 0.38).normalize();

/**
 * Cria material cel-shading (2–3 bandas) com halftone/hatching procedural inline
 * controlado por `uHalftoneEnabled` (0 ou 1) sem recompilação de shader.
 */
export function createToonMaterial(options: ToonMaterialOptions = {}): ToonShaderMaterial {
  const lightDir = options.lightDir
    ? options.lightDir.clone().normalize()
    : DEFAULT_LIGHT_DIR.clone();

  const uniforms: ToonUniformMap = {
    uColor: { value: new THREE.Color(options.color ?? URBAN_PALETTE.concreteLight) },
    uShadowColor: { value: new THREE.Color(options.shadowColor ?? URBAN_PALETTE.shadowIndigo) },
    uRimColor: { value: new THREE.Color(options.rimColor ?? URBAN_PALETTE.electricCyan) },
    uLightDir: { value: lightDir },
    uLightColor: { value: new THREE.Color(options.lightColor ?? URBAN_PALETTE.sunWarm) },
    uFogColor: { value: new THREE.Color(options.fogColor ?? URBAN_PALETTE.fogColor) },
    uFogDensity: { value: options.fogDensity ?? 0.0096 },
    uEmissive: { value: new THREE.Color(options.emissive ?? 0x000000) },
    uEmissiveIntensity: { value: options.emissiveIntensity ?? 0 },
    uHalftoneEnabled: { value: options.halftoneEnabled === false ? 0 : 1 },
    uHalftoneScale: { value: options.halftoneScale ?? 7.0 },
    uHalftoneOpacity: { value: options.halftoneOpacity ?? 0.24 },
    uBands: { value: options.bands ?? 2 },
    uRimPower: { value: options.rimPower ?? 3.2 },
    uRimStrength: { value: options.rimStrength ?? 0.28 },
    uMap: { value: options.map ?? null },
    uHasMap: { value: options.map ? 1 : 0 },
  };

  return new THREE.ShaderMaterial({
    name: 'mat_flowstate_toon',
    uniforms,
    vertexShader: TOON_VERTEX_SHADER,
    fragmentShader: TOON_FRAGMENT_SHADER,
  }) as ToonShaderMaterial;
}

/**
 * Alterna `uHalftoneEnabled` (0 ou 1) em lote nos materiais toon sem recompilar shader.
 */
export function setToonHalftoneEnabled(
  materials: readonly ToonShaderMaterial[],
  enabled: boolean,
): void {
  const val = enabled ? 1 : 0;
  for (let i = 0; i < materials.length; i += 1) {
    const mat = materials[i];
    if (mat) {
      mat.uniforms.uHalftoneEnabled.value = val;
    }
  }
}

/**
 * Atualiza uniforms de luz, sombra e neblina em lote in-place (zero alocação, zero recompilação).
 */
export function updateToonLighting(
  materials: readonly ToonShaderMaterial[],
  lightDir?: THREE.Vector3,
  lightColor?: THREE.Color,
  shadowColor?: THREE.Color,
  fogColor?: THREE.Color,
  fogDensity?: number,
): void {
  for (let i = 0; i < materials.length; i += 1) {
    const mat = materials[i];
    if (!mat) {
      continue;
    }
    const u = mat.uniforms;
    if (lightDir) {
      u.uLightDir.value.copy(lightDir).normalize();
    }
    if (lightColor) {
      u.uLightColor.value.copy(lightColor);
    }
    if (shadowColor) {
      u.uShadowColor.value.copy(shadowColor);
    }
    if (fogColor) {
      u.uFogColor.value.copy(fogColor);
    }
    if (fogDensity !== undefined) {
      u.uFogDensity.value = fogDensity;
    }
  }
}

/**
 * Atualiza um único material toon in-place sem recompilar shader nem alocar `THREE.Color`.
 */
export function updateToonMaterialUniforms(
  mat: ToonShaderMaterial,
  patch: ToonUniformPatch,
): void {
  const u = mat.uniforms;
  if (patch.color !== undefined) {
    u.uColor.value.setHex(patch.color);
  }
  if (patch.shadowColor !== undefined) {
    u.uShadowColor.value.setHex(patch.shadowColor);
  }
  if (patch.rimColor !== undefined) {
    u.uRimColor.value.setHex(patch.rimColor);
  }
  if (patch.lightColor !== undefined) {
    u.uLightColor.value.setHex(patch.lightColor);
  }
  if (patch.fogColor !== undefined) {
    u.uFogColor.value.setHex(patch.fogColor);
  }
  if (patch.fogDensity !== undefined) {
    u.uFogDensity.value = patch.fogDensity;
  }
  if (patch.halftoneEnabled !== undefined) {
    u.uHalftoneEnabled.value = patch.halftoneEnabled ? 1 : 0;
  }
  if (patch.halftoneOpacity !== undefined) {
    u.uHalftoneOpacity.value = patch.halftoneOpacity;
  }
  if (patch.emissiveIntensity !== undefined) {
    u.uEmissiveIntensity.value = patch.emissiveIntensity;
  }
}

/** Uniforms compartilhados para halftone inline em `MeshStandardMaterial` (zero recompilação). */
export interface SharedHalftoneUniforms {
  uHalftoneEnabled: THREE.IUniform<number>;
  uHalftoneScale: THREE.IUniform<number>;
  uHalftoneOpacity: THREE.IUniform<number>;
  uHalftoneShadowColor: THREE.IUniform<THREE.Color>;
}

/** Cria bloco de uniforms compartilhável entre vários `MeshStandardMaterial`s. */
export function createSharedHalftoneUniforms(enabled = true): SharedHalftoneUniforms {
  return {
    uHalftoneEnabled: { value: enabled ? 1 : 0 },
    uHalftoneScale: { value: 7.0 },
    uHalftoneOpacity: { value: 0.22 },
    uHalftoneShadowColor: { value: new THREE.Color(URBAN_PALETTE.shadowIndigo) },
  };
}

/**
 * Injeta halftone/hatching procedural inline (sem pós fullscreen) em um
 * `MeshStandardMaterial` usando uniforms compartilhados — trocar
 * `shared.uHalftoneEnabled.value` ou `uHalftoneShadowColor` NÃO recompila shader.
 */
export function attachInlineHalftone(
  mat: THREE.MeshStandardMaterial,
  shared: SharedHalftoneUniforms,
): THREE.MeshStandardMaterial {
  mat.customProgramCacheKey = () => 'flowstate-inline-halftone-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHalftoneEnabled = shared.uHalftoneEnabled;
    shader.uniforms.uHalftoneScale = shared.uHalftoneScale;
    shader.uniforms.uHalftoneOpacity = shared.uHalftoneOpacity;
    shader.uniforms.uHalftoneShadowColor = shared.uHalftoneShadowColor;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
#include <common>
uniform float uHalftoneEnabled;
uniform float uHalftoneScale;
uniform float uHalftoneOpacity;
uniform vec3 uHalftoneShadowColor;
${HALFTONE_GLSL_SNIPPET}
`,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      /* glsl */ `
if (uHalftoneEnabled > 0.5) {
  float _fsHtLum = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
  float _fsHtMask = 1.0 - smoothstep(0.08, 0.34, _fsHtLum);
  if (_fsHtMask > 0.02) {
    float _fsHtPat = fsHalftoneHatch(gl_FragCoord.xy, _fsHtMask, uHalftoneScale);
    outgoingLight = mix(outgoingLight, uHalftoneShadowColor * 0.55, _fsHtPat * uHalftoneOpacity * _fsHtMask);
  }
}
#include <opaque_fragment>
`,
    );
  };
  return mat;
}

// ============================================================================
// Texturas Procedurais Canvas 2D (≤256px)
// ============================================================================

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
    case 'skate_lanes':
      drawSkateLanes(ctx, size);
      break;
    case 'ramp_boost':
      drawRampBoost(ctx, size);
      break;
    case 'billboard_hq':
      drawBillboardHq(ctx, size);
      break;
    case 'sky_bands':
      drawSkyBands(ctx, size);
      break;
    case 'sky_bands_orla':
      drawSkyBandsOrla(ctx, size);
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
  const clamp =
    kind === 'sky_bands' || kind === 'sky_bands_orla' || kind === 'billboard_hq';
  texture.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  texture.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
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

function drawSkateLanes(ctx: CanvasRenderingContext2D, s: number): void {
  // Asfalto quente de orla pôr do sol com contraste de 3 faixas e bordas turquesa/coral.
  ctx.fillStyle = '#6E4C7E';
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = '#614170';
  ctx.fillRect(0, 0, s, s * 0.5);

  // Traces de tinta amarelo sol nas divisões das 3 faixas.
  ctx.fillStyle = '#FFE033';
  const lane1 = s / 3;
  const lane2 = (s * 2) / 3;
  const dashH = s * 0.34;
  ctx.fillRect(lane1 - s * 0.02, s * 0.08, s * 0.04, dashH);
  ctx.fillRect(lane1 - s * 0.02, s * 0.58, s * 0.04, dashH);
  ctx.fillRect(lane2 - s * 0.02, s * 0.08, s * 0.04, dashH);
  ctx.fillRect(lane2 - s * 0.02, s * 0.58, s * 0.04, dashH);

  // Bordas externas turquesa + coral alternadas (assinatura pista de skate na orla).
  ctx.fillStyle = '#00E5CC';
  ctx.fillRect(0, 0, s * 0.045, s * 0.5);
  ctx.fillRect(s * 0.955, s * 0.5, s * 0.045, s * 0.5);
  ctx.fillStyle = '#FF6E40';
  ctx.fillRect(0, s * 0.5, s * 0.045, s * 0.5);
  ctx.fillRect(s * 0.955, 0, s * 0.045, s * 0.5);

  // Friso índigo (nunca preto puro).
  ctx.fillStyle = '#2B194D';
  ctx.fillRect(s * 0.045, 0, s * 0.012, s);
  ctx.fillRect(s * 0.943, 0, s * 0.012, s);

  // Juntas transversais.
  ctx.fillStyle = '#4B3059';
  ctx.fillRect(0, s * 0.49, s, s * 0.02);
  ctx.fillRect(0, s * 0.98, s, s * 0.02);
}

function drawRampBoost(ctx: CanvasRenderingContext2D, s: number): void {
  // Base turquesa vibrante + setas amarelas de impulso + listras laterais índigo.
  ctx.fillStyle = '#00C9B7';
  ctx.fillRect(0, 0, s, s);

  // Listras de energia na borda lateral.
  ctx.fillStyle = '#2B194D';
  ctx.fillRect(0, 0, s * 0.08, s);
  ctx.fillRect(s * 0.92, 0, s * 0.08, s);

  ctx.fillStyle = '#FFE033';
  const step = s / 4;
  for (let y = 0; y < s; y += step) {
    ctx.fillRect(0, y, s * 0.06, step * 0.45);
    ctx.fillRect(s * 0.94, y, s * 0.06, step * 0.45);
  }

  // Três chevrons amarelos gordos apontando para cima (+impulso).
  const drawArrow = (cy: number): void => {
    ctx.strokeStyle = '#2B194D';
    ctx.lineWidth = s * 0.16;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(s * 0.22, cy + s * 0.12);
    ctx.lineTo(s * 0.5, cy - s * 0.12);
    ctx.lineTo(s * 0.78, cy + s * 0.12);
    ctx.stroke();

    ctx.strokeStyle = '#FFE033';
    ctx.lineWidth = s * 0.085;
    ctx.beginPath();
    ctx.moveTo(s * 0.22, cy + s * 0.12);
    ctx.lineTo(s * 0.5, cy - s * 0.12);
    ctx.lineTo(s * 0.78, cy + s * 0.12);
    ctx.stroke();
  };

  drawArrow(s * 0.24);
  drawArrow(s * 0.52);
  drawArrow(s * 0.8);
}

function drawBillboardHq(ctx: CanvasRenderingContext2D, s: number): void {
  // Outdoor estilo HQ colorido para romper na transição "CRASH!".
  ctx.fillStyle = '#FF3DA5';
  ctx.fillRect(0, 0, s, s);

  // Diagonal laranja/amarelo vibrante.
  ctx.fillStyle = '#FFE033';
  ctx.beginPath();
  ctx.moveTo(0, s * 0.18);
  ctx.lineTo(s, 0);
  ctx.lineTo(s, s * 0.64);
  ctx.lineTo(0, s * 0.82);
  ctx.closePath();
  ctx.fill();

  // Faixa diagonal turquesa.
  ctx.fillStyle = '#00E5CC';
  ctx.beginPath();
  ctx.moveTo(0, s * 0.68);
  ctx.lineTo(s, s * 0.48);
  ctx.lineTo(s, s * 0.74);
  ctx.lineTo(0, s * 0.94);
  ctx.closePath();
  ctx.fill();

  // Bolinhas halftone gráficas no canto superior esquerdo.
  ctx.fillStyle = '#3B236B';
  for (let y = s * 0.12; y < s * 0.42; y += s * 0.09) {
    for (let x = s * 0.1; x < s * 0.45; x += s * 0.09) {
      ctx.beginPath();
      ctx.arc(x, y, s * 0.022, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Símbolo de raio/impacto no centro.
  ctx.fillStyle = '#2B194D';
  ctx.beginPath();
  ctx.moveTo(s * 0.56, s * 0.14);
  ctx.lineTo(s * 0.36, s * 0.52);
  ctx.lineTo(s * 0.52, s * 0.52);
  ctx.lineTo(s * 0.42, s * 0.86);
  ctx.lineTo(s * 0.68, s * 0.44);
  ctx.lineTo(s * 0.52, s * 0.44);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FFF5D6';
  ctx.beginPath();
  ctx.moveTo(s * 0.54, s * 0.18);
  ctx.lineTo(s * 0.4, s * 0.49);
  ctx.lineTo(s * 0.53, s * 0.49);
  ctx.lineTo(s * 0.46, s * 0.8);
  ctx.lineTo(s * 0.64, s * 0.47);
  ctx.lineTo(s * 0.51, s * 0.47);
  ctx.closePath();
  ctx.fill();

  // Moldura HQ índigo (nunca preto puro).
  ctx.strokeStyle = '#2B194D';
  ctx.lineWidth = s * 0.07;
  ctx.strokeRect(s * 0.035, s * 0.035, s * 0.93, s * 0.93);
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

function drawSkyBandsOrla(ctx: CanvasRenderingContext2D, s: number): void {
  // Bandas chapadas pôr do sol rosa/magenta/laranja da Orla Skate.
  ctx.fillStyle = '#5F259F';
  ctx.fillRect(0, 0, s, s * 0.22);
  ctx.fillStyle = '#B8328E';
  ctx.fillRect(0, s * 0.22, s, s * 0.22);
  ctx.fillStyle = '#FF3F8E';
  ctx.fillRect(0, s * 0.44, s, s * 0.2);
  ctx.fillStyle = '#FF8243';
  ctx.fillRect(0, s * 0.64, s, s * 0.18);
  ctx.fillStyle = '#FFD452';
  ctx.fillRect(0, s * 0.82, s, s * 0.18);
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
