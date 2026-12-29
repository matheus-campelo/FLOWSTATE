import {
  SurfaceMaps,
  albedo,
  contactShadow,
  finishGeometry,
  Finish,
} from '../render/surface-maps';
import * as THREE from 'three';

import type { RunnerSnapshot } from '../core/contracts';
import {
  attachOutlineChild,
  computeSmoothedNormals,
  createOutlineMaterial,
  type OutlineShaderMaterial,
} from '../render/outline-pass';
import { ORLA_SKATE_PALETTE, URBAN_PALETTE } from '../render/toon-material';

const STEPPED_FRAME_INTERVAL_SEC = 1 / 15;

// Dimensões exatas do skate (base das 4 rodas em localY = 0.000!).
const SKATE_WHEEL_RADIUS = 0.038;
const SKATE_WHEEL_CENTER_Y = SKATE_WHEEL_RADIUS; // 0.038 -> bottom = 0.000
const SKATE_TRUCKS_Y = 0.054; // axle local -0.016 -> world 0.038; baseplate top +0.022 -> 0.076
const SKATE_DECK_CENTER_Y = 0.094; // flat bottom -0.018 -> 0.076; flat top +0.018 -> 0.112
const SKATE_GRIP_TOP_Y = SKATE_DECK_CENTER_Y + 0.023; // 0.117

// Medidas da cinemática direta das pernas (hip -> knee -> sole bottom).
const PELVIS_Y = 0.9;
const HIP_LOCAL_Y = -0.09; // hip = bodyY + 0.81
const THIGH_LENGTH = 0.35;
const SHIN_TO_SOLE_BOTTOM = 0.4575; // sole center -0.425, halfH 0.0325
const SKATE_SOLE_CLEARANCE_Y = SKATE_GRIP_TOP_Y + 0.008; // 0.125 acima do asfalto

export interface RunnerAvatarOptions {
  /** Inicia animação stepped em ~15 fps (assinatura Hi-Fi Rush). */
  readonly steppedAnimation?: boolean;
  /** Espessura base do contorno inverted hull (padrão `0.024`). */
  readonly outlineThickness?: number;
}

interface LimbPair {
  readonly leftHip: THREE.Group;
  readonly rightHip: THREE.Group;
  readonly leftKnee: THREE.Group;
  readonly rightKnee: THREE.Group;
  readonly leftShoulder: THREE.Group;
  readonly rightShoulder: THREE.Group;
  readonly leftElbow: THREE.Group;
  readonly rightElbow: THREE.Group;
}

/**
 * Protagonista jovem corredor/skatista urbano estilizado (Hi-Fi Rush / Jet Set Radio).
 * - 100% procedural dentro do orçamento (≤8.000 tris incluindo contorno inverted hull e skate).
 * - Geometrias estáticas mescladas por pivô com vertex colors (~29–30 draw calls com skate + shadow + outline).
 * - Skate desacoplado de `bodyPivot` (`veh_skateboard`, 800–1.500 tris), ancorado em `root`
 *   com base das 4 rodas exatamente em `localY = 0.000`.
 * - Visto de costas / 3-4 com jaqueta saturada, mochila com barra beat, fones over-ear
 *   grandes pulsando com `beatPhase` + `comboIntensity`, tênis chunky e cabelo angular.
 * - Toggle de animação stepped ~15 fps mantendo física/raiz/sombra/skate a 60 fps.
 */
export class RunnerAvatar {
  /** Nó raiz posicionado na pista `(lateralX, 0, 0)` (pés/skate seguem `snapshot.y`). */
  readonly root: THREE.Group;
  /** Sombra blob projetada no solo para leitura de altura de salto. */
  readonly shadowBlob: THREE.Mesh;

  private readonly bodyPivot: THREE.Group;
  private readonly torsoPivot: THREE.Group;
  private readonly headPivot: THREE.Group;
  private readonly hairPivot: THREE.Group;
  private readonly dizzyStarsGroup: THREE.Group;
  private readonly skateboardGroup: THREE.Group;
  private readonly limbs: LimbPair;

  private readonly surfaces: THREE.MeshStandardMaterial[] = [];
  private readonly outlineMaterial: OutlineShaderMaterial;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly outlineMeshes: THREE.Mesh[] = [];

  private readonly headphoneGlowMat: THREE.MeshStandardMaterial;
  private readonly beatBarMat: THREE.MeshStandardMaterial;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly jacketMat: THREE.MeshStandardMaterial;
  private readonly bodyMat: THREE.MeshStandardMaterial;
  private readonly starMat: THREE.MeshStandardMaterial;

  private steppedEnabled: boolean;
  private lastSnapshotStepped: boolean;
  private stepAccumSec = 0;
  private runCyclePhase = 0;
  private poseTimeSec = 0;

  // Estado de física secundária (zero-GC).
  private lastLateralX = 0;
  private lastY = 0;
  private lastLocomotion: RunnerSnapshot['locomotion'] = 'grounded';
  private squashY = 1;
  private squashYVel = 0;
  private hairPitch = 0;
  private hairYaw = 0;
  private hairPitchVel = 0;
  private hairYawVel = 0;
  private visualLeanX = 0;
  private stumbleFlashTime = 0;

  private cachedTriangles = 0;
  private cachedSkateboardTriangles = 0;
  private cachedDrawCalls = 0;

  // Reusable scratch colors/values (ZERO alocação por frame!).
  private readonly starColorA = new THREE.Color(URBAN_PALETTE.coinYellow);
  private readonly starColorB = new THREE.Color(URBAN_PALETTE.accentMagenta);
  private readonly hpBaseColor = new THREE.Color(URBAN_PALETTE.heroHeadphoneGlow);
  private readonly hpComboColor = new THREE.Color(ORLA_SKATE_PALETTE.electricCyan);
  private readonly hpWorkColor = new THREE.Color(URBAN_PALETTE.heroHeadphoneGlow);

  private readonly maps: SurfaceMaps;
  private readonly ownsMaps: boolean;

  constructor(options: RunnerAvatarOptions = {}, maps?: SurfaceMaps) {
    this.ownsMaps = !maps;
    this.maps = maps ?? new SurfaceMaps();
    this.steppedEnabled = options.steppedAnimation ?? true;
    this.lastSnapshotStepped = this.steppedEnabled;

    this.root = new THREE.Group();
    this.root.name = 'char_runner_root';

    // Sombra blob/decal no chão (lida mesmo em presets mínimos).
    const shadowGeo = new THREE.CircleGeometry(0.62, 14);
    shadowGeo.rotateX(-Math.PI / 2);
    this.geometries.push(shadowGeo);
    this.shadowMat = contactShadow();
    this.shadowBlob = new THREE.Mesh(shadowGeo, this.shadowMat);
    this.shadowBlob.name = 'char_runner_shadow_blob';
    this.shadowBlob.position.y = 0.035;
    this.root.add(this.shadowBlob);

    this.bodyPivot = new THREE.Group();
    this.bodyPivot.name = 'char_runner_body_pivot';
    this.root.add(this.bodyPivot);

    // Materiais compartilhados com vertexColors para reduzir draw calls mantendo cores saturadas.
    this.outlineMaterial = createOutlineMaterial({
      thickness: options.outlineThickness ?? 0.024,
      color: URBAN_PALETTE.outlineInk,
      maxDistanceMeters: 70,
    });

    this.bodyMat = this.surface({
      color: 0xffffff,
      vertexColors: true,
    });
    this.jacketMat = this.surface({
      color: 0xffffff,
      vertexColors: true,
    });
    this.headphoneGlowMat = this.surface({
      color: URBAN_PALETTE.heroHeadphoneGlow,
      emissive: URBAN_PALETTE.heroHeadphoneGlow,
      emissiveIntensity: 0.45,
    });
    this.beatBarMat = this.surface({
      color: URBAN_PALETTE.coinYellow,
      emissive: URBAN_PALETTE.coinYellow,
      emissiveIntensity: 0.55,
    });
    this.starMat = this.surface({
      color: URBAN_PALETTE.coinYellow,
      emissive: URBAN_PALETTE.coinYellow,
      emissiveIntensity: 0.7,
      fog: false,
    });

    // Quadril/pelvis (pivô em y = 0.90m). Mesclado sem contorno extra (fica sob barra da jaqueta).
    const pelvisPivot = new THREE.Group();
    pelvisPivot.name = 'char_pelvis';
    pelvisPivot.position.y = PELVIS_Y;
    this.bodyPivot.add(pelvisPivot);

    const pelvisGeo = this.prepGeo(
      mergeSimple([
        partColor(new THREE.BoxGeometry(0.4, 0.22, 0.26), URBAN_PALETTE.heroPants, 0, -0.01, 0),
        partColor(
          new THREE.BoxGeometry(0.435, 0.075, 0.285),
          URBAN_PALETTE.heroJacketTrim,
          0,
          0.08,
          0,
        ),
      ]),
    );
    const pelvisMesh = new THREE.Mesh(pelvisGeo, this.bodyMat);
    pelvisMesh.name = 'char_pelvis_mesh';
    pelvisMesh.castShadow = false;
    pelvisMesh.receiveShadow = true;
    pelvisPivot.add(pelvisMesh);

    // Torso ancorado baixo (dentro do cinto/pelve) — 1 mesh mesclado + 1 outline + 1 barra beat.
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.name = 'char_torso';
    this.torsoPivot.position.y = 0.06;
    pelvisPivot.add(this.torsoPivot);

    const torsoGeo = this.prepGeo(
      mergeSimple([
        partColor(
          new THREE.CylinderGeometry(0.185, 0.195, 0.17, 10),
          URBAN_PALETTE.heroPants,
          0,
          0.025,
          0,
          0,
          0,
          0,
          1,
          1,
          0.68,
        ),
        partColor(new THREE.BoxGeometry(0.47, 0.49, 0.3), URBAN_PALETTE.heroJacket, 0, 0.255, 0),
        partColor(new THREE.BoxGeometry(0.49, 0.065, 0.32), URBAN_PALETTE.heroJacket, 0, 0.04, 0),
        partColor(
          new THREE.CylinderGeometry(0.145, 0.165, 0.12, 10),
          URBAN_PALETTE.heroJacketTrim,
          0,
          0.535,
          0,
          0,
          0,
          0,
          1,
          1,
          0.8,
        ),
        partColor(new THREE.CylinderGeometry(0.088, 0.098, 0.14, 8), URBAN_PALETTE.heroSkin, 0, 0.58, 0),
        partColor(
          new THREE.BoxGeometry(0.28, 0.29, 0.15),
          URBAN_PALETTE.heroBackpack,
          0,
          0.27,
          0.215,
        ),
        // Faixa horizontal nas costas da jaqueta (z=0.154 à frente da face 0.150 -> zero z-fighting).
        partColor(
          new THREE.BoxGeometry(0.478, 0.068, 0.024),
          URBAN_PALETTE.heroJacketTrim,
          0,
          0.15,
          0.154,
        ),
      ]),
    );
    // Um dos 2 únicos casters de sombra do avatar (junto com a cabeça).
    this.addOutlinedPart(torsoGeo, this.jacketMat, this.torsoPivot, 'char_torso_mesh', true);

    const beatBarGeo = this.prepGeo(new THREE.BoxGeometry(0.21, 0.065, 0.036));
    const beatBarMesh = new THREE.Mesh(beatBarGeo, this.beatBarMat);
    beatBarMesh.name = 'char_backpack_beat_bar';
    beatBarMesh.position.set(0, 0.3, 0.296);
    beatBarMesh.castShadow = false;
    beatBarMesh.receiveShadow = false;
    this.torsoPivot.add(beatBarMesh);

    // Cabeça + fones over-ear mesclados (1 mesh + outline + 1 mesh glow combinado).
    this.headPivot = new THREE.Group();
    this.headPivot.name = 'char_head';
    this.headPivot.position.set(0, 0.59, 0);
    this.torsoPivot.add(this.headPivot);

    const leftCupGeo = new THREE.CylinderGeometry(0.105, 0.105, 0.095, 10);
    leftCupGeo.rotateZ(Math.PI / 2);
    const rightCupGeo = new THREE.CylinderGeometry(0.105, 0.105, 0.095, 10);
    rightCupGeo.rotateZ(Math.PI / 2);

    const headGeo = this.prepGeo(
      mergeSimple([
        partColor(
          new THREE.SphereGeometry(0.185, 12, 9),
          URBAN_PALETTE.heroSkin,
          0,
          0.21,
          0,
          0,
          0,
          0,
          0.96,
          1.04,
          1.0,
        ),
        partColor(
          new THREE.TorusGeometry(0.222, 0.032, 7, 16, Math.PI),
          URBAN_PALETTE.heroHeadphoneFrame,
          0,
          0.225,
          0,
          0,
          0,
          0,
          1,
          1.1,
          1,
        ),
        partColor(leftCupGeo, URBAN_PALETTE.heroHeadphoneFrame, -0.228, 0.21, 0),
        partColor(rightCupGeo, URBAN_PALETTE.heroHeadphoneFrame, 0.228, 0.21, 0),
      ]),
    );
    this.addOutlinedPart(headGeo, this.bodyMat, this.headPivot, 'char_head_mesh', true);

    const leftGlowGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.03, 10);
    leftGlowGeo.rotateZ(Math.PI / 2);
    leftGlowGeo.translate(-0.276, 0.21, 0);
    const rightGlowGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.03, 10);
    rightGlowGeo.rotateZ(Math.PI / 2);
    rightGlowGeo.translate(0.276, 0.21, 0);
    const hpGlowGeo = this.prepGeo(mergeSimple([leftGlowGeo, rightGlowGeo]));
    const hpGlowMesh = new THREE.Mesh(hpGlowGeo, this.headphoneGlowMat);
    hpGlowMesh.name = 'char_hp_glow';
    hpGlowMesh.castShadow = false;
    hpGlowMesh.receiveShadow = false;
    this.headPivot.add(hpGlowMesh);

    // Cabelo estilizado Hi-Fi Rush (calota + nuca + 6 mechas cônicas em 1 único mesh + outline).
    this.hairPivot = new THREE.Group();
    this.hairPivot.name = 'char_hair_pivot';
    this.hairPivot.position.set(0, 0.21, 0);
    this.headPivot.add(this.hairPivot);

    const hairGeo = this.prepGeo(
      mergeSimple([
        partColor(
          new THREE.IcosahedronGeometry(0.205, 1),
          URBAN_PALETTE.heroHair,
          0,
          0.075,
          0.03,
          0,
          0,
          0,
          1.02,
          0.9,
          1.08,
        ),
        partColor(
          new THREE.IcosahedronGeometry(0.17, 1),
          URBAN_PALETTE.heroHair,
          0,
          -0.025,
          0.095,
          0,
          0,
          0,
          1.06,
          0.85,
          0.9,
        ),
        partColor(
          new THREE.ConeGeometry(0.098, 0.31, 5),
          URBAN_PALETTE.heroHair,
          0,
          0.14,
          0.17,
          1.05,
          0,
          0,
        ),
        partColor(
          new THREE.ConeGeometry(0.075, 0.24, 5),
          URBAN_PALETTE.heroHair,
          -0.115,
          0.105,
          0.145,
          0.95,
          -0.42,
          0.36,
        ),
        partColor(
          new THREE.ConeGeometry(0.075, 0.24, 5),
          URBAN_PALETTE.heroHair,
          0.115,
          0.105,
          0.145,
          0.95,
          0.42,
          -0.36,
        ),
        partColor(
          new THREE.ConeGeometry(0.075, 0.24, 5),
          URBAN_PALETTE.heroHair,
          -0.085,
          0.01,
          0.175,
          1.35,
          -0.28,
          0.22,
        ),
        partColor(
          new THREE.ConeGeometry(0.075, 0.24, 5),
          URBAN_PALETTE.heroHair,
          0.085,
          0.01,
          0.175,
          1.35,
          0.28,
          -0.22,
        ),
        partColor(
          new THREE.ConeGeometry(0.075, 0.24, 5),
          URBAN_PALETTE.heroHairHighlight,
          0.045,
          0.225,
          -0.02,
          0.52,
          0.14,
          -0.24,
        ),
      ]),
    );
    this.addOutlinedPart(hairGeo, this.bodyMat, this.hairPivot, 'char_hair_mesh', false);

    // Estrelas cômicas de queda/tontura mescladas em 1 único mesh (invisíveis fora de stumble/dead).
    this.dizzyStarsGroup = new THREE.Group();
    this.dizzyStarsGroup.name = 'char_dizzy_stars';
    this.dizzyStarsGroup.position.set(0, 0.65, 0);
    this.dizzyStarsGroup.visible = false;
    this.headPivot.add(this.dizzyStarsGroup);

    const starParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 3; i += 1) {
      const angle = (i / 3) * Math.PI * 2;
      const g = new THREE.OctahedronGeometry(0.085, 0);
      g.scale(1.2, 0.45, 1.2);
      g.translate(Math.cos(angle) * 0.34, 0, Math.sin(angle) * 0.34);
      starParts.push(g);
    }
    const starsGeo = this.prepGeo(mergeSimple(starParts));
    const starsMesh = new THREE.Mesh(starsGeo, this.starMat);
    starsMesh.name = 'char_dizzy_stars_mesh';
    starsMesh.castShadow = false;
    starsMesh.receiveShadow = false;
    this.dizzyStarsGroup.add(starsMesh);

    // Braços articulados mesclados por segmento.
    // Raios/larguras escalonados para eliminar completamente o z-fighting nos cotovelos e punhos!
    const upperArmGeo = this.prepGeo(
      mergeSimple([
        partColor(new THREE.SphereGeometry(0.086, 8, 6), URBAN_PALETTE.heroJacket, 0, 0, 0),
        partColor(
          new THREE.CylinderGeometry(0.078, 0.068, 0.26, 8),
          URBAN_PALETTE.heroJacket,
          0,
          -0.13,
          0,
        ),
      ]),
    );
    const lowerArmGeo = this.prepGeo(
      mergeSimple([
        // Esfera do cotovelo (0.060 < 0.068 do braço e < 0.063 do antebraço) -> zero z-fighting!
        partColor(new THREE.SphereGeometry(0.06, 8, 6), URBAN_PALETTE.heroJacketTrim, 0, 0, 0),
        partColor(
          new THREE.CylinderGeometry(0.063, 0.051, 0.19, 8),
          URBAN_PALETTE.heroJacketTrim,
          0,
          -0.095,
          0,
        ),
        // Mão mais larga que o punho (0.106 > 2*0.051 = 0.102) -> sem manga vazando nas laterais da mão!
        partColor(new THREE.BoxGeometry(0.106, 0.096, 0.108), URBAN_PALETTE.heroSkin, 0, -0.232, 0),
      ]),
    );

    const leftShoulder = new THREE.Group();
    leftShoulder.name = 'char_shoulder_l';
    leftShoulder.position.set(-0.235, 0.415, 0);
    this.torsoPivot.add(leftShoulder);
    this.addOutlinedPart(upperArmGeo, this.bodyMat, leftShoulder, 'char_arm_ul', false);
    const leftElbow = new THREE.Group();
    leftElbow.position.y = -0.26;
    leftShoulder.add(leftElbow);
    this.addOutlinedPart(lowerArmGeo, this.bodyMat, leftElbow, 'char_arm_ll', false);

    const rightShoulder = new THREE.Group();
    rightShoulder.name = 'char_shoulder_r';
    rightShoulder.position.set(0.235, 0.415, 0);
    this.torsoPivot.add(rightShoulder);
    this.addOutlinedPart(upperArmGeo, this.bodyMat, rightShoulder, 'char_arm_ur', false);
    const rightElbow = new THREE.Group();
    rightElbow.position.y = -0.26;
    rightShoulder.add(rightElbow);
    this.addOutlinedPart(lowerArmGeo, this.bodyMat, rightElbow, 'char_arm_lr', false);

    // Pernas articuladas mescladas por segmento (coxa sem outline extra; canela+tênis chunky com outline).
    const thighGeo = this.prepGeo(
      mergeSimple([
        partColor(new THREE.SphereGeometry(0.098, 8, 6), URBAN_PALETTE.heroPants, 0, 0, 0),
        partColor(
          new THREE.CylinderGeometry(0.098, 0.084, 0.36, 8),
          URBAN_PALETTE.heroPants,
          0,
          -0.18,
          0,
        ),
      ]),
    );
    const lowerLegGeo = this.prepGeo(
      mergeSimple([
        partColor(new THREE.SphereGeometry(0.08, 8, 6), URBAN_PALETTE.heroPants, 0, 0, 0),
        partColor(
          new THREE.CylinderGeometry(0.082, 0.072, 0.34, 8),
          URBAN_PALETTE.heroPants,
          0,
          -0.17,
          0,
        ),
        partColor(
          new THREE.CylinderGeometry(0.092, 0.096, 0.065, 8),
          URBAN_PALETTE.heroSneaker,
          0,
          -0.305,
          0,
        ),
        partColor(
          new THREE.BoxGeometry(0.21, 0.14, 0.36),
          URBAN_PALETTE.heroSneaker,
          0,
          -0.355,
          -0.06,
        ),
        partColor(
          new THREE.BoxGeometry(0.23, 0.065, 0.39),
          URBAN_PALETTE.heroSneakerSole,
          0,
          -0.425,
          -0.06,
        ),
      ]),
    );

    const leftHip = new THREE.Group();
    leftHip.name = 'char_hip_l';
    leftHip.position.set(-0.115, HIP_LOCAL_Y, 0);
    pelvisPivot.add(leftHip);
    const lThigh = new THREE.Mesh(thighGeo, this.bodyMat);
    lThigh.name = 'char_thigh_l';
    lThigh.castShadow = false;
    lThigh.receiveShadow = true;
    leftHip.add(lThigh);
    const leftKnee = new THREE.Group();
    leftKnee.position.y = -THIGH_LENGTH;
    leftHip.add(leftKnee);
    this.addOutlinedPart(lowerLegGeo, this.bodyMat, leftKnee, 'char_leg_l', false);

    const rightHip = new THREE.Group();
    rightHip.name = 'char_hip_r';
    rightHip.position.set(0.115, HIP_LOCAL_Y, 0);
    pelvisPivot.add(rightHip);
    const rThigh = new THREE.Mesh(thighGeo, this.bodyMat);
    rThigh.name = 'char_thigh_r';
    rThigh.castShadow = false;
    rThigh.receiveShadow = true;
    rightHip.add(rThigh);
    const rightKnee = new THREE.Group();
    rightKnee.position.y = -THIGH_LENGTH;
    rightHip.add(rightKnee);
    this.addOutlinedPart(lowerLegGeo, this.bodyMat, rightKnee, 'char_leg_r', false);

    this.limbs = {
      leftHip,
      rightHip,
      leftKnee,
      rightKnee,
      leftShoulder,
      rightShoulder,
      leftElbow,
      rightElbow,
    };

    // Skate acoplável DESACOPLADO de `bodyPivot` (irmão em `this.root`).
    // Base das 4 rodas exatamente em localY = 0.000 e shape apontando reto para -Z.
    this.skateboardGroup = this.buildSkateboardGroup();
    this.skateboardGroup.visible = false;
    this.root.add(this.skateboardGroup);

    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
        const hard =
          o.name === 'char_head_mesh' ||
          o.name === 'char_hp_glow' ||
          o.name.startsWith('veh_skate_');
        finishGeometry(o.geometry, hard ? Finish.Metal : Finish.Fabric);
        if (o.name !== 'char_runner_shadow_blob' && o.name !== 'char_hp_glow' && o.name !== 'char_backpack_beat_bar' && o.name !== 'char_dizzy_stars_mesh') {
          o.receiveShadow = true;
        }
      }
    });
    this.recountGeometryBudget();
  }

  /** Ativa/desativa animação stepped ~15 fps (mantém posição/sombra/skate a 60 fps). */
  setSteppedAnimation(enabled: boolean): void {
    this.steppedEnabled = enabled;
    this.stepAccumSec = 0;
  }

  get isSteppedAnimation(): boolean {
    return this.steppedEnabled;
  }

  /** Aplica presets de contorno e oclusão de contato sem alocar. */
  applyQualitySettings(
    outlineEnabled: boolean,
    outlineMaxDistanceMeters: number,
    blobShadowEnabled: boolean,
  ): void {
    this.outlineMaterial.uniforms.uEnabled.value = outlineEnabled ? 1 : 0;
    this.outlineMaterial.uniforms.uMaxDistance.value = outlineMaxDistanceMeters;
    for (let i = 0; i < this.outlineMeshes.length; i += 1) {
      const m = this.outlineMeshes[i];
      if (m) {
        m.visible = outlineEnabled;
      }
    }
    this.shadowBlob.visible = blobShadowEnabled;
  }

  /** Atualiza posição a 60 fps, squash & stretch, pulso de fones e pose (stepped se ativo). */
  update(snapshot: RunnerSnapshot, dtSec: number): void {
    const dt = dtSec > 0 && dtSec < 0.2 ? dtSec : 1 / 60;

    // Sincroniza flag do snapshot apenas quando ela mudar externamente,
    // preservando toggles manuais feitos via `setSteppedAnimation()`.
    if (snapshot.steppedAnimEnabled !== this.lastSnapshotStepped) {
      this.lastSnapshotStepped = snapshot.steppedAnimEnabled;
      this.steppedEnabled = snapshot.steppedAnimEnabled;
    }

    // 1. Posição raiz SEMPRE suave a 60 fps (zero travamento de câmera/colisão).
    const latVel = (snapshot.lateralX - this.lastLateralX) / dt;
    this.lastLateralX = snapshot.lateralX;
    this.root.position.set(snapshot.lateralX, 0, 0);
    this.bodyPivot.position.y = snapshot.y;

    // 2. Sombra blob acompanha altura no solo para leitura exata do pouso.
    const heightAboveGround = Math.max(0, snapshot.y);
    const shadowScale = Math.max(0.32, 1.0 - heightAboveGround * 0.13);
    this.shadowBlob.scale.set(shadowScale, 1, shadowScale);
    this.shadowMat.opacity = Math.max(0.14, 0.5 - heightAboveGround * 0.085);

    // 3. Detecta transições para disparar squash & stretch visceral.
    if (snapshot.locomotion !== this.lastLocomotion) {
      if (snapshot.locomotion === 'airborne' && snapshot.vy > 1) {
        this.squashY = 1.24;
        this.squashYVel = 0;
      } else if (
        this.lastLocomotion === 'airborne' &&
        (snapshot.locomotion === 'grounded' || snapshot.locomotion === 'slide')
      ) {
        this.squashY = 0.74;
        this.squashYVel = 0;
      } else if (snapshot.locomotion === 'slide') {
        this.squashY = 0.82;
        this.squashYVel = 0;
      } else if (snapshot.locomotion === 'stumble') {
        this.squashY = 0.84;
        this.stumbleFlashTime = 0.45;
      } else if (snapshot.locomotion === 'dead') {
        this.squashY = 0.7;
      }
      this.lastLocomotion = snapshot.locomotion;
    }

    // Mola amortecida para squash & stretch (aplicada apenas ao corpo; skate não deforma nem afunda!).
    const stiffness = 190;
    const damping = 16;
    const force = (1 - this.squashY) * stiffness - this.squashYVel * damping;
    this.squashYVel += force * dt;
    this.squashY += this.squashYVel * dt;
    const clampedSy = Math.max(0.65, Math.min(1.32, this.squashY));
    const invXz = 1 / Math.sqrt(clampedSy);
    this.bodyPivot.scale.set(invXz, clampedSy, invXz);

    // Visibilidade e altura base do skate acompanham modalidade/snapshot em 60 fps.
    this.skateboardGroup.visible = snapshot.modality === 'skate';
    if (this.skateboardGroup.visible) {
      this.skateboardGroup.position.set(0, Math.max(0, snapshot.y), 0);
    }

    // Inclinação lateral suave nas trocas de faixa.
    const targetLean = Math.max(-0.28, Math.min(0.28, -latVel * 0.022));
    this.visualLeanX += (targetLean - this.visualLeanX) * (1 - Math.exp(-14 * dt));

    // Pulso dos fones over-ear e barra da mochila com `beatPhase` intensificado por `comboIntensity`.
    const comboBoost = Math.max(0, Math.min(1, snapshot.comboIntensity));
    const beatPulse = Math.pow(Math.max(0, 1 - snapshot.beatPhase * 2.2), 2);
    this.hpWorkColor.copy(this.hpBaseColor).lerp(this.hpComboColor, comboBoost * 0.65);
    this.headphoneGlowMat.emissive.copy(this.hpWorkColor);
    this.headphoneGlowMat.emissiveIntensity =
      0.35 + beatPulse * (0.95 + comboBoost * 0.95) + comboBoost * 0.28;
    this.beatBarMat.emissiveIntensity =
      0.4 + beatPulse * (1.1 + comboBoost * 0.85) + comboBoost * 0.22;

    // Flash sutil de perigo durante janela de soft stumble.
    if (this.stumbleFlashTime > 0) {
      this.stumbleFlashTime = Math.max(0, this.stumbleFlashTime - dt);
    }
    if (snapshot.isStumbled && snapshot.locomotion !== 'dead') {
      const blink = Math.sin(this.poseTimeSec * 28) * 0.5 + 0.5;
      this.jacketMat.emissive.setHex(URBAN_PALETTE.dangerRed);
      this.jacketMat.emissiveIntensity = blink * 0.38;
    } else {
      this.jacketMat.emissiveIntensity = 0;
    }

    // 4. Física secundária do cabelo angular.
    const vy = (snapshot.y - this.lastY) / dt;
    this.lastY = snapshot.y;
    const speedFactor = Math.min(1.5, snapshot.speedMps / 18);
    const targetHairPitch = 0.14 * speedFactor + Math.max(-0.35, Math.min(0.35, vy * 0.045));
    const targetHairYaw = Math.max(-0.4, Math.min(0.4, -latVel * 0.032));
    this.hairPitchVel += ((targetHairPitch - this.hairPitch) * 110 - this.hairPitchVel * 11) * dt;
    this.hairPitch += this.hairPitchVel * dt;
    this.hairYawVel += ((targetHairYaw - this.hairYaw) * 110 - this.hairYawVel * 11) * dt;
    this.hairYaw += this.hairYawVel * dt;

    // 5. Atualiza ciclo e aplica pose — stepped ~15 fps se ligado, ou fluido 60 fps.
    const runCadence = Math.max(4.5, snapshot.speedMps * 0.62);
    this.runCyclePhase += dt * runCadence;
    this.poseTimeSec += dt;

    if (this.steppedEnabled) {
      this.stepAccumSec += dt;
      if (this.stepAccumSec < STEPPED_FRAME_INTERVAL_SEC) {
        return;
      }
      this.stepAccumSec %= STEPPED_FRAME_INTERVAL_SEC;
    }

    this.applyPose(snapshot);
  }

  /** Retorna contagem total real de triângulos (malha base + contorno + skate). */
  getTriangleCount(): number {
    return this.cachedTriangles;
  }

  /** Retorna contagem real de triângulos apenas do skate (`veh_skateboard`, incl. contorno). */
  getSkateboardTriangleCount(): number {
    return this.cachedSkateboardTriangles;
  }

  /** Informa se a prancha de skate está atualmente visível. */
  isSkateboardVisible(): boolean {
    return this.skateboardGroup.visible;
  }

  /** Intensidade emissiva atual dos fones over-ear (pulso `beatPhase` + `comboIntensity`). */
  getHeadphoneGlowIntensity(): number {
    return this.headphoneGlowMat.emissiveIntensity;
  }

  /** Estimativa de draw calls emitidos pelo avatar (malhas base + outlines + skate). */
  getDrawCallEstimate(): number {
    return this.cachedDrawCalls;
  }

  /** Reseta estado transitório para nova corrida. */
  reset(): void {
    this.lastLateralX = 0;
    this.lastY = 0;
    this.lastLocomotion = 'grounded';
    this.squashY = 1;
    this.squashYVel = 0;
    this.hairPitch = 0;
    this.hairYaw = 0;
    this.hairPitchVel = 0;
    this.hairYawVel = 0;
    this.visualLeanX = 0;
    this.runCyclePhase = 0;
    this.stepAccumSec = 0;
    this.stumbleFlashTime = 0;
    this.root.position.set(0, 0, 0);
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.bodyPivot.scale.set(1, 1, 1);
    this.skateboardGroup.position.set(0, 0, 0);
    this.skateboardGroup.rotation.set(0, 0, 0);
    this.skateboardGroup.visible = false;
    this.dizzyStarsGroup.visible = false;
  }

  /** Libera geometrias e materiais próprios. */
  dispose(): void {
    for (let i = 0; i < this.geometries.length; i += 1) {
      this.geometries[i]?.dispose();
    }
    for (let i = 0; i < this.surfaces.length; i += 1) {
      this.surfaces[i]?.dispose();
    }
    this.outlineMaterial.dispose();
    this.shadowMat.alphaMap?.dispose();
    this.shadowMat.dispose();
    if (this.ownsMaps) this.maps.dispose();
  }

  private applyPose(snapshot: RunnerSnapshot): void {
    const t = this.runCyclePhase;
    const {
      leftHip,
      rightHip,
      leftKnee,
      rightKnee,
      leftShoulder,
      rightShoulder,
      leftElbow,
      rightElbow,
    } = this.limbs;

    this.dizzyStarsGroup.visible = false;
    this.bodyPivot.position.set(0, snapshot.y, 0);
    this.bodyPivot.rotation.set(0, 0, this.visualLeanX);
    this.torsoPivot.rotation.set(0, 0, 0);
    this.headPivot.rotation.set(0, 0, 0);
    this.skateboardGroup.position.set(0, Math.max(0, snapshot.y), 0);
    this.skateboardGroup.rotation.set(0, 0, 0);

    // Aplica balanço secundário no cabelo em todas as poses.
    this.hairPivot.rotation.set(this.hairPitch, this.hairYaw, -this.visualLeanX * 0.6);

    if (
      snapshot.modality === 'skate' &&
      snapshot.locomotion !== 'stumble' &&
      snapshot.locomotion !== 'dead'
    ) {
      this.applySkatePose(snapshot);
      return;
    }

    switch (snapshot.locomotion) {
      case 'grounded': {
        const swing = Math.sin(t);
        const opp = Math.sin(t + Math.PI);
        const bounce = Math.abs(Math.sin(t)) * 0.08;

        this.bodyPivot.position.y = snapshot.y + bounce;
        this.torsoPivot.rotation.set(-0.22, swing * 0.14, 0);
        this.headPivot.rotation.set(0.14, -swing * 0.08, 0);

        leftHip.rotation.set(swing * 0.85, 0, 0);
        leftKnee.rotation.set(Math.max(0, -swing) * 1.15 + 0.12, 0, 0);

        rightHip.rotation.set(opp * 0.85, 0, 0);
        rightKnee.rotation.set(Math.max(0, -opp) * 1.15 + 0.12, 0, 0);

        leftShoulder.rotation.set(opp * 0.82, 0, -0.14);
        leftElbow.rotation.set(-0.85, 0, 0);

        rightShoulder.rotation.set(swing * 0.82, 0, 0.14);
        rightElbow.rotation.set(-0.85, 0, 0);
        break;
      }

      case 'airborne': {
        const ascending = snapshot.vy >= 0;
        this.torsoPivot.rotation.set(ascending ? -0.16 : 0.18, 0, 0);
        this.headPivot.rotation.set(ascending ? -0.12 : 0.15, 0, 0);

        leftHip.rotation.set(ascending ? -0.78 : -0.35, 0, -0.08);
        leftKnee.rotation.set(ascending ? 1.05 : 0.65, 0, 0);
        rightHip.rotation.set(ascending ? 0.52 : -0.12, 0, 0.08);
        rightKnee.rotation.set(ascending ? 0.35 : 0.9, 0, 0);

        leftShoulder.rotation.set(ascending ? -1.45 : -0.65, 0, -0.45);
        leftElbow.rotation.set(-0.6, 0, 0);
        rightShoulder.rotation.set(ascending ? -0.95 : -0.65, 0, 0.45);
        rightElbow.rotation.set(-0.6, 0, 0);
        break;
      }

      case 'slide': {
        this.bodyPivot.position.y = snapshot.y - 0.38;
        this.bodyPivot.rotation.set(0.72, -0.25, this.visualLeanX * 0.5);
        this.torsoPivot.rotation.set(0.28, 0.25, 0);
        this.headPivot.rotation.set(-0.75, 0, 0);

        leftHip.rotation.set(-0.85, 0.2, -0.15);
        leftKnee.rotation.set(0.18, 0, 0);
        rightHip.rotation.set(-0.4, -0.2, 0.2);
        rightKnee.rotation.set(1.35, 0, 0);

        leftShoulder.rotation.set(0.5, 0, -0.55);
        leftElbow.rotation.set(-0.4, 0, 0);
        rightShoulder.rotation.set(-0.55, 0, 0.55);
        rightElbow.rotation.set(-0.7, 0, 0);
        break;
      }

      case 'special': {
        const sideSign = snapshot.wallRunSide === 'left' ? -1 : 1;
        const swing = Math.sin(t * 1.15);
        this.bodyPivot.rotation.set(0, 0, sideSign * -0.46);
        this.torsoPivot.rotation.set(-0.26, swing * 0.16, sideSign * 0.12);
        this.headPivot.rotation.set(0.12, sideSign * 0.18, sideSign * 0.22);

        leftHip.rotation.set(swing * 0.9, 0, 0);
        leftKnee.rotation.set(Math.max(0, -swing) * 1.1 + 0.15, 0, 0);
        rightHip.rotation.set(-swing * 0.9, 0, 0);
        rightKnee.rotation.set(Math.max(0, swing) * 1.1 + 0.15, 0, 0);

        leftShoulder.rotation.set(
          sideSign < 0 ? -0.4 : -swing * 0.7,
          0,
          sideSign < 0 ? -0.95 : -0.2,
        );
        leftElbow.rotation.set(-0.45, 0, 0);
        rightShoulder.rotation.set(sideSign > 0 ? -0.4 : swing * 0.7, 0, sideSign > 0 ? 0.95 : 0.2);
        rightElbow.rotation.set(-0.45, 0, 0);
        break;
      }

      case 'stumble': {
        const wobble = Math.sin(this.poseTimeSec * 24) * 0.35;
        this.bodyPivot.rotation.set(0.12, wobble * 0.5, wobble);
        this.torsoPivot.rotation.set(-0.32, wobble, wobble * 0.6);
        this.dizzyStarsGroup.visible = true;
        this.dizzyStarsGroup.rotation.y = this.poseTimeSec * 6.5;

        leftHip.rotation.set(-0.4 + wobble, 0, -0.2);
        leftKnee.rotation.set(0.65, 0, 0);
        rightHip.rotation.set(0.45 - wobble, 0, 0.2);
        rightKnee.rotation.set(0.55, 0, 0);

        leftShoulder.rotation.set(-1.1 + wobble, 0, -0.85);
        leftElbow.rotation.set(-0.35, 0, 0);
        rightShoulder.rotation.set(-1.1 - wobble, 0, 0.85);
        rightElbow.rotation.set(-0.35, 0, 0);
        break;
      }

      case 'dead': {
        this.bodyPivot.position.y = Math.max(0.22, snapshot.y);
        this.bodyPivot.rotation.set(1.22, 0.28, -0.25);
        this.torsoPivot.rotation.set(0.2, Math.sin(this.poseTimeSec * 12) * 0.14, 0);
        this.headPivot.rotation.set(-0.45, Math.sin(this.poseTimeSec * 6) * 0.35, 0);

        this.dizzyStarsGroup.visible = true;
        this.dizzyStarsGroup.rotation.y = this.poseTimeSec * 5.2;
        this.starMat.color.copy(
          Math.floor(this.poseTimeSec * 4) % 2 === 0 ? this.starColorA : this.starColorB,
        );

        leftHip.rotation.set(-0.3, 0, -0.42);
        leftKnee.rotation.set(0.85, 0, 0);
        rightHip.rotation.set(-0.2, 0, 0.48);
        rightKnee.rotation.set(0.95, 0, 0);

        leftShoulder.rotation.set(-1.7, 0, -0.9);
        leftElbow.rotation.set(-0.3, 0, 0);
        rightShoulder.rotation.set(-1.5, 0, 0.95);
        rightElbow.rotation.set(-0.5, 0, 0);
        break;
      }
    }
  }

  /**
   * Poses expressivas de Skate (M1) com `skateboardGroup` desacoplado de `bodyPivot`:
   * - No chão (`grounded`, incl. `ollieChargeRatio = 0..1`): as 4 rodas ficam **exatamente**
   *   em `localY = 0.000` com shape reto para `-Z`, enquanto o corpo gira em stance lateral (~70°)
   *   com um pé no nose e outro no tail acima da lixa (`y >= SKATE_GRIP_TOP_Y`).
   * - Grind (`isGrinding === true`): prancha gira perpendicular/boardslide sobre o rail.
   * - Manobra aérea (`activeTrick !== null`): rotação da prancha sob os pés + grab.
   */
  private applySkatePose(snapshot: RunnerSnapshot): void {
    const {
      leftHip,
      rightHip,
      leftKnee,
      rightKnee,
      leftShoulder,
      rightShoulder,
      leftElbow,
      rightElbow,
    } = this.limbs;

    const ollieCharge = Math.max(0, Math.min(1, snapshot.ollieChargeRatio));
    const sway = Math.sin(this.poseTimeSec * 7.5) * 0.04;
    const baseY = Math.max(0, snapshot.y);

    // 1. Grind em corrimão: prancha perpendicular/boardslide, braços abertos para equilíbrio.
    if (snapshot.isGrinding) {
      const wobble = Math.sin(this.poseTimeSec * 16) * 0.09;
      this.skateboardGroup.position.set(0, baseY, 0);
      this.skateboardGroup.rotation.set(0, Math.PI * 0.44 + wobble * 0.35, wobble * 0.16);

      const hipFlex = 0.42;
      const kneeFlex = 0.48;
      const abduct = 0.22;
      const yaw = 1.18;
      const fk = computeSkateLegFK(hipFlex, kneeFlex, abduct);
      this.bodyPivot.position.set(
        -fk.footOffsetZ * Math.sin(yaw),
        baseY + SKATE_SOLE_CLEARANCE_Y + fk.drop - (PELVIS_Y + HIP_LOCAL_Y),
        -fk.footOffsetZ * Math.cos(yaw),
      );
      this.bodyPivot.rotation.set(0, yaw, this.visualLeanX * 0.55 + wobble * 0.25);
      this.torsoPivot.rotation.set(-0.2, -0.25, wobble * 0.45);
      this.headPivot.rotation.set(0.14, -0.78, 0);

      leftHip.rotation.set(hipFlex, 0, -abduct);
      leftKnee.rotation.set(-kneeFlex, 0, 0);
      rightHip.rotation.set(hipFlex, 0, abduct);
      rightKnee.rotation.set(-kneeFlex, 0, 0);

      leftShoulder.rotation.set(-0.18 + wobble, 0, -1.28);
      leftElbow.rotation.set(-0.28, 0, 0);
      rightShoulder.rotation.set(0.18 - wobble, 0, 1.28);
      rightElbow.rotation.set(-0.28, 0, 0);
      return;
    }

    // 2. Manobra aérea: rotação da prancha sob os pés + pose de grab.
    if (snapshot.locomotion === 'airborne' && snapshot.activeTrick !== null) {
      const trick = snapshot.activeTrick.toLowerCase();
      const spinPhase = this.poseTimeSec * 11.5;
      let boardRollZ = 0;
      let boardSpinY = 0;
      let boardPitchX = 0.22;

      if (trick.includes('shuv') || trick.includes('360') || trick.includes('spin')) {
        boardSpinY = spinPhase;
        boardPitchX = 0.14;
      } else if (trick.includes('heel')) {
        boardRollZ = -spinPhase;
        boardPitchX = 0.28;
      } else if (trick.includes('grab') || trick.includes('indy') || trick.includes('melon')) {
        boardRollZ = Math.sin(this.poseTimeSec * 6) * 0.28;
        boardPitchX = 0.42;
      } else {
        boardRollZ = spinPhase;
        boardPitchX = 0.25;
      }

      this.skateboardGroup.position.set(0, baseY + 0.04, 0);
      this.skateboardGroup.rotation.set(boardPitchX, boardSpinY, boardRollZ);

      this.bodyPivot.position.set(0, baseY + 0.16, 0);
      this.bodyPivot.rotation.set(0.06, 1.15, this.visualLeanX * 0.5);
      this.torsoPivot.rotation.set(-0.34, 0.18, 0.14);
      this.headPivot.rotation.set(0.22, -0.75, 0);

      leftHip.rotation.set(1.02, 0.12, -0.2);
      leftKnee.rotation.set(-1.38, 0, 0);
      rightHip.rotation.set(0.92, -0.12, 0.22);
      rightKnee.rotation.set(-1.32, 0, 0);

      leftShoulder.rotation.set(-0.95, 0, -0.92);
      leftElbow.rotation.set(-0.45, 0, 0);
      rightShoulder.rotation.set(-0.95, -0.35, 0.28);
      rightElbow.rotation.set(-0.52, 0, 0);
      return;
    }

    // 3. Airborne simples (ollie limpo).
    if (snapshot.locomotion === 'airborne') {
      const pitch = Math.max(-0.28, Math.min(0.42, snapshot.vy * 0.045));
      this.skateboardGroup.position.set(0, baseY + 0.06, 0);
      this.skateboardGroup.rotation.set(pitch, 0, this.visualLeanX * 0.35);

      this.bodyPivot.position.set(0, baseY + 0.12, 0);
      this.bodyPivot.rotation.set(0, 1.18, this.visualLeanX * 0.45);
      this.torsoPivot.rotation.set(-0.22, -0.14, 0);
      this.headPivot.rotation.set(0.16, -0.78, 0);

      leftHip.rotation.set(0.78, 0.08, -0.22);
      leftKnee.rotation.set(-1.16, 0, 0);
      rightHip.rotation.set(0.68, -0.08, 0.22);
      rightKnee.rotation.set(-1.06, 0, 0);

      leftShoulder.rotation.set(-0.72, 0, -0.78);
      leftElbow.rotation.set(-0.55, 0, 0);
      rightShoulder.rotation.set(-0.58, 0, 0.78);
      rightElbow.rotation.set(-0.55, 0, 0);
      return;
    }

    // 4. Slide / powerslide baixo no skate (rodas seguem no solo, nunca abaixo de y = 0).
    if (snapshot.locomotion === 'slide') {
      this.skateboardGroup.position.set(0, baseY, 0);
      this.skateboardGroup.rotation.set(0, Math.PI * 0.34, 0);

      const hipFlex = 0.85;
      const kneeFlex = 0.92;
      const abduct = 0.22;
      const yaw = 1.32;
      const fk = computeSkateLegFK(hipFlex, kneeFlex, abduct);
      this.bodyPivot.position.set(
        -fk.footOffsetZ * Math.sin(yaw),
        baseY + SKATE_SOLE_CLEARANCE_Y + fk.drop - (PELVIS_Y + HIP_LOCAL_Y),
        -fk.footOffsetZ * Math.cos(yaw),
      );
      this.bodyPivot.rotation.set(0, yaw, this.visualLeanX * 0.5);
      this.torsoPivot.rotation.set(-0.34, -0.2, 0.16);
      this.headPivot.rotation.set(0.22, -0.92, 0);

      leftHip.rotation.set(hipFlex, 0, -abduct);
      leftKnee.rotation.set(-kneeFlex, 0, 0);
      rightHip.rotation.set(hipFlex, 0, abduct);
      rightKnee.rotation.set(-kneeFlex, 0, 0);

      leftShoulder.rotation.set(-0.32, 0, -1.05);
      leftElbow.rotation.set(-0.38, 0, 0);
      rightShoulder.rotation.set(0.45, 0, 0.72);
      rightElbow.rotation.set(-0.5, 0, 0);
      return;
    }

    // 5. Base skate + carga de ollie (`ollieChargeRatio = 0..1`).
    // As 4 rodas permanecem firmemente apoiadas em `localY = 0.000` com o deck reto em `-Z`!
    // Joelhos dobram para frente (`+hipFlex`, `-kneeFlex`) com canelas quase verticais, e `bodyPivot`
    // compensa o centro horizontal para que ambos os pés fiquem cravados sobre a lixa!
    this.skateboardGroup.position.set(0, baseY, 0);
    this.skateboardGroup.rotation.set(0, 0, 0);

    const hipFlex = 0.34 + ollieCharge * 0.86; // 0.34 (~20°) em stance -> 1.20 (~69°) agachado
    const kneeFlex = hipFlex + 0.06; // canela fica ~3° da vertical -> sola plana sobre a lixa!
    const abduct = 0.22; // posiciona pés sobre os trucks (±0.25 m)
    const yaw = 1.22; // ~70° stance lateral
    const fk = computeSkateLegFK(hipFlex, kneeFlex, abduct);

    this.bodyPivot.position.set(
      -fk.footOffsetZ * Math.sin(yaw),
      baseY + SKATE_SOLE_CLEARANCE_Y + fk.drop - (PELVIS_Y + HIP_LOCAL_Y),
      -fk.footOffsetZ * Math.cos(yaw),
    );
    this.bodyPivot.rotation.set(0, yaw, this.visualLeanX * 0.65);
    this.torsoPivot.rotation.set(-0.14 - ollieCharge * 0.34, -0.14 + sway, 0);
    this.headPivot.rotation.set(0.12 + ollieCharge * 0.26, -0.82, 0);

    leftHip.rotation.set(hipFlex, 0, -abduct);
    leftKnee.rotation.set(-kneeFlex, 0, 0);
    rightHip.rotation.set(hipFlex, 0, abduct);
    rightKnee.rotation.set(-kneeFlex, 0, 0);

    leftShoulder.rotation.set(-0.18 + ollieCharge * 0.45, 0, -0.78 - sway * 0.4);
    leftElbow.rotation.set(-0.48, 0, 0);
    rightShoulder.rotation.set(0.16 + ollieCharge * 0.4, 0, 0.74 + sway * 0.4);
    rightElbow.rotation.set(-0.48, 0, 0);
  }

  /**
   * Constrói prancha de skate estilizada Hi-Fi Rush (`veh_skateboard`, 800–1.500 tris):
   * - Origem com a base das 4 rodas **exatamente** em `localY = 0.000`!
   * - Shape chanfrado largo (`~0.37 × 1.02 m`) com kicktails, lixa escura índigo,
   *   gráfico saturado embaixo, 2 trucks metálicos e 4 rodas turquesa com calotas amarelas.
   */
  private buildSkateboardGroup(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'veh_skateboard';

    const deckMat = this.surface({
      color: 0xffffff,
      vertexColors: true,
    });
    const truckMat = this.surface({
      color: 0xd0d8e8,
    });
    const wheelMat = this.surface({
      color: 0xffffff,
      vertexColors: true,
    });

    const deckBody = colorizeGeo(createSkateboardDeckGeometry(), ORLA_SKATE_PALETTE.accentMagenta);
    const gripTop = colorizeGeo(createSkateboardGripGeometry(), 0x241d52); // índigo escuro, nunca preto puro!
    gripTop.translate(0, 0.0205, 0);
    const graphicBottom = colorizeGeo(
      createSkateboardGraphicGeometry(),
      ORLA_SKATE_PALETTE.coinYellow,
    );
    graphicBottom.translate(0, -0.02, 0);
    const deckGeo = this.prepGeo(mergeSimple([deckBody, gripTop, graphicBottom]));
    const deckMesh = this.addOutlinedPart(deckGeo, deckMat, group, 'veh_skate_deck', false);
    deckMesh.position.y = SKATE_DECK_CENTER_Y;

    const trucksGeo = this.prepGeo(createSkateboardTrucksGeometry());
    const trucksMesh = new THREE.Mesh(trucksGeo, truckMat);
    trucksMesh.name = 'veh_skate_trucks';
    trucksMesh.position.y = SKATE_TRUCKS_Y;
    trucksMesh.castShadow = false;
    group.add(trucksMesh);

    const wheelsPart = colorizeGeo(
      createSkateboardWheelsGeometry(SKATE_WHEEL_RADIUS, 0.028, 10),
      ORLA_SKATE_PALETTE.wallRunTurquoise,
    );
    const hubsPart = colorizeGeo(
      createSkateboardWheelsGeometry(0.019, 0.032, 8),
      ORLA_SKATE_PALETTE.coinYellow,
    );
    const wheelsGeo = this.prepGeo(mergeSimple([wheelsPart, hubsPart]));
    const wheelsMesh = new THREE.Mesh(wheelsGeo, wheelMat);
    wheelsMesh.name = 'veh_skate_wheels';
    wheelsMesh.position.y = SKATE_WHEEL_CENTER_Y;
    wheelsMesh.castShadow = false;
    group.add(wheelsMesh);

    return group;
  }

  private surface(options: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    const mat = this.maps.apply(
      new THREE.MeshStandardMaterial(options.map ? { ...options, color: 0xf5f4f2 } : options),
      0.13,
    );
    this.surfaces.push(mat);
    return mat;
  }

  private prepGeo<T extends THREE.BufferGeometry>(geo: T): T {
    computeSmoothedNormals(geo);
    this.geometries.push(geo);
    return geo;
  }

  private addOutlinedPart(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    parent: THREE.Object3D,
    name: string,
    castShadow: boolean,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    // Apenas torso + cabeça projetam shadow map; demais formas usam `shadowBlob`.
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    const outline = attachOutlineChild(mesh, this.outlineMaterial);
    outline.name = `${name}_outline`;
    this.outlineMeshes.push(outline);
    parent.add(mesh);
    return mesh;
  }

  private recountGeometryBudget(): void {
    let tris = 0;
    let skateTris = 0;
    let draws = 0;
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        draws += 1;
        const geo = obj.geometry;
        const meshTris = geo.index
          ? geo.index.count / 3
          : (geo.getAttribute('position')?.count ?? 0) / 3;
        tris += meshTris;
      }
    });
    this.skateboardGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const geo = obj.geometry;
        const meshTris = geo.index
          ? geo.index.count / 3
          : (geo.getAttribute('position')?.count ?? 0) / 3;
        skateTris += meshTris;
      }
    });
    this.cachedTriangles = Math.round(tris);
    this.cachedSkateboardTriangles = Math.round(skateTris);
    this.cachedDrawCalls = draws;
  }
}

const SKATE_FK_OUT = { drop: 0, footOffsetZ: 0 };

/**
 * Calcula exatamente (zero-GC) a distância vertical entre o quadril e o canto mais baixo da sola
 * e o deslocamento médio em Z local dos pés após `hip.rotation.set(+hipFlex, 0, -abduct)`
 * (ordem Euler XYZ) e `knee.rotation.set(-kneeFlex, 0, 0)`.
 * Garante que ambos os tênis repousem cravados acima da lixa em qualquer agachamento.
 */
function computeSkateLegFK(
  hipFlex: number,
  kneeFlex: number,
  abduct: number,
): { drop: number; footOffsetZ: number } {
  const ck = Math.cos(-kneeFlex);
  const sk = Math.sin(-kneeFlex);
  const ca = Math.cos(abduct);
  const sa = Math.sin(abduct);
  const ch = Math.cos(hipFlex);
  const sh = Math.sin(hipFlex);

  const y = -SHIN_TO_SOLE_BOTTOM;
  let minY = Infinity;
  // 4 cantos da sola: x = ±0.115, z = -0.255 (bico) ou +0.135 (calcanhar).
  for (let ix = 0; ix < 2; ix += 1) {
    const x = ix === 0 ? -0.115 : 0.115;
    for (let iz = 0; iz < 2; iz += 1) {
      const z = iz === 0 ? -0.255 : 0.135;
      const y1 = y * ck - z * sk;
      const z1 = y * sk + z * ck;
      const y2 = y1 - THIGH_LENGTH;
      const y3 = -x * sa + y2 * ca;
      const y4 = y3 * ch - z1 * sh;
      if (y4 < minY) {
        minY = y4;
      }
    }
  }
  // Centro médio da sola em Z local: (0, -0.425, -0.06).
  const cy = -0.425;
  const cz = -0.06;
  const cy1 = cy * ck - cz * sk;
  const cz1 = cy * sk + cz * ck;
  const cy2 = cy1 - THIGH_LENGTH;
  const cy3 = cy2 * ca;
  const cz4 = cy3 * sh + cz1 * ch;

  SKATE_FK_OUT.drop = -minY;
  SKATE_FK_OUT.footOffsetZ = cz4;
  return SKATE_FK_OUT;
}

/** Aplica escala/rotação/translação e vertex color (com clamp de albedo linear) para merge em 1 draw call. */
function partColor(
  geo: THREE.BufferGeometry,
  hexColor: number,
  tx: number,
  ty: number,
  tz: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.BufferGeometry {
  if (sx !== 1 || sy !== 1 || sz !== 1) {
    geo.scale(sx, sy, sz);
  }
  if (rx !== 0) {
    geo.rotateX(rx);
  }
  if (ry !== 0) {
    geo.rotateY(ry);
  }
  if (rz !== 0) {
    geo.rotateZ(rz);
  }
  if (tx !== 0 || ty !== 0 || tz !== 0) {
    geo.translate(tx, ty, tz);
  }
  return colorizeGeo(geo, hexColor);
}

/** Atribui cor linear uniforme nos vértices de uma `BufferGeometry` para merge em 1 draw call. */
function colorizeGeo(geo: THREE.BufferGeometry, hexColor: number): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  if (nonIdx !== geo) {
    geo.dispose();
  }
  const pos = nonIdx.getAttribute('position');
  const col = albedo(new THREE.Color(hexColor));
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const idx = i * 3;
    colors[idx] = col.r;
    colors[idx + 1] = col.g;
    colors[idx + 2] = col.b;
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return nonIdx;
}

/** Merge simples de `BufferGeometry`s (incl. vertex color opcional) para manter draw calls mínimos. */
function mergeSimple(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  let totalVerts = 0;
  let hasColors = false;
  for (let i = 0; i < normalized.length; i += 1) {
    const geo = normalized[i];
    const pos = geo?.getAttribute('position');
    if (pos) totalVerts += pos.count;
    if (geo?.hasAttribute('color')) hasColors = true;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = hasColors ? new Float32Array(totalVerts * 3) : null;

  let offset = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    const geo = normalized[i];
    if (!geo) continue;
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    const uv = geo.getAttribute('uv');
    const col = geo.getAttribute('color');
    for (let v = 0; v < pos.count; v += 1) {
      const d3 = (offset + v) * 3;
      const d2 = (offset + v) * 2;
      positions[d3] = pos.getX(v);
      positions[d3 + 1] = pos.getY(v);
      positions[d3 + 2] = pos.getZ(v);
      if (norm) {
        normals[d3] = norm.getX(v);
        normals[d3 + 1] = norm.getY(v);
        normals[d3 + 2] = norm.getZ(v);
      }
      if (uv) {
        uvs[d2] = uv.getX(v);
        uvs[d2 + 1] = uv.getY(v);
      }
      if (colors) {
        colors[d3] = col ? col.getX(v) : 1;
        colors[d3 + 1] = col ? col.getY(v) : 1;
        colors[d3 + 2] = col ? col.getZ(v) : 1;
      }
    }
    offset += pos.count;
    if (geo !== parts[i]) {
      geo.dispose();
    }
    parts[i]?.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (colors) {
    merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return merged;
}

/** Cria o contorno 2D arredondado (shape de skate) no plano XY. */
function makeDeckShape(halfW: number, halfL: number): THREE.Shape {
  const shape = new THREE.Shape();
  const r = halfW * 0.96;
  const straight = halfL - r;
  shape.moveTo(-halfW, -straight);
  shape.absarc(0, -straight, r, Math.PI, Math.PI * 2, false);
  shape.lineTo(halfW, straight);
  shape.absarc(0, straight, r, 0, Math.PI, false);
  shape.closePath();
  return shape;
}

/** Aplica curvatura suave de kicktail (nose e tail levantados) ao longo do eixo Z. */
function applyKicktailCurve(geo: THREE.BufferGeometry, flatHalfLen: number): void {
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i += 1) {
    const z = pos.getZ(i);
    const excess = Math.max(0, Math.abs(z) - flatHalfLen);
    if (excess > 0) {
      const lift = excess * excess * 1.15;
      pos.setY(i, pos.getY(i) + lift);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

function createSkateboardDeckGeometry(): THREE.BufferGeometry {
  const shape = makeDeckShape(0.175, 0.5);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.02,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();
  applyKicktailCurve(geo, 0.29);
  return geo;
}

function createSkateboardGripGeometry(): THREE.BufferGeometry {
  const shape = makeDeckShape(0.16, 0.475);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.005,
    bevelEnabled: false,
    curveSegments: 6,
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();
  applyKicktailCurve(geo, 0.29);
  return geo;
}

function createSkateboardGraphicGeometry(): THREE.BufferGeometry {
  const centerStripe = new THREE.BoxGeometry(0.18, 0.006, 0.58);
  const diagA = new THREE.BoxGeometry(0.28, 0.006, 0.08);
  diagA.rotateY(0.45);
  diagA.translate(0, -0.001, -0.14);
  const diagB = new THREE.BoxGeometry(0.28, 0.006, 0.08);
  diagB.rotateY(-0.45);
  diagB.translate(0, -0.001, 0.14);
  return mergeSimple([centerStripe, diagA, diagB]);
}

function createSkateboardTrucksGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const zPositions = [-0.25, 0.25] as const;
  for (let i = 0; i < zPositions.length; i += 1) {
    const z = zPositions[i] ?? 0;
    const baseplate = new THREE.BoxGeometry(0.11, 0.014, 0.11);
    baseplate.translate(0, 0.015, z);
    const hanger = new THREE.BoxGeometry(0.22, 0.026, 0.036);
    hanger.translate(0, -0.008, z);
    const axle = new THREE.CylinderGeometry(0.012, 0.012, 0.34, 6);
    axle.rotateZ(Math.PI / 2);
    axle.translate(0, -0.016, z);
    parts.push(baseplate, hanger, axle);
  }
  return mergeSimple(parts);
}

function createSkateboardWheelsGeometry(
  radius: number,
  width: number,
  radialSegments: number,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const zPositions = [-0.25, 0.25] as const;
  const xPositions = [-0.165, 0.165] as const;
  for (let zi = 0; zi < zPositions.length; zi += 1) {
    const z = zPositions[zi] ?? 0;
    for (let xi = 0; xi < xPositions.length; xi += 1) {
      const x = xPositions[xi] ?? 0;
      const wheel = new THREE.CylinderGeometry(radius, radius, width, radialSegments);
      wheel.rotateZ(Math.PI / 2);
      wheel.translate(x, 0, z);
      parts.push(wheel);
    }
  }
  return mergeSimple(parts);
}
