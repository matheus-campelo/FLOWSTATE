export {
  URBAN_PALETTE,
  createCueTexture,
  type ToonTextureKind,
} from './toon-material';

export {
  attachOutlineChild,
  computeSmoothedNormals,
  createOutlineMaterial,
  updateOutlineMaterials,
  type OutlineMaterialOptions,
  type OutlineShaderMaterial,
  type OutlineUniformMap,
} from './outline-pass';

export {
  AdaptiveQualityController,
  QUALITY_PRESETS,
  getQualityPreset,
  getTargetFrameBudgetMs,
  type AdaptiveQualityOptions,
  type QualityChangeCallback,
  type QualityChangeReason,
} from './quality-presets';

export { PerfMonitor } from './perf-monitor';

export { CameraRig, type CameraRigOptions } from './camera-rig';

export {
  WorldRenderer,
  type ActiveChunkView,
  type DebugSceneInfo,
  type WorldRendererOptions,
} from './world-renderer';
