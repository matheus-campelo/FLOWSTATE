import { describe, expect, it } from 'vitest';
import {
  DEATH_CAUSE_MESSAGES,
  DEFAULT_PARKOUR_PROFILE,
  LANE_MASK,
  createLocalBestStore,
  createRunnerHfsm,
  type ActiveChunkEntry,
  type ChunkDescriptor,
  type MovementProfile,
} from './index';

const DT = 1 / 60;

function makeChunk(
  id: string,
  overrides: Partial<ChunkDescriptor> = {},
): ChunkDescriptor {
  return {
    id,
    modality: 'parkour',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 40,
    difficultyBand: 1,
    obstacles: [],
    collectibles: [],
    surfaces: [],
    ...overrides,
  };
}

describe('RunnerHfsm', () => {
  it('switches discrete lanes in 0.12 s and reuses the same snapshot reference', () => {
    const hfsm = createRunnerHfsm();
    hfsm.startRun(42);
    const snapRef = hfsm.getSnapshot();

    hfsm.inputBuffer.push('swipe_right', 0);
    hfsm.step(DT);
    expect(hfsm.getSnapshot()).toBe(snapRef); // Zero-GC snapshot
    expect(snapRef.laneIndex).toBe(2);
    expect(snapRef.lateralX).toBeGreaterThan(0);

    // Após 0.12 s total, chega exatamente na faixa direita (+2.4 m).
    for (let i = 0; i < 8; i += 1) {
      hfsm.step(DT);
    }
    expect(snapRef.lateralX).toBeCloseTo(DEFAULT_PARKOUR_PROFILE.laneWidthMeters, 3);
  });

  it('executes jump with coyote time (100 ms) when leaving a gap edge', () => {
    const hfsm = createRunnerHfsm();
    hfsm.startRun(1);

    const gapChunk = makeChunk('c_gap', {
      obstacles: [
        {
          id: 'gap_1',
          kind: 'gap',
          laneMask: LANE_MASK.ALL,
          zOffsetMeters: 0.1,
          yOffsetMeters: 0,
          widthMeters: 7.2,
          heightMeters: 1,
          lengthMeters: 8,
        },
      ],
    });
    const active: ActiveChunkEntry[] = [{ chunk: gapChunk, zStartMeters: 0 }];

    // Primeiro passo entra na fenda e concede coyote time (100 ms).
    hfsm.step(DT, active);
    expect(hfsm.getSnapshot().locomotion).toBe('airborne');
    expect(hfsm.inputBuffer.hasCoyote()).toBe(true);

    // Avança 60 ms (ainda dentro da janela de 100 ms) e salta.
    for (let i = 0; i < 3; i += 1) {
      hfsm.step(DT, active);
    }
    hfsm.inputBuffer.push('swipe_up', hfsm.getSnapshot().elapsedRunSec);
    hfsm.step(DT, active);
    expect(hfsm.getSnapshot().vy).toBeGreaterThan(0);
    expect(hfsm.inputBuffer.hasCoyote()).toBe(false);
  });

  it('executes buffered jump immediately upon landing (170 ms buffer)', () => {
    const hfsm = createRunnerHfsm();
    hfsm.startRun(1);

    let jumpCount = 0;
    hfsm.eventBus.on('player:jump', () => {
      jumpCount += 1;
    });

    hfsm.inputBuffer.push('swipe_up', 0);
    hfsm.step(DT);
    expect(jumpCount).toBe(1);

    // Simula até perto de tocar o chão e envia swipe_up antecipado.
    while (hfsm.getSnapshot().y > 0.4 || hfsm.getSnapshot().vy > 0) {
      hfsm.step(DT);
    }
    hfsm.inputBuffer.push('swipe_up', hfsm.getSnapshot().elapsedRunSec);
    // Avança alguns passos para pousar e consumir buffer.
    for (let i = 0; i < 10; i += 1) {
      hfsm.step(DT);
    }
    expect(jumpCount).toBe(2);
  });

  it('performs automatic vault on vault_box with 45 ms hit-stop', () => {
    const hfsm = createRunnerHfsm();
    hfsm.startRun(1);

    let vaulted = false;
    let hitStopDuration = 0;
    hfsm.eventBus.on('player:vault', () => {
      vaulted = true;
    });
    hfsm.eventBus.on('hitstop:trigger', (ev) => {
      hitStopDuration = ev.durationSec;
    });

    const chunk = makeChunk('c_vault', {
      obstacles: [
        {
          id: 'vault_1',
          kind: 'vault_box',
          laneMask: LANE_MASK.CENTER,
          zOffsetMeters: 2.0,
          yOffsetMeters: 0,
          widthMeters: 1.8,
          heightMeters: 1.0,
          lengthMeters: 1.2,
          vaultable: true,
        },
      ],
    });
    const active: ActiveChunkEntry[] = [{ chunk, zStartMeters: 0 }];

    hfsm.inputBuffer.push('swipe_up', 0);
    hfsm.step(DT, active);
    expect(vaulted).toBe(true);
    expect(hitStopDuration).toBeCloseTo(0.045, 4);

    // Durante hit-stop (45 ms), a distância fica congelada nos 3 passos de 16.67 ms (50 ms).
    const frozenDist = hfsm.getSnapshot().distanceMeters;
    hfsm.step(DT, active);
    expect(hfsm.getSnapshot().distanceMeters).toBe(frozenDist);
    hfsm.step(DT, active);
    expect(hfsm.getSnapshot().distanceMeters).toBe(frozenDist);
    hfsm.step(DT, active);
    expect(hfsm.getSnapshot().distanceMeters).toBe(frozenDist);
    expect(hfsm.blackboard.hitStop.active).toBe(false);
    // No 4º passo, retoma movimento normal.
    hfsm.step(DT, active);
    expect(hfsm.getSnapshot().distanceMeters).toBeGreaterThan(frozenDist);
  });

  it('slides under high_beam and dies with overhead_collision when standing', () => {
    const beamChunk = makeChunk('c_beam', {
      obstacles: [
        {
          id: 'beam_1',
          kind: 'high_beam',
          laneMask: LANE_MASK.CENTER,
          zOffsetMeters: 0.5,
          yOffsetMeters: 1.0,
          widthMeters: 2.2,
          heightMeters: 1.0,
          lengthMeters: 2.0,
          slideUnderClearanceMeters: 1.0,
        },
      ],
    });
    const active: ActiveChunkEntry[] = [{ chunk: beamChunk, zStartMeters: 0 }];

    // Deslizando passa limpo.
    const slideRun = createRunnerHfsm();
    slideRun.startRun(1);
    slideRun.inputBuffer.push('swipe_down', 0);
    for (let i = 0; i < 20; i += 1) {
      slideRun.step(DT, active);
    }
    expect(slideRun.getSnapshot().locomotion).not.toBe('dead');

    // Em pé morre com overhead_collision explicada em PT-BR.
    const standRun = createRunnerHfsm();
    standRun.startRun(1);
    for (let i = 0; i < 10; i += 1) {
      standRun.step(DT, active);
    }
    expect(standRun.getSnapshot().locomotion).toBe('dead');
    expect(standRun.getSnapshot().deathCause?.code).toBe('overhead_collision');
    expect(standRun.getSnapshot().deathCause?.reasonPtBr).toBe(
      DEATH_CAUSE_MESSAGES.overhead_collision.reasonPtBr,
    );
  });

  it('applies soft stumble (<0.18 m graze), resets combo, and kills on 2nd graze in 3s', () => {
    const hfsm = createRunnerHfsm();
    hfsm.startRun(1);

    let stumbleEvents = 0;
    hfsm.eventBus.on('player:stumble', () => {
      stumbleEvents += 1;
    });

    // Posiciona jogador levemente deslocado para gerar penetração lateral de ~0.10 m (<0.18 m).
    // Obstáculo no centro com widthMeters=1.8 -> borda direita = +0.90.
    // Player halfWidth=0.35 -> para overlap de 0.10 m, playerX = 0.90 + 0.35 - 0.10 = 1.15.
    hfsm.blackboard.lateralX = 1.15;

    const chunk = makeChunk('c_stumble', {
      obstacles: [
        {
          id: 'wall_a',
          kind: 'full_wall',
          laneMask: LANE_MASK.CENTER,
          zOffsetMeters: 0.4,
          yOffsetMeters: 0,
          widthMeters: 1.8,
          heightMeters: 2.5,
          lengthMeters: 1.0,
        },
        {
          id: 'wall_b',
          kind: 'full_wall',
          laneMask: LANE_MASK.CENTER,
          zOffsetMeters: 3.0,
          yOffsetMeters: 0,
          widthMeters: 1.8,
          heightMeters: 2.5,
          lengthMeters: 1.0,
        },
      ],
    });
    const active: ActiveChunkEntry[] = [{ chunk, zStartMeters: 0 }];

    // 1ª raspagem: sobrevive, abre janela de 3.0 s.
    for (let i = 0; i < 6; i += 1) {
      hfsm.step(DT, active);
    }
    expect(stumbleEvents).toBe(1);
    expect(hfsm.getSnapshot().isStumbled).toBe(true);
    expect(hfsm.getSnapshot().locomotion).not.toBe('dead');
    expect(hfsm.getSnapshot().stumbleRemainingSec).toBeGreaterThan(2.5);

    // 2ª raspagem dentro da janela de 3.0 s: morte fatal por double_stumble.
    for (let i = 0; i < 20; i += 1) {
      hfsm.step(DT, active);
    }
    expect(hfsm.getSnapshot().locomotion).toBe('dead');
    expect(hfsm.getSnapshot().deathCause?.code).toBe('double_stumble');
    expect(hfsm.getSnapshot().deathCause?.reasonPtBr).toBe(
      DEATH_CAUSE_MESSAGES.double_stumble.reasonPtBr,
    );
  });

  it('activates wall-run on marked panel and extends duration when hold is active', () => {
    const wallChunk = makeChunk('c_wall', {
      lengthMeters: 60,
      obstacles: [
        {
          id: 'wr_1',
          kind: 'wall_run_panel',
          laneMask: LANE_MASK.RIGHT,
          zOffsetMeters: 0.2,
          yOffsetMeters: 0.5,
          widthMeters: 0.4,
          heightMeters: 3.0,
          lengthMeters: 30,
          wallRunSide: 'right',
        },
      ],
    });
    const active: ActiveChunkEntry[] = [{ chunk: wallChunk, zStartMeters: 0 }];

    // Sem hold: termina em ~0.8 s (metade de wallRunDurationSec=1.6).
    const noHold = createRunnerHfsm();
    noHold.startRun(1);
    let noHoldDur = 0;
    noHold.eventBus.on('player:wall_run_end', (ev) => {
      noHoldDur = ev.durationSec;
    });
    noHold.inputBuffer.push('swipe_right', 0);
    for (let i = 0; i < 90; i += 1) {
      noHold.step(DT, active);
    }
    expect(noHoldDur).toBeCloseTo(DEFAULT_PARKOUR_PROFILE.wallRunDurationSec * 0.5, 1);

    // Com hold: estende até wallRunDurationSec=1.6 s completo.
    const withHold = createRunnerHfsm();
    withHold.startRun(1);
    let withHoldDur = 0;
    withHold.eventBus.on('player:wall_run_end', (ev) => {
      withHoldDur = ev.durationSec;
    });
    withHold.inputBuffer.push('hold_start', 0);
    withHold.inputBuffer.push('swipe_right', 0.001);
    for (let i = 0; i < 110; i += 1) {
      withHold.step(DT, active);
    }
    expect(withHoldDur).toBeCloseTo(DEFAULT_PARKOUR_PROFILE.wallRunDurationSec, 1);
    expect(withHoldDur).toBeGreaterThan(noHoldDur);
  });

  it('collects coins and detects near-miss (<0.35 m) increasing combo', () => {
    const hfsm = createRunnerHfsm();
    hfsm.startRun(1);

    let nearMissFired = false;
    hfsm.eventBus.on('player:near_miss', (ev) => {
      nearMissFired = true;
      expect(ev.clearanceMeters).toBeLessThan(0.35);
    });

    // Coloca jogador a 0.25 m da borda direita do obstáculo central (borda=0.90, halfW=0.35 -> x=1.50).
    hfsm.blackboard.lateralX = 1.5;
    const chunk = makeChunk('c_nm', {
      obstacles: [
        {
          id: 'obs_nm',
          kind: 'full_wall',
          laneMask: LANE_MASK.CENTER,
          zOffsetMeters: 0.4,
          yOffsetMeters: 0,
          widthMeters: 1.8,
          heightMeters: 2.5,
          lengthMeters: 1.0,
        },
      ],
      collectibles: [
        {
          id: 'coin_1',
          kind: 'coin',
          laneIndex: 1,
          lateralOffsetMeters: 1.5,
          zOffsetMeters: 0.6,
          yOffsetMeters: 1.0,
          value: 1,
          isBreadcrumb: true,
        },
      ],
    });

    const active: ActiveChunkEntry[] = [{ chunk, zStartMeters: 0 }];
    for (let i = 0; i < 15; i += 1) {
      hfsm.step(DT, active);
    }
    expect(hfsm.getSnapshot().coins).toBe(1);
    expect(nearMissFired).toBe(true);
    expect(hfsm.getSnapshot().comboCount).toBeGreaterThanOrEqual(1);
  });

  it('supports continuous_carve lateral control mode for future modalities', () => {
    const surfProfile: MovementProfile = {
      ...DEFAULT_PARKOUR_PROFILE,
      modality: 'surf',
      lateralMode: 'continuous_carve',
      laneSwitchDurationSec: 0.18,
    };
    const hfsm = createRunnerHfsm({ profile: surfProfile });
    hfsm.startRun(1);
    hfsm.setCarveInput(1);
    for (let i = 0; i < 15; i += 1) {
      hfsm.step(DT);
    }
    expect(hfsm.getSnapshot().lateralX).toBeGreaterThan(0.5);
    expect(hfsm.getSnapshot().modality).toBe('surf');
  });

  it('triggers floating origin rebase at 1000 m and district portal with 45 ms hit-stop', () => {
    const hfsm = createRunnerHfsm();
    hfsm.startRun(1);

    let rebasedMeters = 0;
    let portalCount = 0;
    hfsm.eventBus.on('track:floating_origin_rebase', (ev) => {
      rebasedMeters += ev.shiftMeters;
    });
    hfsm.eventBus.on('track:district_portal', () => {
      portalCount += 1;
    });

    // Posiciona próximo de 1000 m e avança 1 passo.
    hfsm.blackboard.worldZ = 999.9;
    hfsm.blackboard.distanceMeters = 999.9;
    hfsm.step(DT);
    expect(rebasedMeters).toBe(1000);
    expect(hfsm.getLastOriginShiftMeters()).toBe(1000);
    expect(hfsm.getSnapshot().originOffsetMeters).toBe(1000);

    // Simula até cruzar o portal de 36 s.
    hfsm.blackboard.elapsedRunSec = 35.99;
    hfsm.step(DT);
    expect(portalCount).toBe(1);
    expect(hfsm.blackboard.hitStop.active).toBe(true);
    expect(hfsm.blackboard.hitStop.durationSec).toBeCloseTo(0.045, 4);
  });

  it('persists local best score via injectable storage and memory fallback', () => {
    const data = new Map<string, string>();
    const store = createLocalBestStore({
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => {
        data.set(k, v);
      },
      removeItem: (k) => {
        data.delete(k);
      },
    });
    expect(store.getBest()).toBe(0);
    expect(store.submitRun(120)).toEqual({ best: 120, isNewRecord: true });
    expect(store.submitRun(95)).toEqual({ best: 120, isNewRecord: false });
    store.clear();
    expect(store.getBest()).toBe(0);

    // Fallback em memória (sem localStorage).
    const memStore = createLocalBestStore(null);
    expect(memStore.submitRun(250)).toEqual({ best: 250, isNewRecord: true });
    expect(memStore.getBest()).toBe(250);
  });

  it('kills with gap_fall without teleporting across 14, 18, and 24 m/s speeds', () => {
    const scenarios = [
      { speed: 14, gapLen: 4.2 },
      { speed: 18, gapLen: 5.0 },
      { speed: 24, gapLen: 6.4 },
      { speed: 24, gapLen: 4.2 },
    ];

    for (const { speed, gapLen } of scenarios) {
      const profile: MovementProfile = {
        ...DEFAULT_PARKOUR_PROFILE,
        baseSpeedMps: speed,
        maxSpeedMps: speed,
      };
      const hfsm = createRunnerHfsm({ profile });
      hfsm.startRun(1);

      const gapChunk = makeChunk(`c_gap_${speed}_${gapLen}`, {
        lengthMeters: 30,
        obstacles: [
          {
            id: 'g1',
            kind: 'gap',
            laneMask: LANE_MASK.ALL,
            zOffsetMeters: 2,
            yOffsetMeters: -4,
            widthMeters: 2.2,
            heightMeters: 4,
            lengthMeters: gapLen,
          },
        ],
      });
      const active: ActiveChunkEntry[] = [
        { chunk: gapChunk, zStartMeters: 0, instanceId: 10 },
      ];

      for (let i = 0; i < 60; i += 1) {
        hfsm.step(DT, active);
        if (hfsm.getSnapshot().locomotion === 'dead') {
          break;
        }
      }

      expect(hfsm.getSnapshot().locomotion).toBe('dead');
      expect(hfsm.getSnapshot().deathCause?.code).toBe('gap_fall');
      expect(hfsm.getSnapshot().y).toBeLessThan(-0.3);
    }
  });

  it('deduplicates collectibles and grazed/vaulted obstacles per instanceId when reusing a ChunkDescriptor', () => {
    const hfsm = createRunnerHfsm();
    hfsm.startRun(1);

    const sharedChunk = makeChunk('c_reused', {
      lengthMeters: 20,
      obstacles: [
        {
          id: 'wall_static',
          kind: 'full_wall',
          laneMask: LANE_MASK.CENTER,
          zOffsetMeters: 6,
          yOffsetMeters: 0,
          widthMeters: 1.8,
          heightMeters: 2.5,
          lengthMeters: 1.0,
        },
      ],
      collectibles: [
        {
          id: 'coin_static',
          kind: 'coin',
          laneIndex: 1,
          lateralOffsetMeters: 0,
          zOffsetMeters: 2,
          yOffsetMeters: 0.9,
          value: 1,
          isBreadcrumb: true,
        },
      ],
    });

    // Posiciona com penetração lateral ~0.10 m para raspar na parede (soft stumble na 1ª instância).
    hfsm.blackboard.lateralX = 1.15;
    // Garante que a moeda seja coletada mesmo deslocado lateralmente (0.85 m -> lateralOffset).
    const coinChunk = makeChunk('c_reused_coins', {
      lengthMeters: 20,
      collectibles: [
        {
          id: 'coin_same',
          kind: 'coin',
          laneIndex: 1,
          zOffsetMeters: 2,
          yOffsetMeters: 0.9,
          value: 1,
          isBreadcrumb: true,
        },
      ],
    });

    const coinEntries: ActiveChunkEntry[] = [
      { chunk: coinChunk, zStartMeters: 0, instanceId: 1 },
      { chunk: coinChunk, zStartMeters: 20, instanceId: 2 },
    ];
    hfsm.blackboard.lateralX = 0;
    for (let i = 0; i < 120; i += 1) {
      hfsm.step(DT, coinEntries);
    }
    expect(hfsm.getSnapshot().coins).toBe(2);
    expect(hfsm.isCollectibleCollected(1, 0)).toBe(true);
    expect(hfsm.isCollectibleCollected(2, 0)).toBe(true);
    expect(hfsm.isCollectibleCollected(3, 0)).toBe(false);

    // Agora testa reuso de obstáculo: 1ª instância raspa (soft stumble), 2ª instância NÃO é fantasma e mata (double_stumble).
    const hfsmObs = createRunnerHfsm();
    hfsmObs.startRun(2);
    hfsmObs.blackboard.lateralX = 1.15;
    const obsEntries: ActiveChunkEntry[] = [
      { chunk: sharedChunk, zStartMeters: 0, instanceId: 10 },
      { chunk: sharedChunk, zStartMeters: 12, instanceId: 11 },
    ];
    let stumbles = 0;
    hfsmObs.eventBus.on('player:stumble', () => {
      stumbles += 1;
    });
    for (let i = 0; i < 120; i += 1) {
      hfsmObs.step(DT, obsEntries);
      if (hfsmObs.getSnapshot().locomotion === 'dead') {
        break;
      }
    }
    expect(stumbles).toBe(1);
    expect(hfsmObs.getSnapshot().locomotion).toBe('dead');
    expect(hfsmObs.getSnapshot().deathCause?.code).toBe('double_stumble');
  });

  it('requires adjacency for wall-run, aligns to wall lane, and ends at panel end Z', () => {
    const wallChunk = makeChunk('c_wall_bounds', {
      lengthMeters: 40,
      obstacles: [
        {
          id: 'wr_right',
          kind: 'wall_run_panel',
          laneMask: LANE_MASK.RIGHT,
          zOffsetMeters: 0.5,
          yOffsetMeters: 0.5,
          widthMeters: 0.4,
          heightMeters: 3.0,
          lengthMeters: 6.0,
          wallRunSide: 'right',
        },
      ],
    });
    const active: ActiveChunkEntry[] = [
      { chunk: wallChunk, zStartMeters: 0, instanceId: 5 },
    ];

    // Da faixa esquerda (oposta à parede direita), NÃO deve engatar wall-run.
    const farRun = createRunnerHfsm();
    farRun.startRun(1);
    farRun.blackboard.laneIndex = 0;
    farRun.blackboard.targetLaneIndex = 0;
    farRun.blackboard.fromLaneIndex = 0;
    farRun.blackboard.lateralX = -DEFAULT_PARKOUR_PROFILE.laneWidthMeters;
    let farStarted = false;
    farRun.eventBus.on('player:wall_run_start', () => {
      farStarted = true;
    });
    farRun.inputBuffer.push('swipe_right', 0);
    for (let i = 0; i < 15; i += 1) {
      farRun.step(DT, active);
    }
    expect(farStarted).toBe(false);

    // Da faixa central (adjacente), engata, alinha à faixa direita (+2.2 m) e encerra ao passar obsZEnd (6.5 + 0.35).
    const adjRun = createRunnerHfsm();
    adjRun.startRun(1);
    let endZ = 0;
    let ended = false;
    adjRun.eventBus.on('player:wall_run_end', () => {
      ended = true;
      endZ = adjRun.blackboard.worldZ;
    });
    adjRun.inputBuffer.push('hold_start', 0);
    adjRun.inputBuffer.push('swipe_right', 0.001);
    adjRun.step(DT, active);
    expect(adjRun.getSnapshot().wallRunSide).toBe('right');
    expect(adjRun.getSnapshot().laneIndex).toBe(2);
    expect(adjRun.blackboard.targetLaneIndex).toBe(2);
    expect(adjRun.getSnapshot().lateralX).toBeCloseTo(
      DEFAULT_PARKOUR_PROFILE.laneWidthMeters,
      4,
    );

    for (let i = 0; i < 60; i += 1) {
      adjRun.step(DT, active);
    }
    expect(ended).toBe(true);
    expect(adjRun.getSnapshot().wallRunSide).toBeNull();
    // 6.5 m é o fim do painel; deve encerrar logo após obsZEnd + 0.35 m (antes do fim de hold de 1.6 s).
    expect(endZ).toBeGreaterThanOrEqual(6.85);
    expect(endZ).toBeLessThan(8.0);
  });

  it('triggers track:district_portal, 45 ms hit-stop, and DifficultyCurve.notifyPortalCrossed when crossing a physical portal chunk', () => {
    const hfsm = createRunnerHfsm({
      difficultyConfig: {
        safeIntroSec: 6,
        postPortalBreatherSec: 5,
        rampSec: 20,
        climaxSec: 10,
        speedFloorStepRatio: 0.14,
        speedCeilingStepRatio: 0.15,
        initialSpeedCeilingRatio: 0.55,
        initialDensityFloor: 0.25,
        initialDensityCeiling: 0.72,
        densityFloorStep: 0.08,
        densityCeilingStep: 0.09,
        portalTriggeredByTrack: true,
      },
    });
    hfsm.startRun(1);

    const portalChunk = makeChunk('pk_portal', {
      lengthMeters: 16,
      isDistrictPortal: true,
    });
    const active: ActiveChunkEntry[] = [
      { chunk: portalChunk, zStartMeters: 10, instanceId: 77 },
    ];

    let portalCount = 0;
    let lastDistrict = -1;
    hfsm.eventBus.on('track:district_portal', (ev) => {
      portalCount += 1;
      lastDistrict = ev.districtIndex;
      // Simula listener de app chamando notifyPortalCrossed() novamente (idempotente).
      hfsm.difficultyCurve.notifyPortalCrossed();
    });

    // Avança até cruzar a linha central do portal (z = 10 + 8 = 18 m).
    for (let i = 0; i < 120; i += 1) {
      hfsm.step(DT, active);
      if (portalCount > 0) {
        break;
      }
    }

    expect(portalCount).toBe(1);
    expect(lastDistrict).toBe(1);
    expect(hfsm.getSnapshot().districtIndex).toBe(1);
    expect(hfsm.difficultyCurve.getDistrictIndex()).toBe(1);
    expect(hfsm.blackboard.hitStop.active).toBe(true);
    expect(hfsm.blackboard.hitStop.durationSec).toBeCloseTo(0.045, 4);
    expect(hfsm.getSnapshot().isInBreather).toBe(true);
    expect(hfsm.getSnapshot().invulnRemainingSec).toBeGreaterThan(0);

    // Continua correndo além do portal: não deve re-disparar para o mesmo instanceId.
    for (let i = 0; i < 40; i += 1) {
      hfsm.step(DT, active);
    }
    expect(portalCount).toBe(1);
  });

  it('keeps DEFAULT_PARKOUR_PROFILE synced with canonical PARKOUR_PROFILE constants', () => {
    expect(DEFAULT_PARKOUR_PROFILE.laneWidthMeters).toBe(2.2);
    expect(DEFAULT_PARKOUR_PROFILE.jumpVelocityMps).toBe(13.5);
    expect(DEFAULT_PARKOUR_PROFILE.gravityMps2).toBe(34);
    expect(DEFAULT_PARKOUR_PROFILE.wallRunDurationSec).toBe(1.6);
  });
});
