import * as THREE from 'three';

import { URBAN_PALETTE } from './toon-material';

export interface OutlineMaterialOptions {
  /** Espessura base do contorno em metros (padrão `0.032`). */
  readonly thickness?: number;
  /** Cor escura do traço (padrão índigo `#171130`, nunca preto puro). */
  readonly color?: THREE.ColorRepresentation;
  /** Liga/desliga contorno sem destruir o material. */
  readonly enabled?: boolean;
  /** Distância máxima em metros após a qual o hull colapsa para economizar fill-rate. */
  readonly maxDistanceMeters?: number;
  /** Cor da névoa para fundir o contorno no horizonte. */
  readonly fogColor?: THREE.ColorRepresentation;
  /** Distância inicial da névoa (m). */
  readonly fogNear?: number;
  /** Distância final da névoa (m). */
  readonly fogFar?: number;
}

export interface OutlineUniformMap {
  [uniform: string]: THREE.IUniform<unknown>;
  uThickness: THREE.IUniform<number>;
  uOutlineColor: THREE.IUniform<THREE.Color>;
  uEnabled: THREE.IUniform<number>;
  uMaxDistance: THREE.IUniform<number>;
  uFogColor: THREE.IUniform<THREE.Color>;
  uFogNear: THREE.IUniform<number>;
  uFogFar: THREE.IUniform<number>;
}

export type OutlineShaderMaterial = THREE.ShaderMaterial & {
  uniforms: OutlineUniformMap;
};

const OUTLINE_VERTEX_SHADER = /* glsl */ `
attribute vec3 aSmoothNormal;

uniform float uThickness;
uniform float uEnabled;
uniform float uMaxDistance;

varying float vCamDist;

void main() {
  vec4 localPosition = vec4(position, 1.0);
  vec3 smoothN = length(aSmoothNormal) > 0.001 ? aSmoothNormal : normal;

  #ifdef USE_INSTANCING
    vec4 centerWorld = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  #else
    vec4 centerWorld = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  #endif

  float centerDist = length(cameraPosition - centerWorld.xyz);
  float distFade = 1.0;
  if (uMaxDistance > 0.0) {
    distFade = 1.0 - smoothstep(uMaxDistance * 0.78, uMaxDistance, centerDist);
  }

  // Compensa perspectiva suavemente para espessura legível em close-up e corrida.
  float scaleFactor = clamp(centerDist * 0.095, 0.65, 1.75);
  float extrude = uThickness * scaleFactor * distFade * uEnabled;

  localPosition.xyz += normalize(smoothN) * extrude;

  #ifdef USE_INSTANCING
    localPosition = instanceMatrix * localPosition;
  #endif

  vec4 worldPosition = modelMatrix * localPosition;
  vCamDist = length(cameraPosition - worldPosition.xyz);

  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const OUTLINE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uOutlineColor;
uniform float uEnabled;
uniform float uMaxDistance;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;

varying float vCamDist;

void main() {
  if (uEnabled < 0.5 || (uMaxDistance > 0.0 && vCamDist > uMaxDistance)) {
    discard;
  }
  float fogFactor = smoothstep(uFogNear, uFogFar, vCamDist);
  vec3 color = mix(uOutlineColor, uFogColor, fogFactor);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Calcula e grava o atributo `aSmoothNormal` com normais suavizadas por posição
 * compartilhada, evitando que caixas/cilindros rasguem nas quinas no inverted hull.
 * Deve ser chamado apenas em tempo de criação/load (nunca no loop de frame).
 */
export function computeSmoothedNormals<T extends THREE.BufferGeometry>(geometry: T): T {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr) {
    return geometry;
  }

  if (!geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }
  const normAttr = geometry.getAttribute('normal');
  if (!normAttr) {
    return geometry;
  }

  const count = posAttr.count;
  const buckets = new Map<string, [number, number, number]>();

  // Passo 1: acumular normais de vértices coincidentes (quantização 1e-3).
  for (let i = 0; i < count; i += 1) {
    const px = Math.round(posAttr.getX(i) * 1000);
    const py = Math.round(posAttr.getY(i) * 1000);
    const pz = Math.round(posAttr.getZ(i) * 1000);
    const key = `${px},${py},${pz}`;

    const nx = normAttr.getX(i);
    const ny = normAttr.getY(i);
    const nz = normAttr.getZ(i);

    const acc = buckets.get(key);
    if (acc) {
      acc[0] += nx;
      acc[1] += ny;
      acc[2] += nz;
    } else {
      buckets.set(key, [nx, ny, nz]);
    }
  }

  // Passo 2: normalizar e gravar em `aSmoothNormal`.
  const smoothArray = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const px = Math.round(posAttr.getX(i) * 1000);
    const py = Math.round(posAttr.getY(i) * 1000);
    const pz = Math.round(posAttr.getZ(i) * 1000);
    const acc = buckets.get(`${px},${py},${pz}`);
    let sx = acc ? acc[0] : normAttr.getX(i);
    let sy = acc ? acc[1] : normAttr.getY(i);
    let sz = acc ? acc[2] : normAttr.getZ(i);

    const len = Math.hypot(sx, sy, sz);
    if (len > 1e-5) {
      sx /= len;
      sy /= len;
      sz /= len;
    } else {
      sx = 0;
      sy = 1;
      sz = 0;
    }

    const offset = i * 3;
    smoothArray[offset] = sx;
    smoothArray[offset + 1] = sy;
    smoothArray[offset + 2] = sz;
  }

  geometry.setAttribute('aSmoothNormal', new THREE.BufferAttribute(smoothArray, 3));
  return geometry;
}

/** Cria o `ShaderMaterial` de contorno inverted hull (`THREE.BackSide`). */
export function createOutlineMaterial(
  options: OutlineMaterialOptions = {},
): OutlineShaderMaterial {
  const uniforms: OutlineUniformMap = {
    uThickness: { value: options.thickness ?? 0.032 },
    uOutlineColor: { value: new THREE.Color(options.color ?? URBAN_PALETTE.outlineInk) },
    uEnabled: { value: options.enabled === false ? 0 : 1 },
    uMaxDistance: { value: options.maxDistanceMeters ?? 70 },
    uFogColor: { value: new THREE.Color(options.fogColor ?? URBAN_PALETTE.fogColor) },
    uFogNear: { value: options.fogNear ?? 38 },
    uFogFar: { value: options.fogFar ?? 135 },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: OUTLINE_VERTEX_SHADER,
    fragmentShader: OUTLINE_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: true,
    toneMapped: false,
  }) as OutlineShaderMaterial;
}

/** Atualiza visibilidade e distância máxima do contorno sem alocar (usado pelos presets). */
export function updateOutlineMaterials(
  materials: readonly OutlineShaderMaterial[],
  enabled: boolean,
  maxDistanceMeters: number,
): void {
  const flag = enabled ? 1 : 0;
  for (let i = 0; i < materials.length; i += 1) {
    const mat = materials[i];
    if (mat) {
      mat.uniforms.uEnabled.value = flag;
      mat.uniforms.uMaxDistance.value = maxDistanceMeters;
    }
  }
}

/**
 * Helper para anexar uma malha filha de contorno inverted hull compartilhando
 * o mesmo `BufferGeometry` (zero duplicação de VBO).
 */
export function attachOutlineChild(
  parentMesh: THREE.Mesh,
  outlineMaterial: OutlineShaderMaterial,
): THREE.Mesh {
  const outlineMesh = new THREE.Mesh(parentMesh.geometry, outlineMaterial);
  outlineMesh.castShadow = false;
  outlineMesh.receiveShadow = false;
  outlineMesh.frustumCulled = parentMesh.frustumCulled;
  outlineMesh.renderOrder = -1;
  parentMesh.add(outlineMesh);
  return outlineMesh;
}
