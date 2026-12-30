import * as T from 'three';
import {
  Finish,
  finishGeometry,
  albedo,
  contactShadow,
  type SurfaceMaps,
} from '../render/surface-maps';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Athlete } from '../modes/parkour/arara-race';
import { center, clamp, SKYLIGHT } from '../modes/parkour/arara-course';
import { SLOPE, ink, chalk, sun } from '../render/arara-mesh';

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
      new T.SphereGeometry(1, w < 0.12 ? 8 : 10, w < 0.12 ? 5 : 7),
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
    this.shape(new T.CylinderGeometry(top, bottom, len, 10), c, x, y, z, 1, 1, 1, rx, rz);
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
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        p.xyz+=normalize(normalMatrix*normal)*.0075;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      void main(){
        gl_FragColor=vec4(.017,.014,.049,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  private readonly torso: T.Group;
  private readonly head: T.Group;
  private readonly legs: T.Group[] = [];
  private readonly calves: T.Group[] = [];
  private readonly shoes: T.Group[] = [];
  private readonly arms: T.Group[] = [];
  private readonly forearms: T.Group[] = [];
  private readonly tips: T.Group[] = [];
  private readonly tails: T.Group[] = [];
  private readonly strokes: T.Mesh[] = [];
  readonly shadow = new T.Mesh(new T.CircleGeometry(1, 20), contactShadow());

  private join(parent: T.Group, part: Part, x = 0, y = 0, z = 0) {
    const group = new T.Group();
    const g = mergeGeometries(part.shapes);
    for (const shape of part.shapes) shape.dispose();
    const line = new T.Mesh(g, this.line);
    this.strokes.push(line);
    const mesh = new T.Mesh(g, this.material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh, line);
    group.position.set(x, y, z);
    parent.add(group);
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
    const p = new Part();
    p.oval(pants, 0, 0, 0, 0.214, 0.16, 0.151);
    p.sleeve(pants, 0, 0.01, 0, 0.204, 0.194, 0.155);
    p.sleeve(skin, 0, 0.21, 0, 0.16, 0.145, 0.39);
    p.oval(shirt, 0, 0.397, 0, 0.254, 0.248, 0.164);
    p.sleeve(shirt, 0, 0.31, 0, 0.232, 0.161, rival ? 0.15 : 0.42);
    p.sleeve(skin, 0, 0.611, 0, 0.098, 0.114, 0.22);
    p.sleeve(accent, 0, 0.09, 0, 0.176, 0.194, 0.05);
    if (!rival) {
      p.sleeve(chalk, 0, 0.085, 0, 0.196, 0.21, 0.057);
      p.sleeve(hero, 0, 0.167, 0, 0.17, 0.238, 0.129);
      p.oval(0xd43117, 0, 0.56, 0.067, 0.267, 0.112, 0.205, 0.38);
      p.oval(0xfc721e, 0, 0.581, 0.07, 0.268, 0.086, 0.211, 0.38);
      p.oval(0x08596a, 0, 0.365, 0.169, 0.183, 0.232, 0.117);
      p.oval(mint, 0, 0.385, 0.206, 0.166, 0.191, 0.103);
      p.oval(0x008e93, 0, 0.29, 0.249, 0.16, 0.093, 0.067);
      p.shape(new T.BoxGeometry(), sun, 0, 0.414, 0.31, 0.143, 0.032, 0.012);
    } else {
      p.oval(lime, 0, 0.416, 0.145, 0.24, 0.048, 0.037, 0, 0.6);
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
        head.oval(sun, k * 0.208, 0.132, 0, 0.06, 0.093, 0.094);
        head.oval(0xff7619, k * 0.254, 0.13, 0, 0.019, 0.06, 0.063);
      }
    }
    if (rival) {
      head.oval(lime, 0, 0.3, 0.179, 0.115, 0.092, 0.082);
      head.oval(0x31203d, 0, 0.29, 0.147, 0.16, 0.133, 0.14);
    } else {
      head.oval(sun, 0, 0.216, -0.003, 0.224, 0.19, 0.045);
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
      shoe.oval(rival ? purple : hero, 0, -0.091, -0.056, 0.105, 0.043, 0.217);
      shoe.oval(rival ? lime : hero, 0, 0.011, 0.092, 0.098, 0.073, 0.047);
      shoe.oval(chalk, 0, -0.12, -0.11, 0.081, 0.02, 0.093);
      this.shoes.push(this.join(calf, shoe, 0, -0.408));
      const sleeve = new Part();
      sleeve.oval(rival ? skin : shirt, 0, -0.118, 0, 0.099, 0.19, 0.113);
      sleeve.sleeve(rival ? skin : shirt, 0, -0.198, 0, 0.087, 0.079, 0.23);
      sleeve.sleeve(accent, 0, -0.265, 0, 0.097, 0.089, rival ? 0.042 : 0.097);
      const arm = this.join(this.torso, sleeve, k * 0.265, 0.491, 0);
      this.arms.push(arm);
      const forearm = new Part();
      forearm.oval(skin, 0, -0.108, 0, 0.072, 0.17, 0.071);
      forearm.sleeve(ink, 0, -0.236, 0, 0.061, 0.063, 0.073);
      forearm.oval(skin, 0, -0.314, 0, 0.063, 0.091, 0.071);
      forearm.oval(skin, -k * 0.052, -0.29, -0.037, 0.028, 0.058, 0.029);
      this.forearms.push(this.join(arm, forearm, 0, -0.316));
      const tail = new Part();
      if (rival)
        for (let j = 0; j < 8; j++) {
          tail.oval(
            j === 6 ? sun : 0x321d39,
            0,
            -j * 0.07,
            0.036 * Math.sin(j),
            0.054 - j * 0.003,
            0.071,
            0.057,
          );
        }
      else tail.shape(new T.BoxGeometry(), mint, 0, -0.09, 0, 0.046, 0.18, 0.016);
      this.tails.push(
        rival
          ? this.join(this.head, tail, k * 0.066, 0.334, 0.198)
          : this.join(this.torso, tail, k * 0.125, 0.274, 0.212),
      );
      if (!rival) {
        const tip = new Part();
        tip.shape(new T.BoxGeometry(), mint, 0,-0.088,0,0.044,0.18,0.014);
        tip.shape(new T.BoxGeometry(), chalk, 0,-0.146,0,0.045,0.025,0.016);
        this.tips.push(this.join(this.tails[this.tails.length-1]!,tip,0,-0.178));
      }
    }
    this.shadow.rotation.x = -Math.PI / 2 - Math.atan(SLOPE);
  }

  pose(a: Athlete, s: number, fade: number, outline: boolean) {
    const cycle = a.distance * 0.97,
      wave = Math.sin(cycle);
    const wall = a.motion === 'wall',
      air = a.motion === 'jump',
      vault = a.motion === 'vault';
    const vaulting = a.vaultStyle && vault;
    // Antecipação, apoio e extensão. Os braços avançam antes dos pés
    // e voltam para trás enquanto o corpo cruza o vidro.
    const travel = vault ? a.vaultTravel : 0;
    const support = vault ? clamp((2.95 - travel)/1.3,0,1) : 0;
    const reach = vault ? clamp(1.05 - travel*0.85,-1.15,1.05) : 0;
    const spinning = a.qte === 'kick';
    const flight = clamp((a.time-a.kickTime)/0.86,0,1);
    const arc = spinning ? Math.sin(Math.PI*flight) : 0;
    const tuck = a.roll > 0 ? Math.sin(Math.PI*a.roll/0.42) : 0;
    const slide = clamp(a.slide * 12, 0, 1);
    this.material.opacity = fade;
    for (let i = 0; i < this.strokes.length; i++) this.strokes[i]!.visible = outline && fade > 0.9;
    const road = center(s);
    const x = road + a.x,
      y = a.y - s * SLOPE;
    this.root.position.set(x, y, -s);
    const facing = Math.atan((center(s + 2) - road) / 2 + a.vx / a.speed);
    this.root.rotation.y = -facing + (spinning ? Math.PI*2*flight : 0);
    const lean = wall ? 0.94 : clamp(-a.vx * 0.045, -0.42, 0.42);
    this.hips.position.set(
      wall ? -0.29 - 0.24 * Math.pow(Math.max(0,Math.cos(cycle+0.34)), 2) - 0.06 * Math.pow(Math.max(0,-Math.cos(cycle+0.52)),4) : 0,
      vault ? Math.max(0.56,SKYLIGHT.top - 0.024 - 0.038*reach + 0.64 * Math.cos(reach) - (a.y-a.floor))*support + 0.73*(1-support)
        : 0.89 - 0.05 * wave * wave - slide * 0.678 - 0.22 * a.impact - 0.3*tuck,
      0,
    );
    this.hips.rotation.set(slide * 0.56 + (a.roll>0 ? 2*Math.PI*a.roll/0.42 : 0),
      0.137 * wave, lean + 0.76*arc);
    this.torso.rotation.set(
      tuck ? -1.04*tuck : vault ? -1.48 + 0.6*(1-support) : air ? -0.19 - arc*0.6 : slide ? 0.47 : -0.34 - a.impact * 0.44 - a.stumble,
      vault ? 0 : -wave * 0.37,
      -lean * 0.23,
    );
    this.head.rotation.set(tuck ? -0.84 : vault ? 0.78 : slide ? -0.8 : 0.27, wave * 0.12 - facing * 0.25, -lean * 0.33);
    for (let i = 0; i < 2; i++) {
      const k = i * 2 - 1,
        w = wave * k;
      const stride = w * 0.99 + 0.19;
      this.legs[i]!.rotation.set(
        tuck ? 2.3*tuck : vaulting ? 2.12 + k*0.26 + 0.48*Math.max(0,1-travel) : vault ? 2.04+k*0.22 + 0.48*Math.max(0,1-travel) : spinning ? (i===0?1.83:0.44-arc) : slide ? 1.15 + i * 0.43 : air ? (i === 0 ? 1.52 : -0.3) : stride + a.impact * 0.53,
        0,
        wall ? 0.31 * k : vaulting ? k*0.72 : k*(0.064+arc*0.44),
      );
      this.calves[i]!.rotation.x = tuck ? -2.43*tuck : slide
        ? -0.2
        : vault
          ? -1.6
          : air
            ? -1.04
            : -0.25 - 1.59 * Math.max(0, -Math.cos(cycle) * k) - a.impact;
      this.shoes[i]!.rotation.x = slide ? -1 : 0.11 - 0.6 * Math.max(0, -w);
      this.arms[i]!.rotation.set(
        tuck ? 1.67 : slide ? -0.88 : vault ? 1.48+reach : air ? k * 0.74 : -w * 1.14 - 0.37,
        0,
        vault ? k * 0.16 : wall && i === 1 ? 1.37 : k * (spinning ? 1.46 : air ? 1.09 : 0.24 + Math.abs(w) * 0.18),
      );
      this.forearms[i]!.rotation.x = air ? 0.32 : slide ? 0.29 : vault ? 0.02 : 1.32 - 0.35 * w;
      this.tails[i]!.rotation.set(-1.14 + 0.28*w + 0.18*arc, 0, k*0.23 + wave*0.13);
      if (!this.rival) this.tips[i]!.rotation.set(0.28+0.52*Math.sin(cycle-0.85)*k,
        0.13*w,0.42*Math.cos(cycle)*k);
    }
    this.shadow.visible = Number.isFinite(a.floor) && !wall;
    if (this.shadow.visible) {
      this.shadow.position.set(x + 0.13, a.floor - s * SLOPE + 0.052, -s + 0.05);
      this.shadow.scale.set(0.62, slide ? 1.32 : 0.82, 1);
      this.shadow.material.opacity = (0.43 * fade) / (1 + Math.max(0, a.y - a.floor) * 0.42);
    }
  }
}
