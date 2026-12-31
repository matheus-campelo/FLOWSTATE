import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Finish, albedo, finishGeometry, type SurfaceMaps } from '../render/surface-maps';
import { chalk, ink, sun, teal } from '../render/arara-mesh';

export type SurfSnowBoardMode = 'none' | 'surf' | 'snowboard';

export type SurfSnowTrickKind =
  | 'none'
  | 'cutback'
  | 'wave_aerial'
  | 'tube_ride'
  | 'grab'
  | 'backflip'
  | 'spin_360'
  | 'edge_carve'
  | 'tuck';

// Paleta Surfboard (FLOWSTATE turquesa + coral + espuma)
const SURF_DECK_TURQUOISE = 0x00d9cf;
const SURF_RAIL_CORAL = 0xff5a46;
const SURF_PAD_INDIGO = 0x1a2346;
const SURF_FIN_CORAL = 0xff4c3b;

// Paleta Snowboard (alpino laranja neon + índigo + ciano)
const SNOW_ORANGE_NEON = 0xff5418;
const SNOW_INDIGO = 0x202152;
const SNOW_EDGE_STEEL = 0x9fc4e8;
const SNOW_BINDING_CYAN = 0x00e5df;

function buildColoredPart(
  geo: T.BufferGeometry,
  hexColor: number,
  finish: Finish,
  rx = 0,
  ry = 0,
  rz = 0,
  tx = 0,
  ty = 0,
  tz = 0,
): T.BufferGeometry {
  if (rx !== 0) geo.rotateX(rx);
  if (ry !== 0) geo.rotateY(ry);
  if (rz !== 0) geo.rotateZ(rz);
  if (tx !== 0 || ty !== 0 || tz !== 0) geo.translate(tx, ty, tz);

  if (geo.index) {
    const nonIndexed = geo.toNonIndexed();
    geo.dispose();
    geo = nonIndexed;
  }
  geo.computeVertexNormals();
  finishGeometry(geo, finish);

  const tint = albedo(new T.Color(hexColor));
  const count = geo.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < colors.length; i += 3) {
    tint.toArray(colors, i);
  }
  geo.setAttribute('color', new T.BufferAttribute(colors, 3));
  return geo;
}

function buildSurfboardGeometry(): T.BufferGeometry {
  const parts: T.BufferGeometry[] = [];
  const deckY = 0.048;

  // Casco principal esculpido (turquesa elétrico) + bordas coral.
  parts.push(
    buildColoredPart(
      new T.BoxGeometry(0.42, 0.036, 0.92, 2, 1, 3),
      SURF_DECK_TURQUOISE,
      Finish.Enamel,
      0,
      0,
      0,
      0,
      deckY,
      0,
    ),
  );
  // Bico arredondado com rocker sutil (-Z).
  parts.push(
    buildColoredPart(
      new T.CylinderGeometry(0.18, 0.21, 0.034, 12),
      SURF_DECK_TURQUOISE,
      Finish.Enamel,
      -0.08,
      0,
      0,
      0,
      deckY + 0.016,
      -0.46,
    ),
  );
  parts.push(
    buildColoredPart(
      new T.CylinderGeometry(0.04, 0.16, 0.032, 10),
      SURF_RAIL_CORAL,
      Finish.Enamel,
      -0.14,
      0,
      0,
      0,
      deckY + 0.038,
      -0.61,
    ),
  );

  // Rabeta swallow (+Z).
  parts.push(
    buildColoredPart(
      new T.CylinderGeometry(0.19, 0.16, 0.032, 10),
      SURF_DECK_TURQUOISE,
      Finish.Enamel,
      0.04,
      0,
      0,
      0,
      deckY + 0.006,
      0.46,
    ),
  );
  for (const sx of [-1, 1]) {
    parts.push(
      buildColoredPart(
        new T.BoxGeometry(0.09, 0.028, 0.17),
        SURF_RAIL_CORAL,
        Finish.Enamel,
        0.05,
        sx * 0.18,
        0,
        sx * 0.11,
        deckY + 0.012,
        0.54,
      ),
    );
    // Trilhos laterais em coral vivo.
    parts.push(
      buildColoredPart(
        new T.BoxGeometry(0.042, 0.028, 0.88, 1, 1, 2),
        SURF_RAIL_CORAL,
        Finish.Enamel,
        0,
        0,
        0,
        sx * 0.215,
        deckY,
        0,
      ),
    );
  }

  // Faixas gráficas FLOWSTATE no deck e na base.
  parts.push(
    buildColoredPart(
      new T.BoxGeometry(0.12, 0.008, 0.72, 1, 1, 2),
      chalk,
      Finish.Enamel,
      0,
      0,
      0,
      0,
      deckY + 0.02,
      -0.04,
    ),
  );
  parts.push(
    buildColoredPart(
      new T.BoxGeometry(0.16, 0.007, 0.7),
      SURF_RAIL_CORAL,
      Finish.Enamel,
      0,
      0,
      0,
      0,
      deckY - 0.02,
      -0.04,
    ),
  );
  parts.push(
    buildColoredPart(
      new T.BoxGeometry(0.08, 0.008, 0.56),
      sun,
      Finish.Lamp,
      0,
      0,
      0,
      0,
      deckY - 0.022,
      -0.04,
    ),
  );
  parts.push(
    buildColoredPart(
      new T.CylinderGeometry(0.065, 0.065, 0.008, 10),
      sun,
      Finish.Lamp,
      0,
      0,
      0,
      0,
      deckY + 0.022,
      -0.28,
    ),
  );
  parts.push(
    buildColoredPart(
      new T.BoxGeometry(0.09, 0.01, 0.09),
      SURF_PAD_INDIGO,
      Finish.Enamel,
      0,
      Math.PI * 0.25,
      0,
      0,
      deckY + 0.023,
      -0.28,
    ),
  );

  // Deck pad traseiro em 3 peças.
  parts.push(
    buildColoredPart(
      new T.BoxGeometry(0.22, 0.012, 0.26, 2, 1, 1),
      SURF_PAD_INDIGO,
      Finish.Plaster,
      0,
      0,
      0,
      0,
      deckY + 0.022,
      0.3,
    ),
  );
  for (const sx of [-1, 1]) {
    parts.push(
      buildColoredPart(
        new T.BoxGeometry(0.072, 0.01, 0.24),
        SURF_PAD_INDIGO,
        Finish.Plaster,
        0,
        0,
        0,
        sx * 0.148,
        deckY + 0.02,
        0.31,
      ),
    );
  }
  parts.push(
    buildColoredPart(
      new T.BoxGeometry(0.25, 0.022, 0.06),
      SURF_RAIL_CORAL,
      Finish.Enamel,
      -0.35,
      0,
      0,
      0,
      deckY + 0.032,
      0.44,
    ),
  );

  // Twin-fin estilizado (2 quilhas assimétricas coral/turquesa + estabilizadora central).
  for (const sx of [-1, 1]) {
    const fx = sx * 0.125;
    parts.push(
      buildColoredPart(
        new T.BoxGeometry(0.024, 0.014, 0.13),
        SURF_PAD_INDIGO,
        Finish.Metal,
        0,
        0,
        0,
        fx,
        deckY - 0.022,
        0.38,
      ),
    );
    parts.push(
      buildColoredPart(
        new T.BoxGeometry(0.014, 0.115, 0.088),
        SURF_FIN_CORAL,
        Finish.Enamel,
        0.24,
        0,
        sx * 0.12,
        fx,
        deckY - 0.08,
        0.4,
      ),
    );
    parts.push(
      buildColoredPart(
        new T.CylinderGeometry(0.01, 0.016, 0.125, 6),
        teal,
        Finish.Lamp,
        0.34,
        0,
        sx * 0.12,
        fx,
        deckY - 0.082,
        0.37,
      ),
    );
  }
  parts.push(
    buildColoredPart(
      new T.BoxGeometry(0.012, 0.048, 0.068),
      chalk,
      Finish.Enamel,
      0.22,
      0,
      0,
      0,
      deckY - 0.045,
      0.47,
    ),
  );

  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) {
    parts[i]!.dispose();
  }
  merged.computeBoundingSphere();
  return merged;
}

function buildSnowboardGeometry(): T.BufferGeometry {
  const parts: T.BufferGeometry[] = [];
  const deckY = 0.036;

  // Prancha principal alpina (índigo escuro + grafismo laranja neon).
  parts.push(
    buildColoredPart(
      new T.BoxGeometry(0.285, 0.022, 0.88, 2, 1, 3),
      SNOW_INDIGO,
      Finish.Enamel,
      0,
      0,
      0,
      0,
      deckY,
      0,
    ),
  );

  // Twin-tip: nose (-Z) e tail (+Z) elevados simetricamente.
  for (const dir of [-1, 1]) {
    const kick = dir * -0.26;
    parts.push(
      buildColoredPart(
        new T.BoxGeometry(0.275, 0.02, 0.17),
        SNOW_INDIGO,
        Finish.Enamel,
        kick,
        0,
        0,
        0,
        deckY + 0.022,
        dir * 0.49,
      ),
    );
    parts.push(
      buildColoredPart(
        new T.CylinderGeometry(0.136, 0.136, 0.02, 12),
        SNOW_ORANGE_NEON,
        Finish.Enamel,
        kick,
        0,
        0,
        0,
        deckY + 0.046,
        dir * 0.56,
      ),
    );
  }

  // Bordas de aço + listras superiores neon-laranja e base de alta visibilidade.
  for (const sx of [-1, 1]) {
    parts.push(
      buildColoredPart(
        new T.BoxGeometry(0.014, 0.016, 0.88),
        SNOW_EDGE_STEEL,
        Finish.Metal,
        0,
        0,
        0,
        sx * 0.146,
        deckY - 0.002,
        0,
      ),
    );
    parts.push(
      buildColoredPart(
        new T.BoxGeometry(0.056, 0.007, 0.64),
        SNOW_ORANGE_NEON,
        Finish.Lamp,
        0,
        0,
        0,
        sx * 0.088,
        deckY + 0.013,
        0,
      ),
    );
  }

  parts.push(
    buildColoredPart(
      new T.BoxGeometry(0.11, 0.007, 0.72, 1, 1, 2),
      chalk,
      Finish.Enamel,
      0,
      0,
      0,
      0,
      deckY + 0.013,
      0,
    ),
  );
  // Base laranja neon + divisa índigo (brilha durante Backflip e Grab).
  parts.push(
    buildColoredPart(
      new T.BoxGeometry(0.24, 0.006, 0.76, 1, 1, 2),
      SNOW_ORANGE_NEON,
      Finish.Enamel,
      0,
      0,
      0,
      0,
      deckY - 0.013,
      0,
    ),
  );
  parts.push(
    buildColoredPart(
      new T.BoxGeometry(0.15, 0.007, 0.24),
      SNOW_BINDING_CYAN,
      Finish.Lamp,
      0,
      Math.PI * 0.25,
      0,
      0,
      deckY - 0.014,
      0,
    ),
  );

  // Duas fixações (bindings) em duck stance (±15°).
  for (const dir of [-1, 1]) {
    const bz = dir * 0.24;
    const yaw = dir * -0.26;
    parts.push(
      buildColoredPart(
        new T.CylinderGeometry(0.088, 0.092, 0.018, 10),
        ink,
        Finish.Metal,
        0,
        yaw,
        0,
        0,
        deckY + 0.02,
        bz,
      ),
    );
    parts.push(
      buildColoredPart(
        new T.BoxGeometry(0.15, 0.036, 0.042),
        SNOW_BINDING_CYAN,
        Finish.Enamel,
        0,
        yaw,
        0,
        0,
        deckY + 0.042,
        bz + dir * 0.052,
      ),
    );
    // Highback inclinado com apoio acolchoado.
    parts.push(
      buildColoredPart(
        new T.BoxGeometry(0.142, 0.145, 0.024, 2, 1, 1),
        SNOW_INDIGO,
        Finish.Enamel,
        dir * -0.18,
        yaw,
        0,
        0,
        deckY + 0.105,
        bz + dir * 0.068,
      ),
    );
    parts.push(
      buildColoredPart(
        new T.BoxGeometry(0.128, 0.03, 0.026),
        SNOW_ORANGE_NEON,
        Finish.Lamp,
        dir * -0.18,
        yaw,
        0,
        0,
        deckY + 0.165,
        bz + dir * 0.078,
      ),
    );
    // Tiras de tornozelo e ponta + catracas laterais.
    parts.push(
      buildColoredPart(
        new T.BoxGeometry(0.145, 0.028, 0.036),
        SNOW_ORANGE_NEON,
        Finish.Enamel,
        0,
        yaw,
        0,
        0,
        deckY + 0.086,
        bz - dir * 0.015,
      ),
    );
    parts.push(
      buildColoredPart(
        new T.BoxGeometry(0.135, 0.022, 0.032),
        SNOW_BINDING_CYAN,
        Finish.Enamel,
        0,
        yaw,
        0,
        0,
        deckY + 0.058,
        bz - dir * 0.062,
      ),
    );
    for (const bx of [-1, 1]) {
      parts.push(
        buildColoredPart(
          new T.BoxGeometry(0.026, 0.024, 0.028),
          chalk,
          Finish.Metal,
          0,
          yaw,
          0,
          bx * 0.082,
          deckY + 0.078,
          bz,
        ),
      );
    }
  }

  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) {
    parts[i]!.dispose();
  }
  merged.computeBoundingSphere();
  return merged;
}

function stripForOutline(source: T.BufferGeometry): T.BufferGeometry {
  const outline = source.clone();
  outline.deleteAttribute('color');
  outline.deleteAttribute('uv');
  outline.deleteAttribute('uv1');
  return outline;
}

function countGeoTris(geo: T.BufferGeometry): number {
  return geo.index ? Math.round(geo.index.count / 3) : Math.round(geo.getAttribute('position').count / 3);
}

function resolveTrickKind(trickName: string | null, inTubeOrTuck: boolean): SurfSnowTrickKind {
  if (trickName) {
    const lower = trickName.toLowerCase();
    if (lower.includes('cutback')) return 'cutback';
    if (lower.includes('aerial') || lower.includes('wave')) return 'wave_aerial';
    if (lower.includes('tube') || lower.includes('pump')) return 'tube_ride';
    if (lower.includes('backflip') || lower.includes('flip')) return 'backflip';
    if (lower.includes('360')) return 'spin_360';
    if (lower.includes('grab') || lower.includes('indy') || lower.includes('melon')) return 'grab';
    if (lower.includes('carve') || lower.includes('edge')) return 'edge_carve';
    if (lower.includes('tuck')) return 'tuck';
  }
  return inTubeOrTuck ? 'tuck' : 'none';
}

/**
 * Rig combinado de Prancha de Surf e Snowboard estilo Hi-Fi Rush:
 * - Cada prancha tem entre 800 e 1.400 triângulos (incluindo contorno) e <= 2 draw calls.
 * - `updatePose()` é 100% zero-GC e anima todas as manobras de Surf & Snowboard.
 */
export class SurfSnowRig {
  readonly root = new T.Group();
  readonly boardPivot = new T.Group();
  readonly sprayAnchor = new T.Object3D();

  private readonly surfGroup = new T.Group();
  private readonly snowGroup = new T.Group();

  private readonly material: T.MeshStandardMaterial;
  private readonly outlineMaterial: T.ShaderMaterial;

  private readonly surfGeometry: T.BufferGeometry;
  private readonly surfOutlineGeometry: T.BufferGeometry;
  private readonly surfMesh: T.Mesh;
  private readonly surfOutlineMesh: T.Mesh;

  private readonly snowGeometry: T.BufferGeometry;
  private readonly snowOutlineGeometry: T.BufferGeometry;
  private readonly snowMesh: T.Mesh;
  private readonly snowOutlineMesh: T.Mesh;

  private readonly surfTriangleCount: number;
  private readonly snowTriangleCount: number;

  private mode: SurfSnowBoardMode = 'none';
  private outlineEnabled = true;
  private beatPulse = 0.35;

  private currentRx = 0;
  private currentRy = 0;
  private currentRz = 0;
  private currentY = 0.04;

  constructor(maps: SurfaceMaps) {
    this.material = maps.apply(
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.FrontSide,
      }),
      0.16,
      true,
    );

    this.outlineMaterial = new T.ShaderMaterial({
      side: T.BackSide,
      vertexShader: `
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          p.xyz += normalize(normalMatrix * normal) * 0.0085;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        void main() {
          gl_FragColor = vec4(0.017, 0.014, 0.049, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });

    // Surfboard
    this.surfGeometry = buildSurfboardGeometry();
    this.surfOutlineGeometry = stripForOutline(this.surfGeometry);
    this.surfMesh = new T.Mesh(this.surfGeometry, this.material);
    this.surfMesh.castShadow = true;
    this.surfMesh.receiveShadow = true;
    this.surfOutlineMesh = new T.Mesh(this.surfOutlineGeometry, this.outlineMaterial);
    this.surfOutlineMesh.castShadow = false;
    this.surfOutlineMesh.receiveShadow = false;
    this.surfGroup.add(this.surfMesh, this.surfOutlineMesh);
    this.surfTriangleCount = countGeoTris(this.surfGeometry) + countGeoTris(this.surfOutlineGeometry);

    // Snowboard
    this.snowGeometry = buildSnowboardGeometry();
    this.snowOutlineGeometry = stripForOutline(this.snowGeometry);
    this.snowMesh = new T.Mesh(this.snowGeometry, this.material);
    this.snowMesh.castShadow = true;
    this.snowMesh.receiveShadow = true;
    this.snowOutlineMesh = new T.Mesh(this.snowOutlineGeometry, this.outlineMaterial);
    this.snowOutlineMesh.castShadow = false;
    this.snowOutlineMesh.receiveShadow = false;
    this.snowGroup.add(this.snowMesh, this.snowOutlineMesh);
    this.snowTriangleCount = countGeoTris(this.snowGeometry) + countGeoTris(this.snowOutlineGeometry);

    this.sprayAnchor.position.set(0, 0.02, 0.42);
    this.boardPivot.position.set(0, this.currentY, 0);
    this.boardPivot.add(this.surfGroup, this.snowGroup, this.sprayAnchor);
    this.root.add(this.boardPivot);

    this.setMode('none');
  }

  attachTo(parent: T.Object3D): void {
    parent.add(this.root);
  }

  detach(): void {
    this.root.parent?.remove(this.root);
  }

  setMode(mode: SurfSnowBoardMode): void {
    this.mode = mode;
    this.surfGroup.visible = mode === 'surf';
    this.snowGroup.visible = mode === 'snowboard';
    this.root.visible = mode !== 'none';
  }

  getMode(): SurfSnowBoardMode {
    return this.mode;
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible && this.mode !== 'none';
  }

  setOutlineEnabled(enabled: boolean): void {
    this.outlineEnabled = enabled;
    this.surfOutlineMesh.visible = enabled;
    this.snowOutlineMesh.visible = enabled;
  }

  setBeatPulse(amount: number): void {
    const safe = Number.isFinite(amount) ? amount : 0;
    const clamped = safe < 0 ? 0 : safe > 1 ? 1 : safe;
    this.beatPulse = clamped;
    this.material.emissiveIntensity = 1.4 + this.beatPulse * 1.9;
  }

  /**
   * Atualiza a pose da prancha para manobras de Surf e Snowboard com zero alocação.
   * Suporta: `Cutback`, `Wave Aerial`, `Tube Ride`, `Grab`, `Backflip`, `360°`, `Edge Carve`, `Tuck`.
   */
  updatePose(
    trickName: string | null,
    trickProgress: number,
    carvingTilt: number,
    inTubeOrTuck: boolean,
    dt: number,
  ): void {
    const rawP = Number.isFinite(trickProgress) ? trickProgress : 0;
    const p = rawP < 0 ? 0 : rawP > 1 ? 1 : rawP;
    const rawTilt = Number.isFinite(carvingTilt) ? carvingTilt : 0;
    const tilt = rawTilt < -1.2 ? -1.2 : rawTilt > 1.2 ? 1.2 : rawTilt;
    const step = Number.isFinite(dt) && dt > 0 ? dt : 1 / 60;
    const blend = 1 - Math.exp(-step * 22);

    const kind = resolveTrickKind(trickName, inTubeOrTuck);
    const arc = Math.sin(p * Math.PI);
    const baseY = this.mode === 'snowboard' ? 0.032 : 0.04;

    let targetRx = 0;
    let targetRy = -tilt * 0.28;
    let targetRz = -tilt * 0.42;
    let targetY = baseY;

    switch (kind) {
      case 'cutback': {
        const whip = Math.sin(p * Math.PI * 2);
        const dirSign = tilt < 0 ? -1 : 1;
        targetRx = 0.22 * arc;
        targetRy = dirSign * whip * 0.78 - tilt * 0.2;
        targetRz = -dirSign * arc * 0.56;
        targetY = baseY + 0.035 * arc;
        break;
      }
      case 'wave_aerial': {
        targetRx = (0.45 - p) * 0.64 + 0.24 * arc;
        targetRy = p * Math.PI * 2;
        targetRz = 0.36 * arc - tilt * 0.2;
        targetY = baseY + 0.14 * arc;
        this.currentRy = targetRy;
        break;
      }
      case 'tube_ride': {
        const railDir = tilt < 0 ? -1 : 1;
        targetRx = 0.12;
        targetRy = -tilt * 0.18 + railDir * 0.16;
        targetRz = -railDir * 0.38 - tilt * 0.28;
        targetY = baseY - 0.014;
        break;
      }
      case 'grab': {
        targetRx = 0.34 * arc;
        targetRy = 0.32 * arc;
        targetRz = 0.52 * arc - tilt * 0.15;
        targetY = baseY + 0.12 * arc;
        break;
      }
      case 'backflip': {
        targetRx = -p * Math.PI * 2;
        targetRy = -tilt * 0.1;
        targetRz = 0.14 * arc;
        targetY = baseY + 0.16 * arc;
        this.currentRx = targetRx;
        break;
      }
      case 'spin_360': {
        const spinDir = tilt < 0 ? -1 : 1;
        targetRx = 0.18 * arc;
        targetRy = spinDir * p * Math.PI * 2;
        targetRz = 0.22 * arc;
        targetY = baseY + 0.11 * arc;
        this.currentRy = targetRy;
        break;
      }
      case 'edge_carve': {
        targetRx = -0.06;
        targetRy = -tilt * 0.42;
        targetRz = -tilt * 0.62;
        targetY = baseY + 0.015;
        break;
      }
      case 'tuck': {
        targetRx = this.mode === 'surf' ? 0.1 : -0.14;
        targetRy = -tilt * 0.22;
        targetRz = -tilt * 0.34;
        targetY = baseY - 0.012;
        break;
      }
      case 'none': {
        if (inTubeOrTuck) {
          targetRx = this.mode === 'surf' ? 0.08 : -0.1;
          targetY = baseY - 0.01;
        }
        break;
      }
    }

    if (kind !== 'backflip') {
      this.currentRx += (targetRx - this.currentRx) * blend;
    }
    if (kind !== 'wave_aerial' && kind !== 'spin_360') {
      this.currentRy += (targetRy - this.currentRy) * blend;
    }
    this.currentRz += (targetRz - this.currentRz) * blend;
    this.currentY += (targetY - this.currentY) * blend;

    this.boardPivot.position.set(0, this.currentY, 0);
    this.boardPivot.rotation.set(this.currentRx, this.currentRy, this.currentRz);

    const spraySide = tilt >= 0 ? -0.18 : 0.18;
    const sprayZ = this.mode === 'surf' ? 0.46 : 0.32;
    this.sprayAnchor.position.set(spraySide, 0.02, sprayZ);
  }

  getTriangleCount(): number {
    if (this.mode === 'surf') return this.surfTriangleCount;
    if (this.mode === 'snowboard') return this.snowTriangleCount;
    return 0;
  }

  getDrawCallCount(): number {
    if (this.mode === 'none' || !this.root.visible) return 0;
    return this.outlineEnabled ? 2 : 1;
  }

  dispose(): void {
    this.detach();
    this.surfGeometry.dispose();
    this.surfOutlineGeometry.dispose();
    this.snowGeometry.dispose();
    this.snowOutlineGeometry.dispose();
    this.material.dispose();
    this.outlineMaterial.dispose();
  }
}
