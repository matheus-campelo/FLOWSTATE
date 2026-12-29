import * as THREE from 'three';

import { DEFAULT_MOVEMENT_CONTRACT, type RunnerSnapshot } from '../core/contracts';

export interface CameraRigOptions {
  /** Campo de visão mínimo em graus (°) — padrão 60°. */
  readonly fovMinDeg?: number;
  /** Campo de visão máximo em graus (°) — padrão 72°. */
  readonly fovMaxDeg?: number;
  /** Velocidade de referência para `fovMinDeg` em m/s (padrão 12 m/s). */
  readonly speedMinMps?: number;
  /** Velocidade de referência para `fovMaxDeg` em m/s (padrão 28 m/s). */
  readonly speedMaxMps?: number;
  /** Altura base da câmera 3/4 média-alta em metros (padrão 5.6 m). */
  readonly baseHeightMeters?: number;
  /** Distância longitudinal atrás do corredor em metros (padrão 8.4 m). */
  readonly baseDistanceMeters?: number;
  /** Distância de foco à frente do corredor em metros (padrão 16 m). */
  readonly lookAheadMeters?: number;
}

/**
 * Câmera 3/4 média-alta calibrada para leitura clara de 3 faixas × 3 alturas
 * em retrato mobile 9:16, com FOV dinâmico (60° -> 72°), antecipação lateral
 * suave e punch sutil de impacto/stumble/portal (zero alocação por frame).
 */
export class CameraRig {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly fovMinDeg: number;
  private readonly fovMaxDeg: number;
  private readonly speedMinMps: number;
  private readonly speedMaxMps: number;
  private readonly baseHeightMeters: number;
  private readonly baseDistanceMeters: number;
  private readonly lookAheadMeters: number;

  // Estado suavizado pré-alocado (zero-GC).
  private currentX = 0;
  private currentY = 5.6;
  private currentFov = 60;
  private currentRollRad = 0;
  private currentLookX = 0;
  private currentLookY = 1.45;
  private lastLateralX = 0;
  private aspect = 9 / 16;

  // Punch/shake de impacto (decai exponencialmente).
  private punchStrength = 0;
  private punchFovKick = 0;
  private punchTimeSec = 0;

  private readonly targetPos = new THREE.Vector3();
  private readonly targetLook = new THREE.Vector3();

  constructor(camera: THREE.PerspectiveCamera, options: CameraRigOptions = {}) {
    this.camera = camera;
    this.fovMinDeg = options.fovMinDeg ?? DEFAULT_MOVEMENT_CONTRACT.fovMinDeg;
    this.fovMaxDeg = options.fovMaxDeg ?? DEFAULT_MOVEMENT_CONTRACT.fovMaxDeg;
    this.speedMinMps = options.speedMinMps ?? 12;
    this.speedMaxMps = options.speedMaxMps ?? 28;
    this.baseHeightMeters = options.baseHeightMeters ?? 5.6;
    this.baseDistanceMeters = options.baseDistanceMeters ?? 8.4;
    this.lookAheadMeters = options.lookAheadMeters ?? 16;

    this.currentFov = this.fovMinDeg;
    this.currentY = this.baseHeightMeters;
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();
    this.reset();
  }

  /** Ajusta aspect ratio e compensação sutil entre retrato (9:16) e paisagem. */
  setAspect(aspect: number): void {
    if (!Number.isFinite(aspect) || aspect <= 0) {
      return;
    }
    this.aspect = aspect;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Dispara punch de câmera sutil em impacto, stumble ou portal de distrito. */
  triggerPunch(intensity = 0.55, fovKickDeg = 2.5): void {
    const clamped = Math.max(0, Math.min(1.5, intensity));
    if (clamped > this.punchStrength) {
      this.punchStrength = clamped;
    }
    if (Math.abs(fovKickDeg) > Math.abs(this.punchFovKick)) {
      this.punchFovKick = fovKickDeg;
    }
    this.punchTimeSec = 0;
  }

  /** Atualiza câmera a partir do snapshot atual do jogador (zero alocação). */
  update(snapshot: RunnerSnapshot, dtSec: number): void {
    const dt = dtSec > 0 && dtSec < 0.25 ? dtSec : 1 / 60;

    // Antecipação lateral baseada em velocidade X instantânea.
    const lateralVel = dt > 0.0001 ? (snapshot.lateralX - this.lastLateralX) / dt : 0;
    this.lastLateralX = snapshot.lateralX;
    const clampedVelX = Math.max(-16, Math.min(16, lateralVel));
    const lookLeadX = clampedVelX * 0.045;

    // Em retrato muito estreito, afasta e eleva levemente para enquadrar as 3 faixas inteiras.
    const portraitBoost = this.aspect < 0.8 ? Math.min(1.0, (0.8 - this.aspect) / 0.35) : 0;
    const extraBack = portraitBoost * 2.1;
    const extraHeight = portraitBoost * 0.85;

    // Segue jogador com suavização exponencial independente de FPS.
    const followXRate = 1 - Math.exp(-10.5 * dt);
    const followYRate = 1 - Math.exp(-6.5 * dt);
    const fovRate = 1 - Math.exp(-4.5 * dt);
    const rollRate = 1 - Math.exp(-8.0 * dt);

    const desiredCamX = snapshot.lateralX * 0.62;
    // Altura dampened: saltos não balançam o horizonte violentamente, mantendo leitura.
    const clampedRunnerY = Math.max(-2.5, Math.min(6.0, snapshot.y));
    const desiredCamY = this.baseHeightMeters + extraHeight + clampedRunnerY * 0.42;

    this.currentX += (desiredCamX - this.currentX) * followXRate;
    this.currentY += (desiredCamY - this.currentY) * followYRate;

    const desiredLookX = snapshot.lateralX * 0.34 + lookLeadX;
    const desiredLookY = 1.45 + clampedRunnerY * 0.32;
    this.currentLookX += (desiredLookX - this.currentLookX) * followXRate;
    this.currentLookY += (desiredLookY - this.currentLookY) * followYRate;

    // FOV dinâmico 60° -> 72° pela velocidade longitudinal.
    const speedRange = Math.max(1, this.speedMaxMps - this.speedMinMps);
    const speedT = Math.max(0, Math.min(1, (snapshot.speedMps - this.speedMinMps) / speedRange));
    const targetFov =
      this.fovMinDeg + (this.fovMaxDeg - this.fovMinDeg) * speedT + this.punchFovKick;
    this.currentFov += (targetFov - this.currentFov) * fovRate;

    // Inclinação sutil em wall-run ou troca rápida de faixa.
    let targetRollDeg = 0;
    if (snapshot.locomotion === 'special' && snapshot.wallRunSide !== null) {
      targetRollDeg = snapshot.wallRunSide === 'left' ? -4.5 : 4.5;
    } else {
      targetRollDeg = -clampedVelX * 0.14;
      if (targetRollDeg > 2.2) targetRollDeg = 2.2;
      if (targetRollDeg < -2.2) targetRollDeg = -2.2;
    }
    const targetRollRad = (targetRollDeg * Math.PI) / 180;
    this.currentRollRad += (targetRollRad - this.currentRollRad) * rollRate;

    // Decaimento de punch/shake.
    let shakeX = 0;
    let shakeY = 0;
    if (this.punchStrength > 0.005) {
      this.punchTimeSec += dt;
      shakeX = Math.sin(this.punchTimeSec * 48) * this.punchStrength * 0.28;
      shakeY = Math.cos(this.punchTimeSec * 56) * this.punchStrength * 0.22;
      const decay = Math.exp(-9.0 * dt);
      this.punchStrength *= decay;
      this.punchFovKick *= decay;
    } else {
      this.punchStrength = 0;
      this.punchFovKick = 0;
    }

    // Corredor permanece em Z = 0, olhando para frente (-Z).
    this.targetPos.set(
      this.currentX + shakeX,
      this.currentY + shakeY,
      this.baseDistanceMeters + extraBack + speedT * 0.75,
    );
    this.targetLook.set(
      this.currentLookX,
      this.currentLookY,
      -this.lookAheadMeters,
    );

    this.camera.position.copy(this.targetPos);
    this.camera.lookAt(this.targetLook);
    this.camera.rotateZ(this.currentRollRad);

    if (Math.abs(this.camera.fov - this.currentFov) > 0.02) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Reposiciona a câmera instantaneamente para o estado inicial limpo. */
  reset(): void {
    this.currentX = 0;
    this.currentY = this.baseHeightMeters;
    this.currentLookX = 0;
    this.currentLookY = 1.45;
    this.currentFov = this.fovMinDeg;
    this.currentRollRad = 0;
    this.lastLateralX = 0;
    this.punchStrength = 0;
    this.punchFovKick = 0;
    this.punchTimeSec = 0;

    const portraitBoost = this.aspect < 0.8 ? Math.min(1.0, (0.8 - this.aspect) / 0.35) : 0;
    this.camera.position.set(
      0,
      this.baseHeightMeters + portraitBoost * 0.85,
      this.baseDistanceMeters + portraitBoost * 2.1,
    );
    this.camera.lookAt(0, 1.45, -this.lookAheadMeters);
    this.camera.fov = this.fovMinDeg;
    this.camera.updateProjectionMatrix();
  }
}
