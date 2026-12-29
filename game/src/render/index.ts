export {
  HALFTONE_GLSL_SNIPPET,
  ORLA_SKATE_PALETTE,
  URBAN_PALETTE,
  attachInlineHalftone,
  createCueTexture,
  createSharedHalftoneUniforms,
  createToonMaterial,
  setToonHalftoneEnabled,
  updateToonLighting,
  updateToonMaterialUniforms,
  type SharedHalftoneUniforms,
  type ToonMaterialOptions,
  type ToonShaderMaterial,
  type ToonTextureKind,
  type ToonUniformMap,
  type ToonUniformPatch,
  type ZonePalette,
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

export { VfxPool, type VfxPoolOptions } from './vfx-pool';

export {
  WorldRenderer,
  type ActiveChunkView,
  type DebugSceneInfo,
  type WorldRendererOptions,
} from './world-renderer';
