import * as THREE from 'three';

import type { RunnerSnapshot } from '../core/contracts';
import {
  attachOutlineChild,
  computeSmoothedNormals,
  createOutlineMaterial,
  type OutlineShaderMaterial,
} from '../render/outline-pass';
import {
  createToonMaterial,
  URBAN_PALETTE,
  type ToonShaderMaterial,
} from '../render/toon-material';

const STEPPED_FRAME_INTERVAL_SEC = 1 / 15;

export interface RunnerAvatarOptions {
  /** Inicia animação stepped em ~15 fps (assinatura Hi-Fi Rush). */
  readonly steppedAnimation?: boolean;
  /** Espessura base do contorno inverted hull (padrão `0.028`). */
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
 * - 100% procedural dentro do orçamento (≤8.000 tris incluindo contorno inverted hull).
 * - Visto de costas / 3-4 com jaqueta saturada, mochila com barra beat, fones over-ear
 *   grandes pulsando com `beatPhase`, tênis chunky e cabelo angular com balanço secundário.
 * - Toggle de animação stepped ~15 fps mantendo física/raiz/sombra a 60 fps.
 */
export class RunnerAvatar {
  /** Nó raiz posicionado na pista `(lateralX, 0, 0)` (pés seguem `snapshot.y`). */
  readonly root: THREE.Group;
  /** Sombra blob projetada no solo para leitura de altura de salto. */
  readonly shadowBlob: THREE.Mesh;

  private readonly bodyPivot: THREE.Group;
  private readonly torsoPivot: THREE.Group;
  private readonly headPivot: THREE.Group;
  private readonly hairPivot: THREE.Group;
  private readonly dizzyStarsGroup: THREE.Group;
  private readonly limbs: LimbPair;

  private readonly toonMaterials: ToonShaderMaterial[] = [];
  private readonly outlineMaterial: OutlineShaderMaterial;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly outlineMeshes: THREE.Mesh[] = [];

  private readonly headphoneGlowMat: ToonShaderMaterial;
  private readonly beatBarMat: ToonShaderMaterial;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly jacketMat: ToonShaderMaterial;
  private readonly starMat: ToonShaderMaterial;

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
  private cachedDrawCalls = 0;

  // Reusable scratch colors/values.
  private readonly starColorA = new THREE.Color(URBAN_PALETTE.coinYellow);
  private readonly starColorB = new THREE.Color(URBAN_PALETTE.accentMagenta);

  constructor(options: RunnerAvatarOptions = {}) {
    this.steppedEnabled = options.steppedAnimation ?? true;
    this.lastSnapshotStepped = this.steppedEnabled;

    this.root = new THREE.Group();
    this.root.name = 'char_runner_root';

    // Sombra blob/decal no chão (lida mesmo em presets mínimos).
    const shadowGeo = new THREE.CircleGeometry(0.62, 14);
    shadowGeo.rotateX(-Math.PI / 2);
    this.geometries.push(shadowGeo);
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: URBAN_PALETTE.shadowBlob,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.shadowBlob = new THREE.Mesh(shadowGeo, this.shadowMat);
    this.shadowBlob.name = 'char_runner_shadow_blob';
    this.shadowBlob.position.y = 0.035;
    this.root.add(this.shadowBlob);

    this.bodyPivot = new THREE.Group();
    this.bodyPivot.name = 'char_runner_body_pivot';
    this.root.add(this.bodyPivot);

    // Materiais compartilhados para manter draw calls enxutos.
    this.outlineMaterial = createOutlineMaterial({
      thickness: options.outlineThickness ?? 0.024,
      color: URBAN_PALETTE.outlineInk,
      maxDistanceMeters: 70,
    });

    this.jacketMat = this.trackToon({
      color: URBAN_PALETTE.heroJacket,
      bands: 2,
      rimColor: 0xffd29d,
      rimStrength: 0.58,
      rimPower: 2.3,
    });
    const jacketTrimMat = this.trackToon({
      color: URBAN_PALETTE.heroJacketTrim,
      bands: 2,
      rimColor: 0xffffff,
      rimStrength: 0.5,
      emissiveColor: URBAN_PALETTE.electricCyan,
      emissiveStrength: 0.14,
    });
    const pantsMat = this.trackToon({
      color: URBAN_PALETTE.heroPants,
      bands: 2,
      rimColor: 0x7ae7ff,
      rimStrength: 0.42,
    });
    const skinMat = this.trackToon({
      color: URBAN_PALETTE.heroSkin,
      shadowColor: 0x9b5a7c,
      bands: 2,
      rimColor: 0xfff0dd,
      rimStrength: 0.32,
    });
    const hairMat = this.trackToon({
      color: URBAN_PALETTE.heroHair,
      shadowColor: 0x1e1852,
      bands: 2,
      rimColor: 0x5ae8ff,
      rimStrength: 0.85,
      rimPower: 1.85,
    });
    const hairHighlightMat = this.trackToon({
      color: URBAN_PALETTE.heroHairHighlight,
      bands: 2,
      rimColor: 0xffb3df,
      rimStrength: 0.55,
    });
    const sneakerMat = this.trackToon({
      color: URBAN_PALETTE.heroSneaker,
      bands: 2,
      rimColor: 0xffffff,
      rimStrength: 0.35,
    });
    const sneakerSoleMat = this.trackToon({
      color: URBAN_PALETTE.heroSneakerSole,
      bands: 2,
      rimColor: 0xffd0aa,
      rimStrength: 0.35,
    });
    const headphoneFrameMat = this.trackToon({
      color: URBAN_PALETTE.heroHeadphoneFrame,
      bands: 2,
      rimColor: 0x7ae7ff,
      rimStrength: 0.5,
    });
    this.headphoneGlowMat = this.trackToon({
      color: URBAN_PALETTE.heroHeadphoneGlow,
      bands: 2,
      rimColor: 0xffffff,
      rimStrength: 0.6,
      emissiveColor: URBAN_PALETTE.heroHeadphoneGlow,
      emissiveStrength: 0.45,
    });
    const packMat = this.trackToon({
      color: URBAN_PALETTE.heroBackpack,
      bands: 2,
      rimColor: 0xaafff0,
      rimStrength: 0.5,
    });
    this.beatBarMat = this.trackToon({
      color: URBAN_PALETTE.coinYellow,
      bands: 2,
      emissiveColor: URBAN_PALETTE.coinYellow,
      emissiveStrength: 0.55,
      rimStrength: 0.4,
    });
    this.starMat = this.trackToon({
      color: URBAN_PALETTE.coinYellow,
      bands: 2,
      emissiveColor: URBAN_PALETTE.coinYellow,
      emissiveStrength: 0.7,
      fogEnabled: false,
    });

    // Quadril/pelvis (pivô em y = 0.90m para sola apoiada rente ao chão em y = 0).
    const pelvisPivot = new THREE.Group();
    pelvisPivot.name = 'char_pelvis';
    pelvisPivot.position.y = 0.9;
    this.bodyPivot.add(pelvisPivot);

    const pelvisGeo = this.prepGeo(new THREE.BoxGeometry(0.4, 0.22, 0.26));
    const pelvisMesh = this.addOutlinedPart(pelvisGeo, pantsMat, pelvisPivot, 'char_hips');
    pelvisMesh.position.y = -0.01;

    // Cinto ciano sobreposto ao topo do quadril para leitura de cintura de costas.
    const beltGeo = this.prepGeo(new THREE.BoxGeometry(0.435, 0.075, 0.285));
    const beltMesh = this.addOutlinedPart(beltGeo, jacketTrimMat, pelvisPivot, 'char_belt');
    beltMesh.position.y = 0.08;

    // Torso ancorado baixo (dentro do cinto/pelve) para nunca abrir vão ao inclinar!
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.name = 'char_torso';
    this.torsoPivot.position.y = 0.06;
    pelvisPivot.add(this.torsoPivot);

    // Núcleo interno de cintura (camisa/abdômen) garantindo vedação total em inclinações extremas.
    const waistCoreGeo = this.prepGeo(new THREE.CylinderGeometry(0.185, 0.195, 0.17, 10));
    const waistCoreMesh = new THREE.Mesh(waistCoreGeo, pantsMat);
    waistCoreMesh.name = 'char_waist_core';
    waistCoreMesh.position.y = 0.025;
    waistCoreMesh.scale.set(1, 1, 0.68);
    this.torsoPivot.add(waistCoreMesh);

    // Jaqueta bomber cropped com barra sobreposta ao cinto (local [0.01, 0.50] = pelve [0.07, 0.56]).
    const jacketGeo = this.prepGeo(new THREE.BoxGeometry(0.47, 0.49, 0.3));
    const jacketMesh = this.addOutlinedPart(jacketGeo, this.jacketMat, this.torsoPivot, 'char_jacket');
    jacketMesh.position.y = 0.255;

    // Barra chunky da jaqueta vedando a junção jaqueta-cinto.
    const hemGeo = this.prepGeo(new THREE.BoxGeometry(0.49, 0.065, 0.32));
    const hemMesh = new THREE.Mesh(hemGeo, this.jacketMat);
    hemMesh.name = 'char_jacket_hem';
    hemMesh.position.y = 0.04;
    this.torsoPivot.add(hemMesh);

    // Gola alta ciano elíptica (raio Z < metade da profundidade da jaqueta -> zero z-clipping!).
    const collarGeo = this.prepGeo(new THREE.CylinderGeometry(0.145, 0.165, 0.12, 10));
    const collarMesh = this.addOutlinedPart(collarGeo, jacketTrimMat, this.torsoPivot, 'char_collar');
    collarMesh.position.y = 0.535;
    collarMesh.scale.set(1, 1, 0.8);

    // Pescoço conectando gola e cabeça sem vão.
    const neckGeo = this.prepGeo(new THREE.CylinderGeometry(0.088, 0.098, 0.14, 8));
    const neckMesh = new THREE.Mesh(neckGeo, skinMat);
    neckMesh.name = 'char_neck';
    neckMesh.position.y = 0.58;
    this.torsoPivot.add(neckMesh);

    // Mochila compacta / módulo de som nas costas + barra de batida (ON BEAT visual!).
    const packGeo = this.prepGeo(new THREE.BoxGeometry(0.28, 0.29, 0.15));
    const packMesh = this.addOutlinedPart(packGeo, packMat, this.torsoPivot, 'char_backpack');
    packMesh.position.set(0, 0.27, 0.215);

    const beatBarGeo = this.prepGeo(new THREE.BoxGeometry(0.21, 0.065, 0.036));
    const beatBarMesh = new THREE.Mesh(beatBarGeo, this.beatBarMat);
    beatBarMesh.name = 'char_backpack_beat_bar';
    beatBarMesh.position.set(0, 0.3, 0.296);
    this.torsoPivot.add(beatBarMesh);

    // Faixa horizontal destacada nas costas da jaqueta (z=0.154 à frente da face 0.150 -> zero z-fighting).
    const stripeGeo = this.prepGeo(new THREE.BoxGeometry(0.478, 0.068, 0.024));
    const stripeMesh = new THREE.Mesh(stripeGeo, jacketTrimMat);
    stripeMesh.name = 'char_jacket_stripe';
    stripeMesh.position.set(0, 0.15, 0.154);
    this.torsoPivot.add(stripeMesh);

    // Cabeça oval cartoon + fones over-ear grandes + cabelo esculpido facetado (zero bloco Lego!).
    this.headPivot = new THREE.Group();
    this.headPivot.name = 'char_head';
    this.headPivot.position.set(0, 0.59, 0);
    this.torsoPivot.add(this.headPivot);

    const headGeo = this.prepGeo(new THREE.SphereGeometry(0.185, 12, 9));
    const headMesh = this.addOutlinedPart(headGeo, skinMat, this.headPivot, 'char_skull');
    headMesh.position.set(0, 0.21, 0);
    headMesh.scale.set(0.96, 1.04, 1.0);

    // Arco dos fones over-ear (icônico Hi-Fi Rush) contornando a calota de cabelo.
    const bandGeo = this.prepGeo(new THREE.TorusGeometry(0.222, 0.032, 7, 16, Math.PI));
    const bandMesh = this.addOutlinedPart(bandGeo, headphoneFrameMat, this.headPivot, 'char_hp_band');
    bandMesh.position.set(0, 0.225, 0);
    bandMesh.scale.set(1, 1.1, 1);

    // Conchas grandes pulsantes dos fones nas orelhas.
    const cupGeo = this.prepGeo(new THREE.CylinderGeometry(0.105, 0.105, 0.095, 10));
    cupGeo.rotateZ(Math.PI / 2);
    const glowRingGeo = this.prepGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.03, 10));
    glowRingGeo.rotateZ(Math.PI / 2);

    const leftCup = this.addOutlinedPart(cupGeo, headphoneFrameMat, this.headPivot, 'char_hp_left');
    leftCup.position.set(-0.228, 0.21, 0);
    const leftGlow = new THREE.Mesh(glowRingGeo, this.headphoneGlowMat);
    leftGlow.position.set(-0.276, 0.21, 0);
    this.headPivot.add(leftGlow);

    const rightCup = this.addOutlinedPart(cupGeo, headphoneFrameMat, this.headPivot, 'char_hp_right');
    rightCup.position.set(0.228, 0.21, 0);
    const rightGlow = new THREE.Mesh(glowRingGeo, this.headphoneGlowMat);
    rightGlow.position.set(0.276, 0.21, 0);
    this.headPivot.add(rightGlow);

    // Cabelo estilizado Hi-Fi Rush com pivô central na cabeça para balanço secundário suave.
    this.hairPivot = new THREE.Group();
    this.hairPivot.name = 'char_hair_pivot';
    this.hairPivot.position.set(0, 0.21, 0);
    this.headPivot.add(this.hairPivot);

    // Calota fechada facetada (sem quinas retangulares nem borda aberta no inverted hull).
    const hairDomeGeo = this.prepGeo(new THREE.IcosahedronGeometry(0.205, 1));
    const hairDome = this.addOutlinedPart(hairDomeGeo, hairMat, this.hairPivot, 'char_hair_dome');
    hairDome.position.set(0, 0.075, 0.03);
    hairDome.scale.set(1.02, 0.9, 1.08);

    // Volume posterior cobrindo a nuca com limpeza no close-up traseiro.
    const hairNapeGeo = this.prepGeo(new THREE.IcosahedronGeometry(0.17, 1));
    const hairNape = new THREE.Mesh(hairNapeGeo, hairMat);
    hairNape.name = 'char_hair_nape';
    hairNape.position.set(0, -0.025, 0.095);
    hairNape.scale.set(1.06, 0.85, 0.9);
    this.hairPivot.add(hairNape);

    // Mechas/spikes cônicos integrados à calota (silhueta marcante em 360° e thumbnail 48px).
    const spikeGeoLarge = this.prepGeo(new THREE.ConeGeometry(0.098, 0.31, 5));
    const spikeGeoSmall = this.prepGeo(new THREE.ConeGeometry(0.075, 0.24, 5));

    const spikeCenter = this.addOutlinedPart(
      spikeGeoLarge,
      hairMat,
      this.hairPivot,
      'char_hair_spike_c',
    );
    spikeCenter.position.set(0, 0.14, 0.17);
    spikeCenter.rotation.set(1.05, 0, 0);

    const spikeLeft = this.addOutlinedPart(
      spikeGeoSmall,
      hairMat,
      this.hairPivot,
      'char_hair_spike_l',
    );
    spikeLeft.position.set(-0.115, 0.105, 0.145);
    spikeLeft.rotation.set(0.95, -0.42, 0.36);

    const spikeRight = this.addOutlinedPart(
      spikeGeoSmall,
      hairMat,
      this.hairPivot,
      'char_hair_spike_r',
    );
    spikeRight.position.set(0.115, 0.105, 0.145);
    spikeRight.rotation.set(0.95, 0.42, -0.36);

    const spikeMidLeft = new THREE.Mesh(spikeGeoSmall, hairMat);
    spikeMidLeft.name = 'char_hair_spike_nl';
    spikeMidLeft.position.set(-0.085, 0.01, 0.175);
    spikeMidLeft.rotation.set(1.35, -0.28, 0.22);
    this.hairPivot.add(spikeMidLeft);

    const spikeMidRight = new THREE.Mesh(spikeGeoSmall, hairMat);
    spikeMidRight.name = 'char_hair_spike_nr';
    spikeMidRight.position.set(0.085, 0.01, 0.175);
    spikeMidRight.rotation.set(1.35, 0.28, -0.22);
    this.hairPivot.add(spikeMidRight);

    const spikeTop = this.addOutlinedPart(
      spikeGeoSmall,
      hairHighlightMat,
      this.hairPivot,
      'char_hair_tuft_accent',
    );
    spikeTop.position.set(0.045, 0.225, -0.02);
    spikeTop.rotation.set(0.52, 0.14, -0.24);

    // Estrelas cômicas de queda/tontura (invisíveis fora de stumble/dead).
    this.dizzyStarsGroup = new THREE.Group();
    this.dizzyStarsGroup.name = 'char_dizzy_stars';
    this.dizzyStarsGroup.position.set(0, 0.65, 0);
    this.dizzyStarsGroup.visible = false;
    this.headPivot.add(this.dizzyStarsGroup);

    const starGeo = this.prepGeo(new THREE.OctahedronGeometry(0.085, 0));
    for (let i = 0; i < 3; i += 1) {
      const angle = (i / 3) * Math.PI * 2;
      const star = this.addOutlinedPart(starGeo, this.starMat, this.dizzyStarsGroup, `char_star_${i}`);
      star.position.set(Math.cos(angle) * 0.34, 0, Math.sin(angle) * 0.34);
      star.scale.set(1.2, 0.45, 1.2);
    }

    // Braços articulados com ombros encaixados na jaqueta + esferas de junta (ombro/cotovelo).
    const shoulderJointGeo = this.prepGeo(new THREE.SphereGeometry(0.088, 8, 6));
    const elbowJointGeo = this.prepGeo(new THREE.SphereGeometry(0.068, 8, 6));
    const upperArmGeo = this.prepGeo(new THREE.CylinderGeometry(0.078, 0.068, 0.28, 8));
    const lowerArmGeo = this.prepGeo(new THREE.CylinderGeometry(0.065, 0.056, 0.26, 8));
    const handGeo = this.prepGeo(new THREE.BoxGeometry(0.095, 0.095, 0.108));

    const leftShoulder = new THREE.Group();
    leftShoulder.name = 'char_shoulder_l';
    leftShoulder.position.set(-0.235, 0.415, 0);
    this.torsoPivot.add(leftShoulder);
    this.addOutlinedPart(shoulderJointGeo, this.jacketMat, leftShoulder, 'char_shoulder_ball_l');
    const lUpperArm = this.addOutlinedPart(upperArmGeo, this.jacketMat, leftShoulder, 'char_arm_ul');
    lUpperArm.position.y = -0.14;
    const leftElbow = new THREE.Group();
    leftElbow.position.y = -0.265;
    leftShoulder.add(leftElbow);
    const lElbowBall = new THREE.Mesh(elbowJointGeo, jacketTrimMat);
    lElbowBall.name = 'char_elbow_ball_l';
    leftElbow.add(lElbowBall);
    const lLowerArm = this.addOutlinedPart(lowerArmGeo, jacketTrimMat, leftElbow, 'char_arm_ll');
    lLowerArm.position.y = -0.13;
    const lHand = this.addOutlinedPart(handGeo, skinMat, leftElbow, 'char_hand_l');
    lHand.position.y = -0.265;

    const rightShoulder = new THREE.Group();
    rightShoulder.name = 'char_shoulder_r';
    rightShoulder.position.set(0.235, 0.415, 0);
    this.torsoPivot.add(rightShoulder);
    this.addOutlinedPart(shoulderJointGeo, this.jacketMat, rightShoulder, 'char_shoulder_ball_r');
    const rUpperArm = this.addOutlinedPart(upperArmGeo, this.jacketMat, rightShoulder, 'char_arm_ur');
    rUpperArm.position.y = -0.14;
    const rightElbow = new THREE.Group();
    rightElbow.position.y = -0.265;
    rightShoulder.add(rightElbow);
    const rElbowBall = new THREE.Mesh(elbowJointGeo, jacketTrimMat);
    rElbowBall.name = 'char_elbow_ball_r';
    rightElbow.add(rElbowBall);
    const rLowerArm = this.addOutlinedPart(lowerArmGeo, jacketTrimMat, rightElbow, 'char_arm_lr');
    rLowerArm.position.y = -0.13;
    const rHand = this.addOutlinedPart(handGeo, skinMat, rightElbow, 'char_hand_r');
    rHand.position.y = -0.265;

    // Pernas articuladas com esferas de junta (quadril/joelho) + tornozelheira + tênis chunky.
    const hipJointGeo = this.prepGeo(new THREE.SphereGeometry(0.098, 8, 6));
    const kneeJointGeo = this.prepGeo(new THREE.SphereGeometry(0.085, 8, 6));
    const thighGeo = this.prepGeo(new THREE.CylinderGeometry(0.098, 0.084, 0.36, 8));
    const shinGeo = this.prepGeo(new THREE.CylinderGeometry(0.082, 0.072, 0.34, 8));
    const ankleCuffGeo = this.prepGeo(new THREE.CylinderGeometry(0.092, 0.096, 0.065, 8));
    const shoeUpperGeo = this.prepGeo(new THREE.BoxGeometry(0.21, 0.14, 0.36));
    const shoeSoleGeo = this.prepGeo(new THREE.BoxGeometry(0.23, 0.065, 0.39));

    const leftHip = new THREE.Group();
    leftHip.name = 'char_hip_l';
    leftHip.position.set(-0.115, -0.09, 0);
    pelvisPivot.add(leftHip);
    const lHipBall = new THREE.Mesh(hipJointGeo, pantsMat);
    lHipBall.name = 'char_hip_ball_l';
    leftHip.add(lHipBall);
    const lThigh = this.addOutlinedPart(thighGeo, pantsMat, leftHip, 'char_thigh_l');
    lThigh.position.y = -0.18;
    const leftKnee = new THREE.Group();
    leftKnee.position.y = -0.35;
    leftHip.add(leftKnee);
    const lKneeBall = new THREE.Mesh(kneeJointGeo, pantsMat);
    lKneeBall.name = 'char_knee_ball_l';
    leftKnee.add(lKneeBall);
    const lShin = this.addOutlinedPart(shinGeo, pantsMat, leftKnee, 'char_shin_l');
    lShin.position.y = -0.17;
    const lCuff = new THREE.Mesh(ankleCuffGeo, sneakerMat);
    lCuff.name = 'char_cuff_l';
    lCuff.position.y = -0.305;
    leftKnee.add(lCuff);
    const lShoe = this.addOutlinedPart(shoeUpperGeo, sneakerMat, leftKnee, 'char_shoe_l');
    lShoe.position.set(0, -0.355, -0.06);
    const lSole = this.addOutlinedPart(shoeSoleGeo, sneakerSoleMat, leftKnee, 'char_sole_l');
    lSole.position.set(0, -0.425, -0.06);

    const rightHip = new THREE.Group();
    rightHip.name = 'char_hip_r';
    rightHip.position.set(0.115, -0.09, 0);
    pelvisPivot.add(rightHip);
    const rHipBall = new THREE.Mesh(hipJointGeo, pantsMat);
    rHipBall.name = 'char_hip_ball_r';
    rightHip.add(rHipBall);
    const rThigh = this.addOutlinedPart(thighGeo, pantsMat, rightHip, 'char_thigh_r');
    rThigh.position.y = -0.18;
    const rightKnee = new THREE.Group();
    rightKnee.position.y = -0.35;
    rightHip.add(rightKnee);
    const rKneeBall = new THREE.Mesh(kneeJointGeo, pantsMat);
    rKneeBall.name = 'char_knee_ball_r';
    rightKnee.add(rKneeBall);
    const rShin = this.addOutlinedPart(shinGeo, pantsMat, rightKnee, 'char_shin_r');
    rShin.position.y = -0.17;
    const rCuff = new THREE.Mesh(ankleCuffGeo, sneakerMat);
    rCuff.name = 'char_cuff_r';
    rCuff.position.y = -0.305;
    rightKnee.add(rCuff);
    const rShoe = this.addOutlinedPart(shoeUpperGeo, sneakerMat, rightKnee, 'char_shoe_r');
    rShoe.position.set(0, -0.355, -0.06);
    const rSole = this.addOutlinedPart(shoeSoleGeo, sneakerSoleMat, rightKnee, 'char_sole_r');
    rSole.position.set(0, -0.425, -0.06);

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

    this.recountGeometryBudget();
  }

  /** Ativa/desativa animação stepped ~15 fps (mantém posição/sombra a 60 fps). */
  setSteppedAnimation(enabled: boolean): void {
    this.steppedEnabled = enabled;
    this.stepAccumSec = 0;
  }

  get isSteppedAnimation(): boolean {
    return this.steppedEnabled;
  }

  /** Aplica presets de contorno, halftone e sombra blob sem alocar. */
  applyQualitySettings(
    outlineEnabled: boolean,
    outlineMaxDistanceMeters: number,
    blobShadowEnabled: boolean,
    halftoneEnabled: boolean,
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
    const ht = halftoneEnabled ? 0.14 : 0;
    for (let i = 0; i < this.toonMaterials.length; i += 1) {
      const mat = this.toonMaterials[i];
      if (mat) {
        mat.uniforms.uHalftoneStrength.value = ht;
      }
    }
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
        // Stretch vertical na decolagem!
        this.squashY = 1.24;
        this.squashYVel = 0;
      } else if (
        this.lastLocomotion === 'airborne' &&
        (snapshot.locomotion === 'grounded' || snapshot.locomotion === 'slide')
      ) {
        // Squash na aterrissagem!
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

    // Mola amortecida para squash & stretch.
    const stiffness = 190;
    const damping = 16;
    const force = (1 - this.squashY) * stiffness - this.squashYVel * damping;
    this.squashYVel += force * dt;
    this.squashY += this.squashYVel * dt;
    const clampedSy = Math.max(0.65, Math.min(1.32, this.squashY));
    const invXz = 1 / Math.sqrt(clampedSy);
    this.bodyPivot.scale.set(invXz, clampedSy, invXz);

    // Inclinação lateral suave nas trocas de faixa.
    const targetLean = Math.max(-0.28, Math.min(0.28, -latVel * 0.022));
    this.visualLeanX += (targetLean - this.visualLeanX) * (1 - Math.exp(-14 * dt));

    // Pulso dos fones over-ear e barra da mochila com a batida musical (`beatPhase`).
    const beatPulse = Math.pow(Math.max(0, 1 - snapshot.beatPhase * 2.2), 2);
    this.headphoneGlowMat.uniforms.uEmissiveStrength.value = 0.35 + beatPulse * 0.95;
    this.beatBarMat.uniforms.uEmissiveStrength.value = 0.4 + beatPulse * 1.1;

    // Flash sutil de perigo durante janela de soft stumble.
    if (this.stumbleFlashTime > 0) {
      this.stumbleFlashTime = Math.max(0, this.stumbleFlashTime - dt);
    }
    if (snapshot.isStumbled && snapshot.locomotion !== 'dead') {
      const blink = Math.sin(this.poseTimeSec * 28) * 0.5 + 0.5;
      this.jacketMat.uniforms.uEmissiveColor.value.setHex(URBAN_PALETTE.dangerRed);
      this.jacketMat.uniforms.uEmissiveStrength.value = blink * 0.38;
    } else {
      this.jacketMat.uniforms.uEmissiveStrength.value = 0;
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

  /** Retorna contagem total real de triângulos (malha base + contorno inverted hull). */
  getTriangleCount(): number {
    return this.cachedTriangles;
  }

  /** Estimativa de draw calls emitidos pelo avatar (malha base + outlines). */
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
    this.dizzyStarsGroup.visible = false;
  }

  /** Libera geometrias e materiais próprios. */
  dispose(): void {
    for (let i = 0; i < this.geometries.length; i += 1) {
      this.geometries[i]?.dispose();
    }
    for (let i = 0; i < this.toonMaterials.length; i += 1) {
      this.toonMaterials[i]?.dispose();
    }
    this.outlineMaterial.dispose();
    this.shadowMat.dispose();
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
    this.bodyPivot.rotation.set(0, 0, this.visualLeanX);
    this.torsoPivot.rotation.set(0, 0, 0);
    this.headPivot.rotation.set(0, 0, 0);

    // Aplica balanço secundário no cabelo em todas as poses.
    this.hairPivot.rotation.set(this.hairPitch, this.hairYaw, -this.visualLeanX * 0.6);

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

        // Pose dinâmica de parkour aéreo (uma perna dobrada na frente, outra atrás).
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
        // Power-slide baixo e expressivo!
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
        // Wall-run inclinado em direção à parede!
        const sideSign = snapshot.wallRunSide === 'left' ? -1 : 1;
        const swing = Math.sin(t * 1.15);
        this.bodyPivot.rotation.set(0, 0, sideSign * -0.46);
        this.torsoPivot.rotation.set(-0.26, swing * 0.16, sideSign * 0.12);
        this.headPivot.rotation.set(0.12, sideSign * 0.18, sideSign * 0.22);

        leftHip.rotation.set(swing * 0.9, 0, 0);
        leftKnee.rotation.set(Math.max(0, -swing) * 1.1 + 0.15, 0, 0);
        rightHip.rotation.set(-swing * 0.9, 0, 0);
        rightKnee.rotation.set(Math.max(0, swing) * 1.1 + 0.15, 0, 0);

        // Braço do lado da parede estendido para equilíbrio.
        leftShoulder.rotation.set(sideSign < 0 ? -0.4 : -swing * 0.7, 0, sideSign < 0 ? -0.95 : -0.2);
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
        // Queda cômica exagerada com estrelas girando (zero ragdoll caro!).
        this.bodyPivot.position.y = Math.max(0.22, snapshot.y);
        this.bodyPivot.rotation.set(1.22, 0.28, -0.25);
        this.torsoPivot.rotation.set(0.2, Math.sin(this.poseTimeSec * 12) * 0.14, 0);
        this.headPivot.rotation.set(-0.45, Math.sin(this.poseTimeSec * 6) * 0.35, 0);

        this.dizzyStarsGroup.visible = true;
        this.dizzyStarsGroup.rotation.y = this.poseTimeSec * 5.2;
        this.starMat.uniforms.uBaseColor.value.copy(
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

  private trackToon(options: Parameters<typeof createToonMaterial>[0]): ToonShaderMaterial {
    const mat = createToonMaterial(options);
    this.toonMaterials.push(mat);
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
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    const outline = attachOutlineChild(mesh, this.outlineMaterial);
    outline.name = `${name}_outline`;
    this.outlineMeshes.push(outline);
    parent.add(mesh);
    return mesh;
  }

  private recountGeometryBudget(): void {
    let tris = 0;
    let draws = 0;
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        draws += 1;
        const geo = obj.geometry;
        if (geo.index) {
          tris += geo.index.count / 3;
        } else {
          const pos = geo.getAttribute('position');
          if (pos) {
            tris += pos.count / 3;
          }
        }
      }
    });
    this.cachedTriangles = Math.round(tris);
    this.cachedDrawCalls = draws;
  }
}
