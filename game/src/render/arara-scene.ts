import * as T from 'three';
import { RacePipeline } from './race-pipeline';
import { SurfaceMaps, finishGeometry, Finish, contactShadow } from './surface-maps';
import { AraraAthlete } from '../character/arara-athlete';
import {
  center,
  courseAt,
  courses,
  LENGTH,
  clamp,
  type Hazard,
} from '../modes/parkour/arara-course';
import type { AraraRace } from '../modes/parkour/arara-race';
import { Batch, SceneryMesh, placeLap, SLOPE, ink, sun, red, teal, random } from './arara-mesh';
import { arch, hazard, roof } from './arara-roofs';
import { street, pennants, tower, viaduct, train, mural } from './arara-city';
import { PerfMonitor } from './perf-monitor';
import { AdaptiveQualityController } from './quality-presets';
import { createInitialPerfMetricsSnapshot } from '../core/contracts';

interface Sector {
  start: number;
  end: number;
  mesh: T.Mesh;
  mask: number;
  value: number;
  obstacle: Hazard | null;
  street: boolean;
}

export interface DebugPose {
  position: [number, number, number];
  lookAt: [number, number, number];
  fovDeg: number;
}

export class AraraScene {
  private readonly renderer: T.WebGLRenderer;
  private readonly scene = new T.Scene();
  private readonly cam = new T.PerspectiveCamera(62, 1, 0.1, 158);
  private readonly pipeline: RacePipeline;
  private readonly maps = new SurfaceMaps();
  private readonly material = this.maps.apply(
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
  private readonly paint: T.Texture;
  private readonly player = new AraraAthlete(this.maps);
  private readonly rival = new AraraAthlete(this.maps, true);
  private readonly sectors: Sector[] = [];
  private readonly marks: {mesh: T.Mesh; mark: NonNullable<ReturnType<typeof roof>>}[] = [];
  private readonly sky: T.Texture;
  private readonly train: T.Mesh;
  private readonly people = new T.Group();
  private readonly confetti = new T.InstancedMesh(
    new T.PlaneGeometry(0.055, 0.14),
    this.maps.apply(
      new T.MeshStandardMaterial({
        side: T.DoubleSide,
        emissive: 0xffbd50,
        emissiveIntensity: 0.26,
      }),
    ),
    56,
  );
  private readonly scratch = new T.Object3D();
  // Um lote de oclusão para os obstáculos próximos, inclusive sem mapa de sombra.
  private readonly contacts = new T.InstancedMesh(
    new T.PlaneGeometry().rotateX(-Math.PI / 2 - Math.atan(SLOPE)),
    contactShadow(),
    32,
  );
  private readonly monitor = new PerfMonitor();
  private readonly stats = createInitialPerfMetricsSnapshot();
  readonly quality = new AdaptiveQualityController({
    onTierChange: () => {
      this.monitor.resetSamples();
      this.resize();
    },
  });
  debugPose: DebugPose | null = null;
  reduced = false;
  private onWall = 0;
  private camX = 0;
  private camY = 0;
  private prevTime = -1;
  private bridge?: T.Mesh;
  private readonly cutaway = this.maps.apply(
    new T.MeshStandardMaterial({
      side: T.DoubleSide,
      forceSinglePass: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    }),
  );
  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    const loading = new T.LoadingManager();
    // A espera do jogador no menu não faz parte da abertura.
    loading.onLoad = () => this.monitor.setColdStartMs(performance.now());
    this.pipeline = new RacePipeline(this.renderer, this.scene, this.cam, loading);
    const loader = new T.TextureLoader(loading);
    const texture = (name: string) => {
      const tex = loader.load(name);
      tex.colorSpace = T.SRGBColorSpace;
      return tex;
    };
    this.sky = texture('./arara/env_baia.webp');
    this.scene.background = this.sky;
    this.paint = texture('./arara/env_mural.webp');
    const panel = mural(
      this.maps.apply(new T.MeshStandardMaterial({ map: this.paint, side: T.DoubleSide }), 0.15),
    );
    finishGeometry(panel.geometry, Finish.Plaster);
    this.add(54, 86, panel);
    finishGeometry(this.confetti.geometry, Finish.Enamel);
    this.buildScenery();
    const b = new Batch(false);
    train(b);
    this.train = b.mesh(this.material);
    this.train.castShadow = true;
    this.contacts.material.opacity = 0.54;
    this.contacts.frustumCulled = false;
    this.contacts.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.scene.add(
      this.contacts,
      this.train,
      this.player.root,
      this.rival.root,
      this.player.shadow,
      this.rival.shadow,
      this.people,
      this.confetti,
    );
    const rng = random(87);
    for (let i = 0; i < 56; i++)
      this.confetti.setColorAt(i, new T.Color([sun, red, teal, 0xfffaec][i % 4]));
    this.confetti.frustumCulled = false;
    for (let i = 0; i < 5; i++) {
      const crowd = new Batch(false);
      const skin = i % 2 ? 0xb66842 : 0xf9b571;
      crowd.pole([0, -1, 0], [0, 0.26, 0], 0.2, [red, sun, teal][i % 3]!, 0.27);
      crowd.pole([0, 0.26, 0], [0, 0.61, 0], 0.18, skin);
      crowd.pole([0, 0.55, 0], [0, 0.78, 0], 0.215, ink, 0.13);
      for (const k of [-1, 1])
        crowd.pole([0, 0.12, 0], [0.3, 0.75 + rng() * 0.3, k * 0.37], 0.076, skin);
      this.people.add(crowd.mesh(this.material));
    }
    this.resize();
  }
  private add(
    start: number,
    end: number,
    mesh: T.Mesh,
    mask = 0,
    value = 0,
    obstacle: Hazard | null = null,
    street = false,
  ) {
    // A malha de rua contém varandas, toldos e palmeiras. Lajes contínuas
    // recebem sombra, mas não entram no passe de profundidade.
    mesh.castShadow = !!obstacle || street;
    this.sectors.push({ start, end, mesh, mask, value, obstacle, street });
    this.scene.add(mesh);
  }

  private buildScenery() {
    for (let i = 0; i < LENGTH; i += 30) {
      const b = new Batch();
      street(b, i);
      if (i === 60) {
        viaduct(b);
        for (let z = 55; z < 86; z += 2) b.box(6.02, 3.5, z, 0.5, 13, 2, teal);
        b.box(-6.08, 0.66, 83, 0.2, 0.13, 10, ink);
      }
      if (i === 90) tower(b, 106, -1);
      if (i === 180) tower(b, 194, 1);
      if (i === 240) tower(b, 254, -1);
      if (i % 90 === 0) pennants(b, i + 13);
      if (i === 330) arch(b, LENGTH - 1);
      this.add(i, i + 30, b.mesh(this.material), 0, 0, null, true);
    }
    const base = courses[0]!;
    // Só a ponte curta e cinco obstáculos variam. Os demais lotes são comuns.
    for (let k = 0; k < 2; k++) {
      const course = courses[k]!;
      for (const r of course.roofs) {
        const mask = r.from === 131 ? 1 : 0;
        if (!mask && k) continue;
        const b = new Batch();
        const mark = roof(b, r);
        const mesh = b.mesh(this.material);
        if (mark) this.marks.push({mark,mesh});
        if (r.kind === 'bridge' && r.from === 89) this.bridge = mesh;
        this.add(r.from, r.to, mesh, mask, k);
      }
    }
    for (const v of [0, 1, 2, 3, 4, 5, 8]) {
      const course = courses[v]!;
      for (const h of course.hazards) {
        const mask =
          h.s === 115
            ? 3
            : h.s === 202
              ? 5
              : h.s === 345
                ? 8
                : h.kind === 'hurdle' || h.kind === 'tank'
                  ? 1
                  : 0;
        if ((v & mask) !== v || (!mask && course !== base)) continue;
        const b = new Batch();
        hazard(b, h);
        this.add(h.s - 3, h.s + 3, b.mesh(this.material), mask, v, h);
      }
    }
  }

  private groundProp(h: Hazard, distance: number) {
    const width = h.right - h.left;
    const legs = h.kind === 'pipe' || h.kind === 'awning';
    const depth = h.kind === 'tank' ? width : h.depth;
    const m = this.scratch.matrix;
    const dx = center(h.s);
    const y = h.y + 0.022 - distance * SLOPE;
    const size = legs ? 1.05 : width * 1.45 + 0.48;
    const length = legs ? 0.86 : depth * 1.6 + 0.42;
    m.makeScale(size, length, length);
    m.setPosition(dx + (legs ? h.left : (h.left + h.right) * 0.5), y, -distance);
    this.contacts.setMatrixAt(this.contacts.count++, m);
    if (legs) {
      m.setPosition(dx + h.right, y, -distance);
      this.contacts.setMatrixAt(this.contacts.count++, m);
    }
  }

  resize() {
    const w = this.canvas.clientWidth || 390,
      h = this.canvas.clientHeight || 844;
    this.pipeline.resize(w, h, this.quality.currentTier);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  sample(dt: number) {
    this.monitor.recordFrame(dt * 1000);
    this.quality.update(this.monitor.getFrameMsP95(), dt, this.monitor.sampleCount);
  }

  getGraphicsInfo() {
    return this.pipeline.inspect();
  }

  getMetrics() {
    this.monitor.fillSnapshot(this.stats);
    return this.stats;
  }

  reset() {
    this.prevTime = -1;
    this.debugPose = null;
    this.monitor.resetSamples();
  }

  private frameCamera(race: AraraRace, dt: number) {
    const a = race.player,
      s = a.local;
    const motion = this.reduced ? 0 : 1;
    const portrait = clamp((1 - this.cam.aspect) * 2, 0, 1);
    const ease = this.prevTime < 0 ? 1 : 1 - Math.exp(-dt * 10);
    const wallTarget = a.motion === 'wall' ? 1 :
      a.qte === 'kick' ? clamp(1-(a.time-a.kickTime)*2,0,1) : 0;
    this.onWall += (wallTarget - this.onWall) * ease;
    const wall = this.onWall;
    const fork = clamp(Math.min((s-24)/12,(69-s)/12),0,1);
    const reunion = race.duel && a.distance < LENGTH
      ? clamp(Math.min((s-82)/9,(120-s)/12, (5-Math.abs(a.distance-race.rival.distance))/2),0,1)
      : 0;
    const middle = (a.x+race.rival.x)*0.5;
    const burst = a.qte === 'kick' && a.time-a.kickTime <= 0.05;
    const start = race.duel ? clamp(1 - a.distance / 40, 0, 1) : 0;
    const targetX = -start*0.9 + a.x*(0.82+portrait*0.12) - wall*(0.84+0.49*motion);
    this.camX += (targetX + (middle-targetX)*reunion - this.camX)*ease;
    this.camY += (clamp(a.y, -2.9, 4.5) * 0.78 - this.camY) * ease;
    const fov =
      55 +
      portrait * 10 +
      clamp(a.speed - 14, 0, 10) * 0.58 * motion +
      (wall*9 + fork*4 + reunion*7 + (a.boost > 0 ? 3 : 0) - (burst ? 5:0)) * motion;
    this.cam.fov += (fov - this.cam.fov) * ease;
    const back = 5.25 + portrait*1.03 + (wall*2.25 + fork*1.35 + reunion*3.9)*(0.78+motion*0.22);
    const road = center(s);
    this.cam.position.set(
      road + this.camX,
      3.29 + portrait * 0.47 + this.camY + wall * 1.34 + fork * 0.88 + reunion*0.71 - 0.115 * a.impact * motion,
      back,
    );
    this.cam.lookAt(
      road +
        (center(s + 10) - road) * 0.55 +
        a.x * 0.69 * (1-reunion) + middle*reunion +
        wall * -0.56 -
        start * 0.5 +
        clamp(a.vx * 0.04, -0.35, 0.35),
      0.81 + 0.48*this.camY - wall*1.7 - fork*0.5,
      -9.6,
    );
    this.cam.rotateZ((wall*0.09-a.vx*0.004 + (burst ? 0.035:0)) * motion);
    if (this.debugPose) {
      this.cam.position.fromArray(this.debugPose.position);
      this.cam.lookAt(...this.debugPose.lookAt);
      this.cam.fov = this.debugPose.fovDeg;
    }
    this.cam.position.y -= s * SLOPE;
    this.cam.position.z -= s;
    this.cam.updateProjectionMatrix();
    // A curva dos reservatórios vira a vista para a baía. A composição
    // retorna ao ponto inicial sem corte quando a pista muda de origem.
    const bay = Math.sin((s * Math.PI) / LENGTH) ** 4 * motion;
    const v = Math.min(0.61 - 0.075 * bay, 2 / this.cam.aspect);
    const u = Math.min(1, this.cam.aspect * v * 0.5);
    this.sky.repeat.set(u, v);
    this.sky.offset.set(
      clamp(0.62 - u * 0.5 - 0.169 * bay + this.camX * 0.003 * motion, 0, 1 - u),
      clamp(0.51 - v * 0.7 - 0.13 * bay, 0, 1 - v),
    );
  }

  render(race: AraraRace) {
    const a = race.player,
      s = a.local,
      b = race.rival,
      lap = a.lap;
    const dt = Math.max(0, a.time - this.prevTime);
    this.frameCamera(race, dt);
    this.prevTime = a.time;
    const quality = this.quality.currentPreset;
    const compact = quality.tier === 'low' || quality.tier === 'minimal';
    const far = compact ? 74 : 112;
    this.contacts.count = 0;
    for (let i = 0; i < this.sectors.length; i++) {
      const part = this.sectors[i]!;
      const offset = part.end < s - 9 ? 1 : part.start > s + far ? -1 : 0;
      const z = part.start + offset * LENGTH - s;
      const index = Math.max(0, lap + offset);
      part.mesh.visible =
        z < far &&
        part.end + offset * LENGTH > s - 9 &&
        (courseAt(race.seed, index).variant & part.mask) === part.value;
      // O obstáculo ultrapassado não pode ficar entre a câmera e o atleta.
      if (part.obstacle && z < -3.9) part.mesh.visible = false;
      if (part.mesh.visible) {
        placeLap(part.mesh, offset);
        if (part.obstacle && z < 35)
          this.groundProp(part.obstacle, part.obstacle.s + offset * LENGTH);
        if (part.street && part.mesh instanceof SceneryMesh) {
          part.mesh.setDetail(z, compact);
          part.mesh.castShadow = z < 38 && !compact;
        }
      }
    }
    this.contacts.visible = this.contacts.count > 0;
    if (this.contacts.visible) this.contacts.instanceMatrix.needsUpdate = true;
    // Abrir a cobertura só quando a câmera segue o resgate pela marquise.
    if (this.bridge) {
      const underneath =
        s > 87 &&
        s < 113 &&
        a.x > 0.65 &&
        (a.y < 0 || (s >= 106 && this.bridge.material === this.cutaway));
      this.bridge.material = underneath ? this.cutaway : this.material;
    }
    const gap = b.distance - a.distance;
    const visible = race.duel && a.distance < LENGTH + 18 && gap > -4 && gap < 65;
    this.rival.root.visible = this.rival.shadow.visible = visible;
    this.player.pose(a, s, 1, quality.outlineEnabled);
    if (visible) {
      const overlap = clamp(Math.abs(a.x - b.x) * 0.75 + Math.max(0, gap) * 0.36, 0.2, 1);
      this.rival.pose(b, s + gap, overlap, quality.outlineEnabled);
    }
    this.train.visible = s < 96;
    if (this.train.visible) {
      const elapsed = lap ? (s - 48) / a.speed : race.trainAt < 0 ? -1 : a.time - race.trainAt;
      this.train.position.set((elapsed - 1.56) * 15, -6.23 - 79 * SLOPE, -79);
    }
    this.people.visible = s > 25 && s < 93 && !compact;
    if (this.people.visible)
      for (let i = 0; i < this.people.children.length; i++) {
        const z = 80 + i * 1.32,
          person = this.people.children[i]!;
        person.position.set(
          center(z) - 6.18,
          0.38 + Math.sin(a.time * 7 + i) * 0.13 - z * SLOPE,
          -z,
        );
        person.rotation.y = Math.atan2(s - z, 7);
      }
    const spray = a.vaultStyle || a.qte === 'kick' || a.motion === 'wall';
    const burst = spray || a.boost > 0 || (race.result !== '' && a.distance < 385);
    this.confetti.visible = burst && !this.reduced;
    if (this.confetti.visible) {
      this.confetti.count = Math.min(spray ? 18 : 40, quality.particleBudget);
      for (let i = 0; i < this.confetti.count; i++) {
        const t = (a.time * 1.8 + i * 0.618) % 1;
        if (spray) {
          const wall = a.motion==='wall';
          const span = wall || a.vaultStyle ? 0.27 : 1.18;
          this.scratch.position.set(center(s)+a.x+(wall?0.36:(i%2 ? 1:-1)*span*(0.4+t)),
            a.y-s*SLOPE + 0.2+0.22*(i%4)-t*0.59,-s+t*2.4);
          this.scratch.scale.set(0.82,1+t*3,0.8);
          this.scratch.rotation.set(-1.35,0,0.13*Math.sin(i));
        } else {
          this.scratch.scale.set(1,1,1);
          this.scratch.position.set(
          center(s) + a.x + (i % 2 ? 1 : -1) * (0.38 + t * ((i % 4) + 1)),
          a.y - s * SLOPE + 0.1 + Math.sin(t * Math.PI) * ((i % 5) + 1) * 0.58,
          -s + t * 3.2 - 0.7,
        );
        this.scratch.rotation.set(t * 12, i, t * 8);
        }
        this.scratch.updateMatrix();
        this.confetti.setMatrixAt(i, this.scratch.matrix);
      }
      this.confetti.instanceMatrix.needsUpdate = true;
    }
    for (let i=0; i<this.marks.length; i++) {
      const item = this.marks[i]!;
      if (item.mesh.visible) item.mark.update(item.mesh.geometry.getAttribute('position'),a.speed);
    }
    this.pipeline.render(center(s), -s * SLOPE, -s);
    const info = this.renderer.info.render;
    this.monitor.setRenderStats(info.calls, info.triangles);
    this.monitor.setCurrentTier(quality.tier);
  }

  dispose() {
    this.pipeline.dispose();
    this.sky.dispose();
    this.paint.dispose();
    const materials = new Set<T.Material>([this.material, this.cutaway]);
    const geometries = new Set<T.BufferGeometry>();
    this.scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        geometries.add(o.geometry);
        materials.add(o.material);
      }
    });
    for (const geometry of geometries) geometry.dispose();
    for (const mat of materials) {
      if (mat instanceof T.MeshBasicMaterial) mat.alphaMap?.dispose();
      mat.dispose();
    }
    this.maps.dispose();
    this.confetti.dispose();
    this.contacts.dispose();
    this.renderer.dispose();
  }
}
