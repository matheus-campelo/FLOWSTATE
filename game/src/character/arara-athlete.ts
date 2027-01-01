import * as T from 'three';
import {
  Finish,
  finishGeometry,
  albedo,
  contactShadow,
  type SurfaceMaps,
} from '../render/surface-maps';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ModalityId } from '../core/contracts';
import type { Athlete } from '../modes/parkour/arara-race';
import { center, clamp } from '../modes/parkour/arara-course';
import type { SkateAthlete } from '../modes/skate/skate-race';
import { REVERT_LINK_WINDOW_SEC, SKATE_TRICKS } from '../modes/skate/skate-tricks';
import type { SnowboardAthlete } from '../modes/snowboard/snowboard-race';
import type { SurfAthlete } from '../modes/surf/surf-race';
import { SLOPE, ink, chalk, sun } from '../render/arara-mesh';
import { SkateRig } from './skate-rig';
import { DROP_S } from '../modes/parkour/m0b-line';
import { SurfSnowRig } from './surf-snow-rig';

export type AthletePose =
  | 'run'
  | 'jump'
  | 'slide'
  | 'vault'
  | 'wall_run'
  | 'wall_kick'
  | 'flip'
  | 'grind'
  | 'roll'
  | 'stumble'
  | 'qte_signature';

const STEPPED_HZ = 15;

// Um ciclo da passada, começando no contato do calcanhar. A perna de
// apoio estende para trás antes de dobrar. A outra recupera com o joelho alto.
const thighArc = [0.56, 0.22, -0.39, -0.78, -0.56, 0.13, 1.06, 1.23, 0.56];
const shinArc = [-0.46, -0.68, -0.39, -0.73, -1.35, -1.98, -1.86, -1.07, -0.46];
const footArc = [-0.09, 0.39, -0.05, -0.24, -0.17, -0.08, -0.18, -0.11, -0.09];
const armArc = [-1.21, -1.05, -0.46, 0.45, 1.23, 1.13, 0.47, -0.65, -1.21];
const forearmArc = [0.74, 0.81, 1.2, 1.57, 1.42, 1.32, 1.54, 1.12, 0.74];

function strideAngle(arc: readonly number[], phase: number): number {
  const t = (phase + 8) % 8;
  const i = Math.floor(t);
  return arc[i]! + (arc[i + 1]! - arc[i]!) * (t - i);
}

// Perfil chanfrado, com costas planas e frente ligeiramente mais estreita.
// A costura segue a mesma silhueta da bolsa. Não há material extra no rig.
function packPanel(): T.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const corners = [-0.7, 1, 0.7, 1, 1, 0.69, 1, -0.7, 0.74, -1, -0.74, -1, -1, -0.7, -1, 0.69];
  for (let ring = 0; ring < 3; ring++) {
    const scale = ring === 2 ? 0.81 : 1;
    const depth = ring === 2 ? 0.5 : ring === 1 ? 0.24 : -0.5;
    for (let i = 0; i < 8; i++) {
      positions.push(corners[i * 2]! * scale, corners[i * 2 + 1]! * scale, depth);
      const a = i + ring * 8, b = ((i + 1) % 8) + ring * 8;
      if (ring < 2) indices.push(a, a + 8, b, b, a + 8, b + 8);
      if (i > 0 && i < 7) {
        if (!ring) indices.push(0, a, b);
        if (ring === 2) indices.push(16, b, a);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Escultura de cada segmento em coordenadas locais. Soldar por articulação
// para que cabelo, costuras e equipamento não exijam chamadas individuais.
class Part {
  shapes: T.BufferGeometry[] = [];
  shape(
    geo: T.BufferGeometry,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    rz = 0,
  ) {
    geo.scale(w, h, d).rotateX(rx).rotateZ(rz).translate(x, y, z);
    const finish =
      c === sun
        ? Finish.Lamp
        : c === ink
          ? Finish.Metal
          : c === mint || c === lime || c === 0x008e93
            ? Finish.Enamel
            : Finish.Fabric;
    finishGeometry(geo, finish);
    const tint = albedo(new T.Color(c));
    const colors = new Float32Array(geo.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    this.shapes.push(geo);
  }
  oval(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    rz = 0,
  ) {
    this.shape(
      new T.SphereGeometry(1, w < 0.12 ? 6 : 8, w < 0.12 ? 4 : 6),
      c,
      x,
      y,
      z,
      w,
      h,
      d,
      rx,
      rz,
    );
  }
  sleeve(
    c: number,
    x: number,
    y: number,
    z: number,
    top: number,
    bottom: number,
    len: number,
    rx = 0,
    rz = 0,
  ) {
    this.shape(
      new T.CylinderGeometry(top, bottom, len, top < 0.01 ? 6 : 8),
      c,
      x,
      y,
      z,
      1,
      1,
      1,
      rx,
      rz,
    );
  }
}

const hero = 0xff5116,
  mint = 0x00d6c2,
  purple = 0x8e2cbc,
  lime = 0xd5fc24;
const dark = 0x141834;

export class AraraAthlete {
  readonly root = new T.Group();
  readonly hips = new T.Group();
  private readonly material: T.MeshStandardMaterial;
  private readonly line = new T.ShaderMaterial({
    side: T.BackSide,
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      void main(){
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 p=modelViewMatrix*vec4(transformed,1.);
        p.xyz+=normalize(normalMatrix*objectNormal)*.009;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      void main(){
        gl_FragColor=vec4(.017,.014,.049,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  private readonly torso: T.Bone;
  private readonly head: T.Bone;
  private readonly legs: T.Bone[] = [];
  private readonly calves: T.Bone[] = [];
  private readonly shoes: T.Bone[] = [];
  private readonly arms: T.Bone[] = [];
  private readonly forearms: T.Bone[] = [];
  private readonly tails: T.Group[] = [];
  private readonly bones: T.Bone[] = [];
  private readonly outlineSources: { geo: T.BufferGeometry; bone: T.Bone; boneIndex: number }[] = [];
  private readonly outlineMesh: T.SkinnedMesh;
  private readonly skeleton: T.Skeleton;
  private readonly skateRig: SkateRig;
  private readonly surfSnowRig: SurfSnowRig;
  private readonly geometries: T.BufferGeometry[] = [];
  private readonly meshes: T.Mesh[] = [];
  private readonly soleNormal = new T.Vector3();
  private readonly hipNormal = new T.Vector3();
  private readonly inverseRotation = new T.Quaternion();
  private readonly grip = new T.Vector3();
  private readonly armStart = new T.Quaternion();
  private modality: ModalityId = 'parkour';
  private stepped = true;
  private outlineEnabled = true;
  private beatPulse = 0.35;
  private steppedBucket = -1;
  private steppedDistance = 0;
  private steppedTime = 0;
  private prevAthleteTime = -1;
  private triangleCount = 0;
  readonly shadow = new T.Mesh(new T.CircleGeometry(1, 20), contactShadow());

  private join(parent: T.Object3D, part: Part, x = 0, y = 0, z = 0, withOutline = true): T.Bone {
    const bone = new T.Bone();
    bone.position.set(x, y, z);
    parent.add(bone);
    const g = mergeGeometries(part.shapes);
    for (const shape of part.shapes) shape.dispose();
    this.geometries.push(g);
    const mesh = new T.Mesh(g, this.material);
    mesh.castShadow = withOutline;
    mesh.receiveShadow = true;
    bone.add(mesh);
    this.meshes.push(mesh);
    if (withOutline) {
      const boneIndex = this.bones.length;
      this.bones.push(bone);
      this.outlineSources.push({ geo: g, bone, boneIndex });
    }
    return bone;
  }

  private addTail(parent: T.Object3D, part: Part, x: number, y: number, z: number): T.Group {
    const group = new T.Group();
    group.position.set(x, y, z);
    parent.add(group);
    const g = mergeGeometries(part.shapes);
    for (const shape of part.shapes) shape.dispose();
    this.geometries.push(g);
    const mesh = new T.Mesh(g, this.material);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
    this.meshes.push(mesh);
    return group;
  }

  constructor(
    maps: SurfaceMaps,
    readonly rival = false,
  ) {
    this.material = maps.apply(
      new T.MeshStandardMaterial({ vertexColors: true, transparent: rival }),
      0.13,
      !rival,
    );
    this.root.add(this.hips);
    const shirt = rival ? purple : hero,
      pants = rival ? 0x59238b : 0x252e53,
      skin = rival ? 0xa74d31 : 0xfca160;
    const accent = rival ? lime : mint;

    // Torso & pelvis: overlap contínuo entre calça, barra e jaqueta para eliminar fresta nas costas.
    const p = new Part();
    p.oval(pants, 0, 0.012, 0, 0.222, 0.185, 0.166);
    p.sleeve(pants, 0, 0.085, 0, 0.194, 0.214, 0.095);
    p.sleeve(skin, 0, 0.34, 0, 0.155, 0.135, 0.22);
    p.oval(shirt, 0, 0.397, 0, 0.254, 0.248, 0.164);
    p.sleeve(shirt, 0, 0.285, 0, 0.232, 0.186, rival ? 0.31 : 0.42);
    p.sleeve(skin, 0, 0.611, 0, 0.098, 0.114, 0.22);
    p.sleeve(accent, 0, 0.105, 0, 0.192, 0.204, 0.056);
    if (!rival) {
      p.sleeve(chalk, 0, 0.122, 0, 0.202, 0.218, 0.075);
      p.sleeve(hero, 0, 0.185, 0, 0.178, 0.238, 0.13);
      p.oval(0xd43117, 0, 0.56, 0.067, 0.267, 0.112, 0.205, 0.38);
      p.oval(0xfc721e, 0, 0.581, 0.07, 0.268, 0.086, 0.211, 0.38);
      // Mochila com tampa, faixa refletora, zíper e presilhas.
      p.shape(packPanel(), 0x003e61, 0, 0.372, 0.209, 0.202, 0.207, 0.179);
      p.shape(packPanel(), 0x00aaab, 0, 0.376, 0.226, 0.19, 0.188, 0.176);
      p.shape(packPanel(), 0x005575, 0, 0.435, 0.302, 0.184, 0.091, 0.05);
      p.shape(packPanel(), mint, 0, 0.449, 0.31, 0.184, 0.089, 0.069);
      p.shape(packPanel(), 0x00a597, 0, 0.277, 0.304, 0.149, 0.058, 0.049);
      p.shape(new T.BoxGeometry(), sun, 0, 0.44, 0.347, 0.158, 0.037, 0.012);
      for (const k of [-1, 1]) {
        p.shape(new T.BoxGeometry(), 0x023755, k * 0.112, 0.324, 0.325, 0.029, 0.098, 0.025);
        p.shape(new T.BoxGeometry(), 0xffa11b, k * 0.112, 0.339, 0.341, 0.034, 0.024, 0.009);
        p.shape(new T.BoxGeometry(), 0x007a78, k * 0.17, 0.492, 0.123, 0.058, 0.209, 0.094, -0.6, k * 0.48);
        p.shape(new T.BoxGeometry(), hero, k * 0.199, 0.18, 0.091, 0.108, 0.224, 0.116, -0.53, k * 0.25);
      }
    } else {
      p.oval(lime, 0, 0.416, 0.172, 0.228, 0.044, 0.042, 0, 0.6);
      p.oval(purple, 0, 0.525, 0.099, 0.15, 0.1, 0.044);
    }
    this.torso = this.join(this.hips, p);

    const head = new Part();
    head.oval(skin, 0, 0.128, -0.026, 0.163, 0.196, 0.175);
    head.oval(skin, 0, 0.099, -0.194, 0.035, 0.033, 0.035);
    head.oval(dark, 0, 0.203, 0.017, 0.208, 0.194, 0.216);
    for (const k of [-1, 1]) {
      head.oval(skin, k * 0.157, 0.116, 0, 0.039, 0.053, 0.034);
      head.oval(dark, k * 0.071, 0.112, -0.18, 0.02, 0.032, 0.012);
      if (!rival) {
        head.oval(ink, k * 0.18, 0.125, 0, 0.064, 0.114, 0.11);
        head.oval(0xffcf00, k * 0.216, 0.133, 0, 0.06, 0.105, 0.105);
        head.oval(sun, k * 0.259, 0.13, 0, 0.022, 0.069, 0.072);
      }
    }
    if (rival) {
      head.oval(lime, 0, 0.3, 0.179, 0.115, 0.092, 0.082);
      head.oval(0x31203d, 0, 0.29, 0.147, 0.16, 0.133, 0.14);
    } else {
      head.shape(new T.TorusGeometry(1, 0.107, 4, 10, Math.PI), 0xffbd0f,
        0, 0.137, -0.015, 0.215, 0.273, 0.42, -0.02);
      for (const k of [-1, 1]) {
        head.sleeve(0x334077, k * 0.146, 0.317, 0.112, 0.002, 0.067, 0.346, 1.16, -k * 0.92);
        head.sleeve(0x161636, k * 0.076, 0.339, 0.162, 0.002, 0.063, 0.268, 0.85, k * 0.97);
      }
      for (let i = 0; i < 13; i++) {
        head.sleeve(
          i % 3 === 0 ? 0x30315e : dark,
          0.133 * Math.cos(i * 2.4),
          0.24 + 0.09 * Math.sin(2.4 * i),
          0.108 + 0.032 * (i % 2),
          0.005,
          0.105,
          0.315,
          1.02 + (i % 4) * 0.22,
          Math.cos(i) * 0.7,
        );
      }
    }
    this.head = this.join(this.torso, head, 0, 0.618, -0.035);

    for (const k of [-1, 1]) {
      const thigh = new Part();
      thigh.sleeve(pants, 0, -0.209, 0, 0.129, 0.084, 0.424);
      thigh.oval(pants, 0, -0.12, 0, 0.128, 0.203, 0.139);
      thigh.sleeve(rival ? lime : 0x343f67, 0, -0.282, 0, 0.112, 0.099, 0.059, 0, 0.24 * k);
      thigh.oval(pants, 0, -0.419, 0, 0.094, 0.108, 0.101);
      const leg = this.join(this.hips, thigh, k * 0.115);
      this.legs.push(leg);

      const shin = new Part();
      shin.sleeve(pants, 0, -0.163, 0, 0.098, 0.067, 0.34);
      shin.oval(pants, 0, -0.135, 0.016, 0.095, 0.154, 0.096);
      shin.sleeve(rival ? skin : chalk, 0, -0.361, 0, 0.068, 0.065, 0.126);
      shin.sleeve(ink, 0, -0.316, 0, 0.083, 0.079, 0.046);
      const calf = this.join(leg, shin, 0, -0.418);
      this.calves.push(calf);

      const shoe = new Part();
      shoe.oval(rival ? lime : chalk, 0, 0, -0.064, 0.103, 0.096, 0.215, 0.17);
      shoe.oval(ink, 0, -0.064, -0.054, 0.11, 0.057, 0.224);
      shoe.oval(rival ? purple : chalk, 0, -0.086, -0.056, 0.11, 0.036, 0.226);
      if (!rival) {
        shoe.oval(ink, 0, -0.113, -0.056, 0.104, 0.03, 0.22);
        for (let stripe = 0; stripe < 3; stripe++) {
          const band = new T.BoxGeometry();
          band.scale(0.126, 0.014, 0.034).rotateY((stripe % 2 ? 1 : -1) * 0.56);
          shoe.shape(band, hero, 0, -0.142, -0.125 + stripe * 0.069, 1, 1, 1);
        }
        shoe.shape(new T.BoxGeometry(), 0xff8613, k * 0.097, 0.004, -0.046, 0.012, 0.035, 0.154, 0.48);
      }
      shoe.oval(rival ? lime : hero, 0, 0.011, 0.092, 0.098, 0.073, 0.047);
      if (rival) shoe.oval(chalk, 0, -0.12, -0.11, 0.081, 0.02, 0.093);
      this.shoes.push(this.join(calf, shoe, 0, -0.408));

      const sleeve = new Part();
      sleeve.oval(rival ? skin : shirt, 0, -0.118, 0, 0.112, 0.19, 0.127);
      sleeve.sleeve(rival ? skin : shirt, 0, -0.198, 0, 0.087, 0.079, 0.23);
      sleeve.sleeve(accent, 0, -0.265, 0, 0.106, 0.096, rival ? 0.042 : 0.097);
      if (!rival) sleeve.sleeve(0x05616f, 0, -0.209, 0, 0.104, 0.108, 0.024, 0.1);
      const arm = this.join(this.torso, sleeve, k * 0.265, 0.491, 0);
      this.arms.push(arm);

      const forearm = new Part();
      forearm.oval(skin, 0, -0.108, 0, 0.072, 0.17, 0.071);
      forearm.sleeve(ink, 0, -0.236, 0, 0.061, 0.063, 0.073);
      forearm.oval(skin, 0, -0.314, 0, 0.063, 0.091, 0.071);
      forearm.oval(skin, -k * 0.052, -0.29, -0.037, 0.028, 0.058, 0.029);
      this.forearms.push(this.join(arm, forearm, 0, -0.316));

      // Fitas da mochila / tranças com caimento natural em S voltado para baixo/trás.
      const tail = new Part();
      if (rival) {
        for (let j = 0; j < 7; j++) {
          tail.oval(
            j === 5 ? sun : 0x321d39,
            0,
            -j * 0.072,
            0.03 * Math.sin(j * 0.9) + j * 0.012,
            0.052 - j * 0.003,
            0.07,
            0.054,
          );
        }
        this.tails.push(this.addTail(this.head, tail, k * 0.066, 0.334, 0.198));
      } else {
        // Fita contínua e curva (rx < 0 inclina -Y para +Z sem vãos) presa na base da mochila.
        tail.shape(
          new T.BoxGeometry(),
          mint,
          0,
          -0.054,
          0.011,
          0.038,
          0.11,
          0.015,
          -0.2,
          k * 0.04,
        );
        tail.shape(
          new T.BoxGeometry(),
          0x008e93,
          k * 0.004,
          -0.151,
          0.044,
          0.042,
          0.11,
          0.014,
          -0.45,
          k * 0.08,
        );
        tail.shape(
          new T.BoxGeometry(),
          mint,
          k * 0.012,
          -0.232,
          0.098,
          0.046,
          0.1,
          0.012,
          -0.72,
          k * 0.1,
        );
        this.tails.push(this.addTail(this.torso, tail, k * 0.118, 0.247, 0.258));
      }
    }

    this.forearms[0]!.name = 'forearm-left';
    this.forearms[1]!.name = 'forearm-right';
    this.shoes[0]!.name = 'ankle-left';
    this.shoes[1]!.name = 'ankle-right';

    // Consolida todos os contornos inverted-hull numa única SkinnedMesh (1 DC para todo o contorno).
    this.root.updateMatrixWorld(true);
    const outlineParts: T.BufferGeometry[] = [];
    for (let i = 0; i < this.outlineSources.length; i++) {
      const src = this.outlineSources[i]!;
      const clone = src.geo.clone();
      clone.applyMatrix4(src.bone.matrixWorld);
      clone.deleteAttribute('color');
      clone.deleteAttribute('uv');
      clone.deleteAttribute('uv1');
      const vCount = clone.getAttribute('position').count;
      const skinIdx = new Uint16Array(vCount * 4);
      const skinWgt = new Float32Array(vCount * 4);
      for (let v = 0; v < vCount; v++) {
        skinIdx[v * 4] = src.boneIndex;
        skinWgt[v * 4] = 1;
      }
      clone.setAttribute('skinIndex', new T.BufferAttribute(skinIdx, 4));
      clone.setAttribute('skinWeight', new T.BufferAttribute(skinWgt, 4));
      outlineParts.push(clone);
    }
    const mergedOutline = mergeGeometries(outlineParts);
    for (const part of outlineParts) part.dispose();
    this.geometries.push(mergedOutline);
    this.skeleton = new T.Skeleton(this.bones);
    this.outlineMesh = new T.SkinnedMesh(mergedOutline, this.line);
    this.outlineMesh.frustumCulled = false;
    this.outlineMesh.castShadow = false;
    this.outlineMesh.receiveShadow = false;
    this.hips.add(this.outlineMesh);
    this.outlineMesh.bind(this.skeleton);
    this.meshes.push(this.outlineMesh);

    this.shadow.rotation.x = -Math.PI / 2 - Math.atan(SLOPE);

    this.skateRig = new SkateRig(maps);
    this.skateRig.attachTo(this.root);
    this.skateRig.setVisible(false);

    this.surfSnowRig = new SurfSnowRig(maps);
    this.surfSnowRig.attachTo(this.root);
    this.surfSnowRig.setMode('none');

    let tris = 0;
    for (let i = 0; i < this.geometries.length; i++) {
      const g = this.geometries[i]!;
      tris += g.index ? g.index.count / 3 : g.getAttribute('position').count / 3;
    }
    this.triangleCount = Math.round(tris);
  }

  setModality(modality: ModalityId): void {
    this.modality = modality;
    this.skateRig.setVisible(modality === 'skate');
    if (modality === 'surf') {
      this.surfSnowRig.setMode('surf');
    } else if (modality === 'snowboard') {
      this.surfSnowRig.setMode('snowboard');
    } else {
      this.surfSnowRig.setMode('none');
    }
  }

  getModality(): ModalityId {
    return this.modality;
  }

  getSkateRig(): SkateRig {
    return this.skateRig;
  }

  getSurfSnowRig(): SurfSnowRig {
    return this.surfSnowRig;
  }

  setSteppedAnimation(enabled: boolean): void {
    if (this.stepped === enabled) return;
    this.stepped = enabled;
    this.steppedBucket = -1;
  }

  isSteppedAnimation(): boolean {
    return this.stepped;
  }

  setOutlineEnabled(enabled: boolean): void {
    this.outlineEnabled = enabled;
    this.outlineMesh.visible = enabled;
    this.skateRig.setOutlineEnabled(enabled);
    this.surfSnowRig.setOutlineEnabled(enabled);
  }

  isOutlineEnabled(): boolean {
    return this.outlineEnabled;
  }

  setBeatPulse(amount: number): void {
    this.beatPulse = clamp(amount, 0, 1);
    if (!this.rival) {
      this.material.emissiveIntensity = 1.55 + this.beatPulse * 1.95;
    }
    this.skateRig.setBeatPulse(this.beatPulse);
    this.surfSnowRig.setBeatPulse(this.beatPulse);
  }

  getTriangleCount(): number {
    return (
      this.triangleCount +
      (this.modality === 'skate'
        ? this.skateRig.getTriangleCount()
        : this.modality === 'surf' || this.modality === 'snowboard'
          ? this.surfSnowRig.getTriangleCount()
          : 0)
    );
  }

  getDrawCallCount(): number {
    // 12 malhas de corpo + 2 fitas + 1 SkinnedMesh de contorno + Rig ativo (<= 2 DC quando ativo).
    return (
      14 +
      (this.outlineMesh.visible ? 1 : 0) +
      (this.modality === 'skate'
        ? this.skateRig.getDrawCallCount()
        : this.modality === 'surf' || this.modality === 'snowboard'
          ? this.surfSnowRig.getDrawCallCount()
          : 0)
    );
  }

  private resolvePose(a: Athlete, explicitPose?: AthletePose): AthletePose {
    if (explicitPose) return explicitPose;
    if (a.motion === 'wall') return 'wall_run';
    if (a.motion === 'vault') return 'vault';
    if (a.motion === 'grind' || a.motion === 'zip') return 'grind';
    if (a.motion === 'slide') return 'slide';
    if (a.motion === 'jump') return 'jump';
    if (a.motion === 'fall' || a.stumble > 0.15) return 'stumble';
    return 'run';
  }

  pose(
    a: Athlete, s: number, fade: number, outline = this.outlineEnabled,
    explicitPose?: AthletePose, actionStart = 0, spinDirection = 1,
  ) {
    // Reset de balde ao reiniciar corrida.
    if (a.time < this.prevAthleteTime) {
      this.steppedBucket = -1;
    }
    this.prevAthleteTime = a.time;

    let poseTime = a.time;
    let poseDist = a.distance;
    if (this.stepped) {
      const bucket = Math.floor(a.time * STEPPED_HZ);
      if (bucket !== this.steppedBucket) {
        this.steppedBucket = bucket;
        this.steppedTime = bucket / STEPPED_HZ;
        this.steppedDistance = Math.max(0, a.distance - a.speed * (a.time - this.steppedTime));
      }
      poseTime = this.steppedTime;
      poseDist = this.steppedDistance;
    }

    const activePose = this.resolvePose(a, explicitPose);
    const cycle = poseDist * 0.97;
    const phase = cycle * (4 / Math.PI);
    const actionTime = Math.max(0, poseTime - actionStart);
    const wall = activePose === 'wall_run';
    const wallKick = activePose === 'wall_kick';
    const air = activePose === 'jump';
    const vault = activePose === 'vault';
    const along = a.local - a.vaultCenterS;
    const contact = vault ? T.MathUtils.smoothstep(along, -1.7, -1.39)
      * (1 - T.MathUtils.smoothstep(along, 1.06, 3.35)) : 0;
    const plant = vault ? 1 - T.MathUtils.smoothstep(Math.abs(along), 1.1, 1.54) : 0;
    const flip = activePose === 'flip';
    const cable = activePose === 'grind' && a.motion === 'zip';
    const grind = activePose === 'grind' && !cable;
    const roll = activePose === 'roll';
    const stumble = activePose === 'stumble';
    const qteSig = activePose === 'qte_signature';
    const sliding = activePose === 'slide';

    this.material.opacity = fade;
    this.outlineMesh.visible = this.outlineEnabled && outline && fade > 0.9;

    // Posição raiz e sombra sempre suaves a 60 Hz.
    const road = center(s);
    const x = road + a.x;
    const y = a.y - s * SLOPE;
    this.root.position.set(x, y, -s);
    const facing = grind || cable || vault
      ? Math.atan(center(s + 0.5) - center(s - 0.5))
      : Math.atan((center(s + 2) - road) / 2 + a.vx / Math.max(1, a.speed));
    this.root.rotation.y = -facing;

    const speedNorm = clamp((a.speed - 12) / 14, 0, 1);
    const lean = wall
      ? 0.94
      : wallKick
        ? -0.52
        : grind
          ? clamp(-a.vx * 0.06, -0.35, 0.35)
          : clamp(-a.vx * 0.045, -0.42, 0.42);

    let hipY = 0.919 - 0.036 * Math.cos(cycle * 2 - Math.PI * 0.5) - 0.21 * a.impact;
    let hipRx = 0;
    let hipRy = -0.152 * Math.cos(cycle);
    const hipRz = sliding || grind || cable || roll || vault ? 0 : lean;
    if (sliding) {
      // Perna estendida, outra recolhida. O peito e a bolsa passam
      // pela abertura de 1,25 m e o braço de trás amortece o apoio.
      hipY = 0.257;
      hipRx = 0.46;
      hipRy = 0.52;
    } else if (vault) {
      // O tronco atravessa a claraboia a uma altura determinada pelo vidro.
      // O arco da simulação continua livre para o impulso opcional de saída.
      const push = T.MathUtils.smoothstep(along, -1.7, -1.39);
      const exit = T.MathUtils.smoothstep(along, 0.6, 3.6);
      hipY = 0.96 + 0.42 * push * (1 - exit) - a.y;
      hipRx = 0;
      hipRy = 0;
    } else if (flip) {
      hipY = 0.94;
      hipRx = -0.18;
      hipRy = spinDirection * Math.PI * 2 * clamp(actionTime / 0.38, 0, 1);
    } else if (roll) {
      hipRx = -Math.PI * 2 * clamp(actionTime / 0.32, 0, 1);
      const shoulder = Math.max(0, -Math.cos(hipRx - 1.19));
      hipY = 0.69 - 0.32 * Math.cos(hipRx - 1.19) + 0.12 * shoulder ** 4;
      hipRy = 0.08;
    } else if (cable) {
      hipY = -0.142;
      hipRy = 0.02;
    } else if (grind) {
      hipY = 0.86 + 0.02 * Math.sin(poseTime * 10);
      hipRy = 1.27;
    } else if (qteSig) {
      hipY = 0.96;
      hipRx = -0.18;
      hipRy = 0.28;
    } else if (stumble) {
      hipY = 0.872;
      hipRx = 0.22;
      hipRy = Math.sin(poseTime * 16) * 0.32;
    }

    this.hips.position.set(wall ? -0.38 : 0, hipY, 0);
    this.hips.rotation.set(hipRx, hipRy, hipRz);

    let torsoRx = air ? -0.39 : -0.56 - 0.111 * speedNorm - a.impact * 0.33;
    let torsoRy = Math.cos(cycle) * 0.48;
    const torsoRz = vault ? -a.vaultSide * 0.93 * contact
      : cable || sliding ? 0 : -lean * 0.23;
    if (sliding) {
      torsoRx = 0.36;
      torsoRy = -0.56;
    } else if (cable) {
      torsoRx = -0.05;
      torsoRy = 0;
    } else if (vault) {
      torsoRx = -0.52 - 0.45 * contact;
      torsoRy = 0;
    } else if (wallKick) {
      torsoRx = -0.45;
      torsoRy = -0.48;
    } else if (flip || roll) {
      torsoRx = roll ? -1.18 : -0.54;
      torsoRy = 0;
    } else if (grind) {
      torsoRx = -0.42;
      torsoRy = -0.73;
    } else if (stumble) {
      torsoRx = 0.32;
      torsoRy = Math.sin(poseTime * 18) * 0.38;
    } else if (qteSig) {
      torsoRx = -0.22;
      torsoRy = 0.24;
    }
    this.torso.rotation.set(torsoRx, torsoRy, torsoRz);

    const headRx =
      sliding ? -0.57 : cable ? -0.25 : flip || roll ? -0.65 : stumble ? -0.35 : qteSig ? -0.16 : 0.27;
    this.head.rotation.set(vault ? 0.52 : headRx, -torsoRy * 0.55 - facing * 0.25,
      vault ? a.vaultSide * 0.31 * contact : -lean * 0.33);

    for (let i = 0; i < 2; i++) {
      const k = i * 2 - 1;
      const step = phase + i * 4;
      let legRx = strideAngle(thighArc, step) + a.impact * 0.53;
      let legRz = wall ? 0.4 * k : k * 0.092;
      let calfRx = strideAngle(shinArc, step) - a.impact;
      let shoeRx = strideAngle(footArc, step);
      let armRx = strideAngle(armArc, step);
      let armRz = k * (0.34 + Math.max(0, -armRx) * 0.23);
      let forearmRx = strideAngle(forearmArc, step);

      if (sliding) {
        legRx = i === 0 ? 1.213 : 1.87;
        legRz = k * 0.16;
        calfRx = i === 0 ? -0.25 : -1.87;
        shoeRx = i === 0 ? -0.34 : -0.51;
        armRx = i === 0 ? -1.56 : 0.01;
        armRz = k * (i === 0 ? 0.37 : 0.81);
        forearmRx = i === 0 ? 0.28 : 0.57;
      } else if (cable) {
        legRx = i === 0 ? 1.36 : 0.81;
        calfRx = i === 0 ? -1.58 : -1.31;
        shoeRx = 0.23;
        armRx = -0.05 + k * 0.18;
        armRz = -k * 2.71;
        forearmRx = 0.13;
      } else if (vault) {
        const inside = k === a.vaultSide;
        legRx = T.MathUtils.lerp(legRx, inside ? 1.38 : 0.69, contact);
        calfRx = T.MathUtils.lerp(calfRx, inside ? -1.04 : -0.79, contact);
        legRz = T.MathUtils.lerp(legRz, -a.vaultSide * (inside ? 1.11 : 1.35), contact);
        shoeRx = T.MathUtils.lerp(shoeRx, inside ? -0.22 : 0.02, contact);
        armRx = T.MathUtils.lerp(armRx, inside ? 1.17 : -0.68, contact);
        armRz = T.MathUtils.lerp(armRz, k * (inside ? 0.62 : 1.16), contact);
        forearmRx = T.MathUtils.lerp(forearmRx, 0.24, contact);
      } else if (flip || roll) {
        legRx = roll ? 1.67 : 0.86 + k * 0.46;
        calfRx = roll ? -2.08 : -1.09 - k * 0.56;
        shoeRx = -0.2;
        armRx = -1.05;
        armRz = k * 0.22;
        forearmRx = 1.25;
      } else if (wallKick) {
        legRx = i === 0 ? 1.35 : -0.55;
        calfRx = i === 0 ? -1.15 : -0.25;
        shoeRx = i === 0 ? -0.25 : 0.35;
        armRx = i === 0 ? -1.35 : 0.55;
        armRz = k * 0.65;
        forearmRx = 0.45;
      } else if (grind) {
        armRx = -0.07 + k * 0.42;
        armRz = k * 1.32 + Math.sin(poseTime * 9) * 0.11;
        forearmRx = 0.24;
      } else if (qteSig) {
        legRx = i === 0 ? 1.15 : -0.45;
        calfRx = i === 0 ? -1.28 : -0.28;
        shoeRx = i === 0 ? -0.2 : 0.35;
        armRx = 0.48;
        armRz = k * 1.36;
        forearmRx = 0.16;
      } else if (stumble) {
        legRx = k * 0.55 + Math.sin(poseTime * 19 + i) * 0.35;
        calfRx = -0.65;
        shoeRx = 0.1;
        armRx = -0.45 + Math.cos(poseTime * 21 + i) * 0.55;
        armRz = k * 0.95;
        forearmRx = 0.65;
      } else if (air) {
        const lift = clamp((a.vy + 10) / 21, 0, 1);
        legRx = i === 0 ? 0.91 + 0.72 * lift : -0.67 + lift * 0.15;
        legRz = k * 0.31;
        calfRx = i === 0 ? -0.95 - lift * 0.45 : -0.77;
        shoeRx = -0.25;
        armRx = k * (0.64 + 0.49 * lift);
        armRz = k * (0.64 + 0.51 * (1 - lift));
        forearmRx = i === 0 ? 0.39 : 1.32;
      } else if (wall) {
        armRz = i === 1 ? 0.64 : -0.72;
        armRx = i === 1 ? 0.67 : -0.85;
        forearmRx = i === 1 ? 0.87 : 0.52;
      }

      if (grind) {
        // A altura da barra na simulação é o centro. A face superior
        // da pintura branca fica a 10 cm e a sola a 14,3 cm do tornozelo.
        const z = -0.269 * k;
        const ankleY = 0.1 + 0.143 + z * SLOPE;
        const sin = Math.sin(hipRy), cos = Math.cos(hipRy);
        this.plantFoot(i, 0.05 * cos - z * sin - k * 0.115, hipY - ankleY,
          0.05 * sin + z * cos, -0.15, -Math.atan(SLOPE));
      } else {
        this.legs[i]!.rotation.set(legRx, 0, legRz, vault ? 'ZXY' : 'XYZ');
        this.calves[i]!.rotation.x = calfRx;
        this.shoes[i]!.rotation.set(shoeRx, 0, 0);
      }
      this.arms[i]!.rotation.set(armRx, 0, armRz, 'XYZ');
      this.forearms[i]!.rotation.x = forearmRx;
      if (plant > 0 && k === a.vaultSide) {
        const z = clamp(along - 0.08, -0.38, 0.28);
        this.placeHand(i, k * 0.54, 1.026 + z * SLOPE - a.y, z, plant);
      }

      // Fitas da mochila / tranças caem para baixo e ondulam suavemente para trás com a velocidade.
      const vyDrag = clamp(a.vy * 0.022, -0.24, 0.24);
      const flutter = Math.sin(poseTime * 13 + i * 1.7 + cycle * 0.5) * (0.06 + 0.07 * speedNorm);
      const tailPitch = sliding && !this.rival ? -2.07 + flutter * 0.56
        : -0.43 - speedNorm * 0.51 + vyDrag + flutter * 1.4;
      const tailSplay = k * 0.1 + Math.cos(poseTime * 10 + i * 1.9) * 0.065;
      this.tails[i]!.rotation.set(tailPitch, -k * 0.06, tailSplay);
    }

    if (activePose === 'run' || stumble || sliding) {
      // Projeta o plano da laje até cada sola sem percorrer a malha.
      // A correção usa a perna de apoio e não puxa os pés na fase de voo.
      this.hipNormal.set(0, 1, -SLOPE)
        .applyQuaternion(this.inverseRotation.copy(this.root.quaternion).invert())
        .applyQuaternion(this.inverseRotation.copy(this.hips.quaternion).invert());
      const lowest = Math.min(this.soleY(0), this.soleY(1));
      if (lowest < 0) this.hips.position.y -= lowest;
    }

    this.shadow.visible = Number.isFinite(a.floor) && !wall;
    if (this.shadow.visible) {
      this.shadow.position.set(x + 0.13, a.floor - s * SLOPE + 0.052, -s + 0.05);
      this.shadow.scale.set(0.62, sliding || roll ? 1.32 : 0.82, 1);
      this.shadow.material.opacity = (0.43 * fade) / (1 + Math.max(0, a.y - a.floor) * 0.42);
    }
  }

  /** Vínculo breve da mão com o apoio enquanto o corpo passa por cima. */
  private placeHand(i: number, x: number, y: number, z: number, strength: number) {
    const arm = this.arms[i]!;
    const local = this.grip.set(x, y, z).sub(this.hips.position)
      .applyQuaternion(this.inverseRotation.copy(this.hips.quaternion).invert())
      .applyQuaternion(this.inverseRotation.copy(this.torso.quaternion).invert())
      .sub(arm.position);
    const upper = 0.316, lower = 0.314;
    const reach = clamp(local.length(), 0.1, upper + lower);
    const bend = Math.acos(clamp(
      (reach * reach - upper * upper - lower * lower) / (2 * upper * lower), -1, 1,
    ));
    const pitch = Math.atan2(-local.z, Math.hypot(local.x, local.y)) -
      Math.atan2(lower * Math.sin(bend), upper + lower * Math.cos(bend));
    this.armStart.copy(arm.quaternion);
    arm.rotation.set(pitch, 0, Math.atan2(local.x, -local.y), 'ZXY');
    arm.quaternion.slerp(this.armStart, 1 - strength);
    const forearm = this.forearms[i]!;
    forearm.rotation.x = T.MathUtils.lerp(forearm.rotation.x, bend, strength);
  }

  private soleY(i: number): number {
    const lower = this.soleNormal.copy(this.hipNormal);
    const leg = this.legs[i]!, shin = this.calves[i]!, shoe = this.shoes[i]!;
    let height = this.hips.position.y + leg.position.x * lower.x;
    lower.applyQuaternion(this.inverseRotation.copy(leg.quaternion).invert());
    height += shin.position.y * lower.y;
    lower.applyQuaternion(this.inverseRotation.copy(shin.quaternion).invert());
    height += shoe.position.y * lower.y;
    lower.applyQuaternion(this.inverseRotation.copy(shoe.quaternion).invert());
    const x = Math.abs(lower.x), y = lower.y, z = lower.z;
    // Suporte da sola elipsoidal e das faixas salientes sob a ponta.
    const sole = -0.113 * y - 0.056 * z -
      Math.sqrt(0.010816 * x * x + 0.0009 * y * y + 0.0484 * z * z);
    const grip = -0.149 * y - 0.062 * x - (z > 0 ? 0.17 : -0.05) * z;
    return height + Math.min(sole, grip);
  }

  /** IK de dois segmentos no espaço local da bacia, com joelho apontando para frente. */
  private plantFoot(i: number, dx: number, down: number, dz: number, yaw: number, pitch: number) {
    const vertical = Math.hypot(dx, down);
    const reach = clamp(Math.hypot(vertical, dz), 0.08, 0.825);
    const thigh = 0.418, shin = 0.408;
    const bend = Math.acos(clamp(
      (reach * reach - thigh * thigh - shin * shin) / (2 * thigh * shin), -1, 1,
    ));
    const lift = Math.atan2(-dz, vertical) +
      Math.atan2(shin * Math.sin(bend), thigh + shin * Math.cos(bend));
    const spread = Math.atan2(dx, down);
    this.legs[i]!.rotation.set(lift, 0, spread, 'ZXY');
    this.calves[i]!.rotation.x = -bend;
    this.shoes[i]!.rotation.set(bend - lift, yaw, -spread + pitch, 'XYZ');
  }

  /** Encaixe temporário do M0b. A prancha se aproxima rolando no mesmo
   * plano, é recolhida no drop e leva os dois pés nos pontos de apoio. */
  poseTransfer(a: Athlete, outline: boolean, spin: number) {
    const line = a.trial;
    if (!line) return;
    const rig = this.skateRig;
    const s = a.distance;
    const arriving = clamp((DROP_S - s) / 10, 0, 1);
    const pop = line.launchS ? clamp((s - line.launchS) / (DROP_S + 1.7 - line.launchS), 0, 1) : 1;
    const airborne = a.motion === 'jump';
    const grind = a.motion === 'grind';
    const t = a.reducedMotion ? 1 : pop;
    const catching = t * t * (3 - 2 * t);
    const pitch = airborne ? clamp(a.vy * 0.022, -0.18, 0.34) : -Math.atan(SLOPE);
    const roll = a.reducedMotion ? 0 : -Math.PI * 2 * pop;
    const scale = 1.48;
    const floorDelta = Number.isFinite(a.floor) ? Math.min(0, a.floor - a.y) : 0;
    rig.setOutlineEnabled(outline);
    rig.root.scale.setScalar(scale);
    rig.root.position.set(
      (a.x > 3.9 ? -1 : 1) * arriving * 1.4,
      floorDelta * (1 - catching),
      arriving * 1.64,
    );
    rig.boardPivot.position.set(0, 0.093 + (grind ? -0.025 : 0), 0);
    rig.boardPivot.rotation.set(pitch, 0, roll);
    if (!line.onBoard) return;
    const spinAngle = airborne ? spin * Math.PI * 2 : 0;
    this.root.rotation.y += spinAngle;
    const carve = clamp(a.vx * 0.031, -0.31, 0.31);
    const wobble = a.reducedMotion ? 0 : Math.sin(a.time * 6.1);
    const stumble = a.stumble > 0.03;
    const tuck = clamp(a.impact * 0.76 + (airborne ? 0.65 : a.slide > 0 ? 1 : 0), 0, 1);
    const height = 1.01 - 0.17 * tuck - (grind ? 0.058 : 0) + wobble * 0.012;
    const stance = 1.27 + 0.08 * wobble;
    this.hips.position.set(0, height, 0);
    this.hips.rotation.set(0, stance, 0);
    this.torso.rotation.set(-0.39 - tuck * 0.47 + carve, -0.72, 0.22 + (stumble ? 0.19 : 0));
    this.head.rotation.set(0.36 + 0.22 * tuck, -0.45, -0.19);
    const width = grind ? 1.43 : airborne ? 1.05 : stumble ? 1.13 : 0.57;
    const balance = wobble * (grind ? 0.16 : 0.07);
    const sin = Math.sin(stance), cos = Math.cos(stance);
    for (let i = 0; i < 2; i++) {
      const k = i * 2 - 1;
      // Cinemática inversa de dois segmentos. Do centro do quadril até
      // o tornozelo, cada pé mantém a distância ao shape mesmo no ollie.
      const ankleZ = -k * 0.272 * Math.cos(pitch);
      const ankleY = (rig.boardPivot.position.y + 0.045) * scale + 0.143 - ankleZ * Math.sin(pitch);
      const dx = 0.049 * cos - ankleZ * sin - k * 0.115;
      const dz = 0.049 * sin + ankleZ * cos;
      this.plantFoot(i, dx, height - ankleY, dz, -0.24 * (k + 1), pitch);
      this.arms[i]!.rotation.set(0.1 + k * (0.46 - carve), 0, width * k + balance - carve * 0.76);
      this.forearms[i]!.rotation.x = 0.41 + k * 0.11 + 0.24 * tuck;
    }
    this.shadow.scale.set(0.57, 1.12, 1);
  }

  /**
   * Posa o atleta e o `SkateRig` na modalidade Skate (zero alocação por frame).
   * Cobre stance de carve, carga de Ollie, Kickflip, Heelflip, Pop Shuvit, 360 Spin,
   * Grab, Grind, Manual, Nose-Manual e Revert.
   */
  poseSkate(
    skate: SkateAthlete,
    s: number,
    fade = 1,
    slope = 0.04,
    outline = this.outlineEnabled,
    dt = 1 / 60,
  ): void {
    if (skate.time < this.prevAthleteTime) {
      this.steppedBucket = -1;
    }
    this.prevAthleteTime = skate.time;

    let poseTime = skate.time;
    if (this.stepped) {
      const bucket = Math.floor(skate.time * STEPPED_HZ);
      if (bucket !== this.steppedBucket) {
        this.steppedBucket = bucket;
        this.steppedTime = bucket / STEPPED_HZ;
      }
      poseTime = this.steppedTime;
    }

    const showOutline = this.outlineEnabled && outline && fade > 0.9;
    this.material.opacity = fade;
    this.outlineMesh.visible = showOutline;
    this.skateRig.setVisible(this.modality === 'skate');
    this.skateRig.setOutlineEnabled(showOutline);

    // Posição raiz e prancha sempre suaves a 60 Hz sobre a ladeira/calçadão.
    const y = skate.y - s * slope;
    this.root.position.set(skate.x, y, -s);
    const facing = Math.atan(skate.vx / Math.max(8, skate.speed));
    this.root.rotation.y = -facing;

    const grinding = skate.motion === 'grind';
    const isManual = skate.motion === 'manual';
    const isRevert = skate.motion === 'revert';
    const isAir = skate.motion === 'jump';
    const isCrouch = skate.motion === 'crouch' || skate.ollieCharging;
    const isHalfpipe = skate.motion === 'halfpipe';
    const isStumble = skate.motion === 'fall' || skate.stumble > 0.15;
    const manualAngle = isManual ? (skate.manualKind === 'nose_manual' ? -0.34 : 0.34) : 0;

    let trickName: string | null = null;
    let trickProgress = 0;

    if (grinding) {
      trickName = 'Grind';
      trickProgress = 0.5;
    } else if (isManual) {
      trickName = skate.manualKind === 'nose_manual' ? 'Nose-Manual' : 'Manual';
      trickProgress = 0.5;
    } else if (isRevert) {
      trickName = 'Revert';
      trickProgress = 1 - clamp(skate.revertTimeLeft / REVERT_LINK_WINDOW_SEC, 0, 1);
    } else if (skate.activeTrickId) {
      trickName = SKATE_TRICKS[skate.activeTrickId].name;
      if (skate.trickDurationSec > 0) {
        trickProgress = 1 - clamp(skate.trickTimeRemainingSec / skate.trickDurationSec, 0, 1);
      } else {
        trickProgress = clamp(skate.air / 0.5, 0, 1);
      }
    }

    this.skateRig.updateTrickPose(trickName, trickProgress, grinding, manualAngle, dt);

    const speedNorm = clamp((skate.speed - 15) / 12, 0, 1);
    const chargeAmt = skate.ollieCharging ? skate.ollieChargeRatio : 0;
    const carveLean = clamp(-skate.vx * 0.048, -0.4, 0.4);
    const isSpin360 = skate.activeTrickId === 'spin_360';
    const isGrab =
      skate.activeTrickId === 'melon_grab' || skate.activeTrickId === 'indy_grab';

    let hipY = 0.94 - chargeAmt * 0.16 - 0.18 * skate.impact;
    let hipRx = 0.06 + chargeAmt * 0.22;
    let hipRy = 0.88;
    let hipRz = carveLean;

    if (grinding) {
      hipY = 0.86;
      hipRx = 0.1;
      hipRy = 1.05;
      hipRz = skate.railLean * 0.26;
    } else if (isManual) {
      hipY = 0.91;
      hipRx = skate.manualKind === 'nose_manual' ? 0.18 : -0.16;
      hipRy = 0.92;
    } else if (isRevert) {
      hipY = 0.89;
      hipRy = 0.88 + trickProgress * Math.PI;
    } else if (isCrouch) {
      hipY = 0.72;
      hipRx = 0.34;
    } else if (isHalfpipe) {
      hipY = 0.86;
      hipRz = skate.x < 0 ? 0.38 : -0.38;
    } else if (isAir) {
      hipY = isGrab ? 0.86 : 0.98;
      hipRx = isGrab ? 0.28 : -0.08;
      hipRy = isSpin360 ? 0.88 + trickProgress * Math.PI * 2 : 0.92;
    } else if (isStumble) {
      hipY = 0.84;
      hipRx = 0.24;
      hipRy = 0.85 + Math.sin(poseTime * 16) * 0.32;
    }

    this.hips.position.set(0, hipY, 0);
    this.hips.rotation.set(hipRx, hipRy, hipRz);

    const torsoRx = isCrouch || isGrab ? 0.42 : isAir ? -0.14 : -0.22 - skate.impact * 0.35;
    const torsoRy = grinding ? -0.35 : isRevert ? -0.42 : -0.24;
    this.torso.rotation.set(torsoRx, torsoRy, -hipRz * 0.28);
    this.head.rotation.set(isCrouch ? -0.25 : 0.14, -0.45 - facing * 0.2, -hipRz * 0.25);

    for (let i = 0; i < 2; i++) {
      const k = i * 2 - 1;
      let legRx = i === 0 ? 0.54 : -0.38;
      const legRz = k * (0.18 + chargeAmt * 0.08);
      let calfRx = i === 0 ? -0.72 : -0.44;
      let shoeRx = 0.12;
      let armRx = isAir || grinding ? -0.15 : -0.28;
      let armRz = k * (grinding || isManual ? 1.15 : isAir ? 1.05 : 0.55);
      let forearmRx = 0.42;

      if (isCrouch) {
        legRx = i === 0 ? 0.95 : -0.58;
        calfRx = i === 0 ? -1.35 : -0.88;
        armRx = 0.35;
        armRz = k * 0.65;
      } else if (isGrab) {
        legRx = 1.25;
        calfRx = -1.55;
        shoeRx = -0.15;
        armRx = i === 0 ? 0.95 : -0.25;
        armRz = k * (i === 0 ? 0.35 : 1.1);
        forearmRx = i === 0 ? 0.15 : 0.45;
      } else if (isAir) {
        const tuck = Math.sin(clamp(skate.air / 0.45, 0, 1) * Math.PI);
        legRx = (i === 0 ? 0.95 : 0.45) + tuck * 0.32;
        calfRx = -1.15 - tuck * 0.35;
        shoeRx = -0.18;
      } else if (isManual) {
        const nose = skate.manualKind === 'nose_manual';
        legRx = (i === 0 ? 0.62 : -0.42) + (nose ? -0.18 : 0.18);
        calfRx = i === 0 ? -0.68 : -0.52;
      } else if (isStumble) {
        legRx = k * 0.45 + Math.sin(poseTime * 19 + i) * 0.3;
        armRz = k * 1.1;
      }

      this.legs[i]!.rotation.set(legRx, 0, legRz);
      this.calves[i]!.rotation.x = calfRx;
      this.shoes[i]!.rotation.x = shoeRx;
      this.arms[i]!.rotation.set(armRx, 0, armRz);
      this.forearms[i]!.rotation.x = forearmRx;

      const vyDrag = clamp(skate.vy * 0.022, -0.24, 0.24);
      const flutter = Math.sin(poseTime * 13 + i * 1.7) * (0.06 + 0.07 * speedNorm);
      this.tails[i]!.rotation.set(
        -0.28 - speedNorm * 0.38 + vyDrag + flutter,
        -k * 0.06,
        k * 0.1 + Math.cos(poseTime * 10 + i * 1.9) * 0.065,
      );
    }

    this.shadow.visible = Number.isFinite(skate.floor);
    if (this.shadow.visible) {
      this.shadow.rotation.x = -Math.PI / 2 - Math.atan(slope);
      this.shadow.position.set(skate.x + 0.13, skate.floor - s * slope + 0.052, -s + 0.05);
      this.shadow.scale.set(0.66, 1.05, 1);
      this.shadow.material.opacity =
        (0.43 * fade) / (1 + Math.max(0, skate.y - skate.floor) * 0.42);
    }
  }

  /**
   * Posa o atleta e o `SurfSnowRig` na modalidade Surf (zero alocação por frame).
   * Cobre Cutback, Wave Aerial, Tube Ride / Pump, Duck Dive e manobras aéreas.
   */
  poseSurf(
    surf: SurfAthlete,
    s: number,
    fade = 1,
    slope = 0.03,
    outline = this.outlineEnabled,
    dt = 1 / 60,
  ): void {
    if (surf.time < this.prevAthleteTime) {
      this.steppedBucket = -1;
    }
    this.prevAthleteTime = surf.time;

    let poseTime = surf.time;
    if (this.stepped) {
      const bucket = Math.floor(surf.time * STEPPED_HZ);
      if (bucket !== this.steppedBucket) {
        this.steppedBucket = bucket;
        this.steppedTime = bucket / STEPPED_HZ;
      }
      poseTime = this.steppedTime;
    }

    const showOutline = this.outlineEnabled && outline && fade > 0.9;
    this.material.opacity = fade;
    this.outlineMesh.visible = showOutline;
    this.surfSnowRig.setVisible(this.modality === 'surf');
    this.surfSnowRig.setOutlineEnabled(showOutline);

    const y = surf.y - s * slope;
    this.root.position.set(surf.x, y, -s);
    const facing = Math.atan(surf.vx / Math.max(8, surf.speed));
    this.root.rotation.y = -facing;

    const inTube = surf.motion === 'tube';
    const isDuckDive = surf.motion === 'duck_dive';
    const isAir = surf.motion === 'jump';
    const isCutback = surf.sprayBurstLeft > 0 && !isAir;
    const isStumble = surf.motion === 'fall' || surf.stumble > 0.15;

    let trickName: string | null = null;
    let trickProgress = 0;

    if (inTube) {
      trickName = 'Tube Ride';
      trickProgress = clamp(surf.tubeClosingProgress, 0, 1);
    } else if (isCutback) {
      trickName = 'Cutback';
      trickProgress = 1 - clamp(surf.sprayBurstLeft / 0.45, 0, 1);
    } else if (isAir) {
      if (surf.activeTrickId === 'wave_aerial' || surf.activeTrickId === 'aerial_360') {
        trickName = 'Wave Aerial';
      } else if (surf.activeTrickId === 'tail_grab') {
        trickName = 'Grab';
      } else if (surf.activeTrickId) {
        trickName = surf.combo.lastTrickName || 'Wave Aerial';
      }
      trickProgress =
        surf.trickTimeRemainingSec > 0
          ? 1 - clamp(surf.trickTimeRemainingSec / 0.38, 0, 1)
          : clamp(surf.air / 0.55, 0, 1);
    }

    const carvingTilt = clamp(surf.vx * 0.085, -1.1, 1.1);
    this.surfSnowRig.updatePose(trickName, trickProgress, carvingTilt, inTube || isDuckDive, dt);

    const speedNorm = clamp((surf.speed - 14) / 12, 0, 1);
    const carveLean = clamp(-surf.vx * 0.055, -0.45, 0.45);
    const isGrab = surf.activeTrickId === 'tail_grab';
    const isAerial360 =
      surf.activeTrickId === 'wave_aerial' || surf.activeTrickId === 'aerial_360';

    let hipY = 0.88 - 0.16 * surf.impact;
    let hipRx = 0.12;
    let hipRy = 0.9;
    let hipRz = carveLean;

    if (inTube) {
      hipY = 0.64;
      hipRx = 0.36;
      hipRy = 1.05;
      hipRz = surf.x >= 0 ? -0.32 : 0.32;
    } else if (isDuckDive) {
      hipY = 0.56;
      hipRx = 0.52;
      hipRy = 0.45;
    } else if (isCutback) {
      hipY = 0.8;
      hipRx = 0.22;
      hipRy = 1.05 + Math.sin(trickProgress * Math.PI) * 0.55;
      hipRz = -carveLean * 1.3;
    } else if (isAir) {
      hipY = isGrab ? 0.84 : 0.98;
      hipRx = isGrab ? 0.3 : -0.1;
      hipRy = isAerial360 ? 0.9 + trickProgress * Math.PI * 2 : 0.92;
    } else if (isStumble) {
      hipY = 0.8;
      hipRx = 0.25;
      hipRy = 0.85 + Math.sin(poseTime * 16) * 0.3;
    }

    this.hips.position.set(0, hipY, 0);
    this.hips.rotation.set(hipRx, hipRy, hipRz);

    const torsoRx = inTube || isDuckDive || isGrab ? 0.44 : isAir ? -0.16 : -0.24 - surf.impact * 0.3;
    const torsoRy = inTube ? -0.45 : isCutback ? -0.52 : -0.28;
    this.torso.rotation.set(torsoRx, torsoRy, -hipRz * 0.25);
    this.head.rotation.set(inTube || isDuckDive ? -0.32 : 0.15, -0.48 - facing * 0.2, -hipRz * 0.24);

    for (let i = 0; i < 2; i++) {
      const k = i * 2 - 1;
      let legRx = i === 0 ? 0.62 : -0.36;
      const legRz = k * 0.2;
      let calfRx = i === 0 ? -0.82 : -0.48;
      let shoeRx = 0.14;
      let armRx = isAir ? -0.18 : -0.26;
      let armRz = k * (inTube ? 0.85 : isAir ? 1.15 : 0.72);
      let forearmRx = 0.36;

      if (inTube || isDuckDive) {
        legRx = i === 0 ? 1.12 : 0.48;
        calfRx = i === 0 ? -1.45 : -1.05;
        armRx = i === 0 ? -0.35 : 0.25;
        armRz = k * 0.68;
        forearmRx = 0.45;
      } else if (isGrab) {
        legRx = 1.24;
        calfRx = -1.52;
        shoeRx = -0.16;
        armRx = i === 0 ? 0.92 : -0.22;
        armRz = k * (i === 0 ? 0.34 : 1.12);
        forearmRx = i === 0 ? 0.18 : 0.44;
      } else if (isAir) {
        const tuck = Math.sin(clamp(surf.air / 0.5, 0, 1) * Math.PI);
        legRx = (i === 0 ? 0.94 : 0.42) + tuck * 0.28;
        calfRx = -1.12 - tuck * 0.32;
        shoeRx = -0.18;
      } else if (isStumble) {
        legRx = k * 0.45 + Math.sin(poseTime * 19 + i) * 0.3;
        armRz = k * 1.15;
      }

      this.legs[i]!.rotation.set(legRx, 0, legRz);
      this.calves[i]!.rotation.x = calfRx;
      this.shoes[i]!.rotation.x = shoeRx;
      this.arms[i]!.rotation.set(armRx, 0, armRz);
      this.forearms[i]!.rotation.x = forearmRx;

      const vyDrag = clamp(surf.vy * 0.022, -0.24, 0.24);
      const flutter = Math.sin(poseTime * 13 + i * 1.7) * (0.06 + 0.07 * speedNorm);
      this.tails[i]!.rotation.set(
        -0.28 - speedNorm * 0.38 + vyDrag + flutter,
        -k * 0.06,
        k * 0.1 + Math.cos(poseTime * 10 + i * 1.9) * 0.065,
      );
    }

    this.shadow.visible = Number.isFinite(surf.floor);
    if (this.shadow.visible) {
      this.shadow.rotation.x = -Math.PI / 2 - Math.atan(slope);
      this.shadow.position.set(surf.x + 0.13, surf.floor - s * slope + 0.052, -s + 0.05);
      this.shadow.scale.set(0.72, 1.12, 1);
      this.shadow.material.opacity =
        (0.42 * fade) / (1 + Math.max(0, surf.y - surf.floor) * 0.42);
    }
  }

  /**
   * Posa o atleta e o `SurfSnowRig` na modalidade Snowboard (zero alocação por frame).
   * Cobre Edge Carve, Tuck, Rail Grind, Indy/Method Grab, Backflip e 360° Spin/Cab.
   */
  poseSnowboard(
    snow: SnowboardAthlete,
    s: number,
    fade = 1,
    slope = 0.08,
    outline = this.outlineEnabled,
    dt = 1 / 60,
  ): void {
    if (snow.time < this.prevAthleteTime) {
      this.steppedBucket = -1;
    }
    this.prevAthleteTime = snow.time;

    let poseTime = snow.time;
    if (this.stepped) {
      const bucket = Math.floor(snow.time * STEPPED_HZ);
      if (bucket !== this.steppedBucket) {
        this.steppedBucket = bucket;
        this.steppedTime = bucket / STEPPED_HZ;
      }
      poseTime = this.steppedTime;
    }

    const showOutline = this.outlineEnabled && outline && fade > 0.9;
    this.material.opacity = fade;
    this.outlineMesh.visible = showOutline;
    this.surfSnowRig.setVisible(this.modality === 'snowboard');
    this.surfSnowRig.setOutlineEnabled(showOutline);

    const y = snow.y - s * slope;
    this.root.position.set(snow.x, y, -s);
    const facing = Math.atan(snow.vx / Math.max(8, snow.speed));
    this.root.rotation.y = -facing;

    const isTuck = snow.motion === 'tuck';
    const isGrind = snow.motion === 'grind';
    const isAir = snow.motion === 'jump';
    const isStumble = snow.motion === 'fall' || snow.stumble > 0.15;

    let trickName: string | null = null;
    let trickProgress = 0;

    if (isTuck) {
      trickName = 'Tuck';
      trickProgress = 0.5;
    } else if (isGrind) {
      trickName = 'Edge Carve';
      trickProgress = 0.5;
    } else if (isAir && snow.activeTrickId) {
      if (snow.activeTrickId === 'backflip') trickName = 'Backflip';
      else if (snow.activeTrickId === 'spin_360' || snow.activeTrickId === 'cab_360') {
        trickName = '360°';
      } else if (snow.activeTrickId === 'indy_grab' || snow.activeTrickId === 'method_grab') {
        trickName = 'Grab';
      } else {
        trickName = snow.combo.lastTrickName || 'Grab';
      }
      trickProgress =
        snow.trickTimeRemainingSec > 0
          ? 1 - clamp(snow.trickTimeRemainingSec / 0.38, 0, 1)
          : clamp(snow.air / 0.5, 0, 1);
    } else if (Math.abs(snow.vx) > 2.5) {
      trickName = 'Edge Carve';
      trickProgress = 0.5;
    }

    const carvingTilt = clamp(snow.vx * 0.08, -1.1, 1.1);
    this.surfSnowRig.updatePose(trickName, trickProgress, carvingTilt, isTuck, dt);

    const speedNorm = clamp((snow.speed - 16) / 14, 0, 1);
    const carveLean = clamp(-snow.vx * 0.052, -0.44, 0.44);
    const isBackflip = snow.activeTrickId === 'backflip';
    const isSpin360 = snow.activeTrickId === 'spin_360' || snow.activeTrickId === 'cab_360';
    const isGrab = snow.activeTrickId === 'indy_grab' || snow.activeTrickId === 'method_grab';

    let hipY = 0.9 - 0.17 * snow.impact;
    let hipRx = 0.1;
    let hipRy = 0.92;
    const hipRz = carveLean;

    if (isTuck) {
      hipY = 0.65;
      hipRx = 0.45;
      hipRy = 0.85;
    } else if (isGrind) {
      hipY = 0.84;
      hipRx = 0.12;
      hipRy = 1.08;
    } else if (isAir) {
      hipY = isGrab ? 0.84 : 0.98;
      hipRx = isBackflip
        ? -trickProgress * Math.PI * 2
        : isGrab
          ? 0.28
          : -0.08;
      hipRy = isSpin360 ? 0.92 + trickProgress * Math.PI * 2 : 0.92;
    } else if (isStumble) {
      hipY = 0.82;
      hipRx = 0.24;
      hipRy = 0.85 + Math.sin(poseTime * 16) * 0.3;
    }

    this.hips.position.set(0, hipY, 0);
    this.hips.rotation.set(hipRx, hipRy, hipRz);

    const torsoRx = isTuck || isGrab ? 0.46 : isBackflip ? -0.45 : isAir ? -0.14 : -0.22 - snow.impact * 0.3;
    const torsoRy = isGrind ? -0.35 : -0.26;
    this.torso.rotation.set(torsoRx, torsoRy, -hipRz * 0.25);
    this.head.rotation.set(isTuck ? -0.34 : 0.14, -0.46 - facing * 0.2, -hipRz * 0.24);

    for (let i = 0; i < 2; i++) {
      const k = i * 2 - 1;
      let legRx = i === 0 ? 0.56 : -0.4;
      const legRz = k * 0.22;
      let calfRx = i === 0 ? -0.76 : -0.5;
      let shoeRx = 0.14;
      let armRx = isAir || isGrind ? -0.16 : -0.24;
      let armRz = k * (isGrind ? 1.18 : isTuck ? 0.42 : isAir ? 1.1 : 0.65);
      let forearmRx = isTuck ? 0.95 : 0.4;

      if (isTuck) {
        legRx = i === 0 ? 0.96 : 0.32;
        calfRx = -1.28;
        armRx = 0.45;
      } else if (isGrab) {
        legRx = 1.28;
        calfRx = -1.58;
        shoeRx = -0.16;
        armRx = i === 0 ? 0.94 : -0.24;
        armRz = k * (i === 0 ? 0.32 : 1.12);
        forearmRx = i === 0 ? 0.16 : 0.45;
      } else if (isBackflip) {
        legRx = 1.48;
        calfRx = -1.75;
        shoeRx = -0.2;
        armRx = -0.95;
        armRz = k * 0.25;
        forearmRx = 1.1;
      } else if (isAir) {
        const tuck = Math.sin(clamp(snow.air / 0.45, 0, 1) * Math.PI);
        legRx = (i === 0 ? 0.92 : 0.42) + tuck * 0.28;
        calfRx = -1.14 - tuck * 0.32;
        shoeRx = -0.18;
      } else if (isStumble) {
        legRx = k * 0.45 + Math.sin(poseTime * 19 + i) * 0.3;
        armRz = k * 1.1;
      }

      this.legs[i]!.rotation.set(legRx, 0, legRz);
      this.calves[i]!.rotation.x = calfRx;
      this.shoes[i]!.rotation.x = shoeRx;
      this.arms[i]!.rotation.set(armRx, 0, armRz);
      this.forearms[i]!.rotation.x = forearmRx;

      const vyDrag = clamp(snow.vy * 0.022, -0.24, 0.24);
      const flutter = Math.sin(poseTime * 13 + i * 1.7) * (0.06 + 0.07 * speedNorm);
      this.tails[i]!.rotation.set(
        -0.28 - speedNorm * 0.38 + vyDrag + flutter,
        -k * 0.06,
        k * 0.1 + Math.cos(poseTime * 10 + i * 1.9) * 0.065,
      );
    }

    this.shadow.visible = Number.isFinite(snow.floor);
    if (this.shadow.visible) {
      this.shadow.rotation.x = -Math.PI / 2 - Math.atan(slope);
      this.shadow.position.set(snow.x + 0.13, snow.floor - s * slope + 0.052, -s + 0.05);
      this.shadow.scale.set(0.68, 1.08, 1);
      this.shadow.material.opacity =
        (0.44 * fade) / (1 + Math.max(0, snow.y - snow.floor) * 0.42);
    }
  }

  dispose(): void {
    this.skateRig.dispose();
    this.surfSnowRig.dispose();
    for (let i = 0; i < this.geometries.length; i++) this.geometries[i]!.dispose();
    this.skeleton.dispose();
    this.line.dispose();
    this.material.dispose();
    this.shadow.geometry.dispose();
    if (this.shadow.material instanceof T.Material) {
      if (this.shadow.material instanceof T.MeshBasicMaterial) {
        this.shadow.material.alphaMap?.dispose();
      }
      this.shadow.material.dispose();
    }
  }
}

