import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Finish, albedo, finishGeometry, type SurfaceMaps } from '../render/surface-maps';
import { chalk, ink, red, sun, teal } from '../render/arara-mesh';

const DECK_ORANGE = 0xff5116;
const GRIP_DARK = 0x181b38;
const TRUCK_SILVER = 0x7a96c4;
const WHEEL_TURQUOISE = 0x00ead8;
const WHEEL_ORANGE = 0xff7e24;
const BOARD_CURVE_RAD = 0.24;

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

  // Remove atributos divergentes antes do merge.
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

export type SkateTrickKind =
  | 'none'
  | 'ollie'
  | 'kickflip'
  | 'heelflip'
  | 'pop_shuvit'
  | 'spin_360'
  | 'grab'
  | 'revert'
  | 'manual'
  | 'nose_manual'
  | 'grind';

function resolveTrickKind(trickName: string | null, grinding: boolean, manualAngle: number): SkateTrickKind {
  if (grinding) return 'grind';
  if (trickName) {
    const lower = trickName.toLowerCase();
    if (lower.includes('kickflip')) return 'kickflip';
    if (lower.includes('heelflip')) return 'heelflip';
    if (lower.includes('shuvit')) return 'pop_shuvit';
    if (lower.includes('360')) return 'spin_360';
    if (lower.includes('nose') && lower.includes('manual')) return 'nose_manual';
    if (lower.includes('manual')) return 'manual';
    if (lower.includes('grab') || lower.includes('melon') || lower.includes('indy')) return 'grab';
    if (lower.includes('revert')) return 'revert';
    if (lower.includes('grind')) return 'grind';
    if (lower.includes('ollie') || lower.includes('air')) return 'ollie';
  }
  if (manualAngle > 0.04) return 'manual';
  if (manualAngle < -0.04) return 'nose_manual';
  return 'none';
}

/**
 * Skate estilizado estilo Hi-Fi Rush (<= 3 DC, 800-1,500 tris, zero alocação em updateTrickPose).
 * Coordenadas locais: frente em -Z, largura em X, altura em Y (base das rodas em y = 0).
 */
export class SkateRig {
  readonly root = new T.Group();
  readonly boardPivot = new T.Group();
  readonly sparksAnchor = new T.Object3D();

  private readonly material: T.MeshStandardMaterial;
  private readonly outlineMaterial: T.ShaderMaterial;
  private readonly boardMesh: T.Mesh;
  private readonly outlineMesh: T.Mesh;
  private readonly boardGeometry: T.BufferGeometry;
  private readonly outlineGeometry: T.BufferGeometry;

  private readonly triangleCount: number;
  private outlineEnabled = true;
  private beatPulse = 0.35;

  private currentRx = 0;
  private currentRy = 0;
  private currentRz = 0;
  private currentY = 0.095;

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

    const parts: T.BufferGeometry[] = [];
    const deckY = 0.028;

    // Shape do deck (prancha central + nose/tail inclinados + grafismo Hi-Fi Rush).
    parts.push(
      buildColoredPart(new T.BoxGeometry(0.245, 0.022, 0.48, 2, 1, 2), DECK_ORANGE, Finish.Enamel, 0, 0, 0, 0, deckY, 0),
    );
    // Grip tape escuro com recorte central em turquesa/amarelo.
    parts.push(
      buildColoredPart(new T.BoxGeometry(0.23, 0.006, 0.46), GRIP_DARK, Finish.Plaster, 0, 0, 0, 0, deckY + 0.013, 0),
    );
    parts.push(
      buildColoredPart(new T.BoxGeometry(0.085, 0.007, 0.14), teal, Finish.Lamp, 0, 0, 0, 0, deckY + 0.014, 0),
    );
    // Faixas gráficas na base do shape (visíveis em Kickflip/Heelflip/Ollie).
    parts.push(
      buildColoredPart(new T.BoxGeometry(0.18, 0.005, 0.34), teal, Finish.Enamel, 0, 0, 0, 0, deckY - 0.012, 0),
    );
    parts.push(
      buildColoredPart(new T.BoxGeometry(0.09, 0.006, 0.24), sun, Finish.Lamp, 0, 0, 0, 0, deckY - 0.013, 0),
    );

    // Nose (-Z) e Tail (+Z) com kick ergonômico e pontas arredondadas.
    for (const dir of [-1, 1]) {
      const kick = dir * -BOARD_CURVE_RAD;
      const zCenter = dir * 0.31;
      parts.push(
        buildColoredPart(
          new T.BoxGeometry(0.238, 0.021, 0.16),
          DECK_ORANGE,
          Finish.Enamel,
          kick,
          0,
          0,
          0,
          deckY + 0.022,
          zCenter,
        ),
      );
      parts.push(
        buildColoredPart(
          new T.BoxGeometry(0.224, 0.006, 0.15),
          GRIP_DARK,
          Finish.Plaster,
          kick,
          0,
          0,
          0,
          deckY + 0.034,
          zCenter,
        ),
      );
      parts.push(
        buildColoredPart(
          new T.CylinderGeometry(0.118, 0.118, 0.021, 10),
          dir < 0 ? teal : red,
          Finish.Enamel,
          kick,
          0,
          0,
          0,
          deckY + 0.044,
          dir * 0.39,
        ),
      );
      parts.push(
        buildColoredPart(
          new T.CylinderGeometry(0.11, 0.11, 0.006, 10),
          GRIP_DARK,
          Finish.Plaster,
          kick,
          0,
          0,
          0,
          deckY + 0.056,
          dir * 0.39,
        ),
      );
    }

    // Dois trucks metálicos robustos + 4 rodas brilhantes (turquesa na frente, laranja atrás).
    for (const zSign of [-1, 1]) {
      const tz = zSign * 0.21;
      // Baseplate + riser
      parts.push(
        buildColoredPart(new T.BoxGeometry(0.088, 0.014, 0.105), ink, Finish.Metal, 0, 0, 0, 0, deckY - 0.019, tz),
      );
      // Kingpin / pivot
      parts.push(
        buildColoredPart(
          new T.CylinderGeometry(0.016, 0.022, 0.048, 6),
          sun,
          Finish.Enamel,
          zSign * 0.22,
          0,
          0,
          0,
          deckY - 0.042,
          tz,
        ),
      );
      // Eixo / hanger
      parts.push(
        buildColoredPart(
          new T.CylinderGeometry(0.019, 0.019, 0.245, 6),
          TRUCK_SILVER,
          Finish.Metal,
          0,
          0,
          Math.PI * 0.5,
          0,
          deckY - 0.058,
          tz,
        ),
      );

      const wheelRimColor = zSign < 0 ? WHEEL_TURQUOISE : WHEEL_ORANGE;
      for (const xSign of [-1, 1]) {
        const wx = xSign * 0.112;
        const wy = deckY - 0.058;
        // Banda da roda (branco giz cartoon)
        parts.push(
          buildColoredPart(
            new T.CylinderGeometry(0.042, 0.042, 0.036, 10),
            chalk,
            Finish.Enamel,
            0,
            0,
            Math.PI * 0.5,
            wx,
            wy,
            tz,
          ),
        );
        // Núcleo emissivo turquesa/laranja
        parts.push(
          buildColoredPart(
            new T.CylinderGeometry(0.027, 0.027, 0.04, 8),
            wheelRimColor,
            Finish.Lamp,
            0,
            0,
            Math.PI * 0.5,
            wx,
            wy,
            tz,
          ),
        );
      }
    }

    this.boardGeometry = mergeGeometries(parts, false);
    for (let i = 0; i < parts.length; i++) {
      parts[i]!.dispose();
    }
    this.boardGeometry.computeBoundingSphere();

    // Contorno inverted-hull enxuto (mesma geometria base sem color/uv extras).
    this.outlineGeometry = this.boardGeometry.clone();
    this.outlineGeometry.deleteAttribute('color');
    this.outlineGeometry.deleteAttribute('uv');
    this.outlineGeometry.deleteAttribute('uv1');

    this.boardMesh = new T.Mesh(this.boardGeometry, this.material);
    this.boardMesh.castShadow = true;
    this.boardMesh.receiveShadow = true;

    this.outlineMesh = new T.Mesh(this.outlineGeometry, this.outlineMaterial);
    this.outlineMesh.castShadow = false;
    this.outlineMesh.receiveShadow = false;

    this.sparksAnchor.position.set(0, -0.05, 0.08);
    this.boardPivot.position.set(0, this.currentY, 0);
    this.boardPivot.add(this.boardMesh, this.outlineMesh, this.sparksAnchor);
    this.root.add(this.boardPivot);

    const mainTris = this.boardGeometry.getAttribute('position').count / 3;
    const outlineTris = this.outlineGeometry.getAttribute('position').count / 3;
    this.triangleCount = Math.round(mainTris + outlineTris);
  }

  attachTo(parent: T.Object3D): void {
    parent.add(this.root);
  }

  detach(): void {
    this.root.parent?.remove(this.root);
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  setOutlineEnabled(enabled: boolean): void {
    this.outlineEnabled = enabled;
    this.outlineMesh.visible = enabled;
  }

  setBeatPulse(amount: number): void {
    const clamped = amount < 0 ? 0 : amount > 1 ? 1 : amount;
    this.beatPulse = clamped;
    this.material.emissiveIntensity = 1.45 + this.beatPulse * 1.85;
  }

  /**
   * Atualiza a rotação 3D da prancha para manobras de skate sem alocar objetos.
   * - `Kickflip` / `Heelflip`: rolagem completa (eixo longitudinal) + arco de pop
   * - `Pop Shuvit`: giro horizontal 180°/360° em Y
   * - `360 Spin`: giro completo 360° em Y + leve inclinação
   * - `Ollie`: pitch de subida/nivelamento
   * - `Grind`: trava perpendicular (90° em Y) + sparksAnchor abaixo do truck
   * - `Manual` / `Nose-Manual`: wheelie pitch positivo/negativo
   */
  updateTrickPose(
    trickName: string | null,
    trickProgress: number,
    grinding: boolean,
    manualAngle: number,
    dt: number,
  ): void {
    const p = trickProgress < 0 ? 0 : trickProgress > 1 ? 1 : trickProgress;
    const kind = resolveTrickKind(trickName, grinding, manualAngle);
    const step = dt > 0 ? dt : 1 / 60;
    const blend = 1 - Math.exp(-step * 22);

    let targetRx = 0;
    let targetRy = 0;
    let targetRz = 0;
    let targetY = 0.095;

    switch (kind) {
      case 'kickflip': {
        const arc = Math.sin(p * Math.PI);
        targetRx = 0.34 * arc;
        targetRy = 0.14 * arc;
        targetRz = p * Math.PI * 2;
        targetY = 0.11 + 0.08 * arc;
        this.currentRz = targetRz;
        break;
      }
      case 'heelflip': {
        const arc = Math.sin(p * Math.PI);
        targetRx = 0.34 * arc;
        targetRy = -0.14 * arc;
        targetRz = -p * Math.PI * 2;
        targetY = 0.11 + 0.08 * arc;
        this.currentRz = targetRz;
        break;
      }
      case 'pop_shuvit': {
        const arc = Math.sin(p * Math.PI);
        targetRx = 0.24 * arc;
        targetRy = p * Math.PI;
        targetRz = 0.12 * arc;
        targetY = 0.1 + 0.06 * arc;
        this.currentRy = targetRy;
        break;
      }
      case 'spin_360': {
        const arc = Math.sin(p * Math.PI);
        targetRx = 0.22 * arc;
        targetRy = p * Math.PI * 2;
        targetRz = 0.18 * arc;
        targetY = 0.11 + 0.07 * arc;
        this.currentRy = targetRy;
        break;
      }
      case 'ollie': {
        const popCurve = Math.sin(p * Math.PI);
        targetRx = (0.5 - p) * 0.72 + popCurve * 0.16;
        targetY = 0.105 + 0.04 * popCurve;
        break;
      }
      case 'grab': {
        const arc = Math.sin(p * Math.PI);
        targetRx = 0.26 * arc;
        targetRy = 0.38 * arc;
        targetRz = 0.44 * arc;
        targetY = 0.12 + 0.06 * arc;
        break;
      }
      case 'revert': {
        targetRy = p * Math.PI;
        targetRz = Math.sin(p * Math.PI) * 0.16;
        this.currentRy = targetRy;
        break;
      }
      case 'grind': {
        targetRy = Math.PI * 0.5;
        targetRx = manualAngle * 0.25;
        targetRz = 0.06;
        targetY = 0.088;
        break;
      }
      case 'manual': {
        const pitch = manualAngle !== 0 ? Math.abs(manualAngle) : 0.32;
        targetRx = pitch;
        targetY = 0.128;
        break;
      }
      case 'nose_manual': {
        const pitch = manualAngle !== 0 ? -Math.abs(manualAngle) : -0.32;
        targetRx = pitch;
        targetY = 0.128;
        break;
      }
      case 'none': {
        targetRx = 0;
        targetRy = 0;
        targetRz = 0;
        targetY = 0.095;
        break;
      }
    }

    if (kind !== 'pop_shuvit' && kind !== 'spin_360' && kind !== 'revert') {
      this.currentRy += (targetRy - this.currentRy) * blend;
    }
    if (kind !== 'kickflip' && kind !== 'heelflip') {
      this.currentRz += (targetRz - this.currentRz) * blend;
    }
    this.currentRx += (targetRx - this.currentRx) * blend;
    this.currentY += (targetY - this.currentY) * blend;

    this.boardPivot.position.set(0, this.currentY, 0);
    this.boardPivot.rotation.set(this.currentRx, this.currentRy, this.currentRz);
    this.sparksAnchor.position.set(
      kind === 'grind' ? 0.06 : 0,
      kind === 'manual' ? -0.05 : kind === 'nose_manual' ? -0.05 : -0.055,
      kind === 'grind' ? 0 : kind === 'nose_manual' ? -0.22 : 0.12,
    );
  }

  getTriangleCount(): number {
    return this.triangleCount;
  }

  getDrawCallCount(): number {
    return this.outlineEnabled ? 2 : 1;
  }

  dispose(): void {
    this.detach();
    this.boardGeometry.dispose();
    this.outlineGeometry.dispose();
    this.material.dispose();
    this.outlineMaterial.dispose();
  }
}
