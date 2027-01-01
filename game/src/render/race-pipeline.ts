import * as T from 'three';
// r188: RGBELoader é um alias obsoleto de HDRLoader, que lê o mesmo RGBE.
import { HDRLoader as RGBELoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import type { PerformanceTier } from '../core/contracts';
import { QUALITY_PRESETS } from './quality-presets';

export const LIGHTING_PRESETS = {
  ultra: { shadow: 1536, maxPixels: 2073600, bloom: true },
  high: { shadow: 1024, maxPixels: 1440000, bloom: true },
  medium: { shadow: 768, maxPixels: 960000, bloom: false },
  low: { shadow: 512, maxPixels: 640000, bloom: false },
  minimal: { shadow: 0, maxPixels: 400000, bloom: false },
} as const;

export function pixelRatio(tier: PerformanceTier, width: number, height: number, dpr: number) {
  return Math.min(
    Math.min(dpr, 2) * QUALITY_PRESETS[tier].renderScale,
    Math.sqrt(LIGHTING_PRESETS[tier].maxPixels / Math.max(1, width * height)),
  );
}

const screenVertex = `
varying vec2 vUv;
void main() {
  vUv=uv;
  gl_Position=vec4(position.xy,0.0,1.0);
}`;

// A filtragem bilinear reduz a imagem para um quarto de resolução com codificação
// HDR compacta [0..8] em RGBA8. Os mips por hardware substituem a pirâmide de blur.
class BloomOutput extends Pass {
  private readonly light = new T.WebGLRenderTarget(1, 1, {
    type: T.UnsignedByteType,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  private readonly source = { value: null as T.Texture | null };
  private readonly extract = new T.ShaderMaterial({
    vertexShader: screenVertex,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: { image: this.source, luminanceThreshold: { value: 1.12 } },
    fragmentShader: `
      uniform sampler2D image;
      uniform float luminanceThreshold;
      varying vec2 vUv;
      void main(){
        vec3 c=texture2D(image,vUv).rgb;
        float lum=dot(c,vec3(.2126,.7152,.0722));
        float hot=smoothstep(luminanceThreshold,luminanceThreshold+.48,lum);
        gl_FragColor=vec4(min(c,vec3(8.0))*hot*0.125,1.0);
      }`,
  });
  private readonly grade = new T.ShaderMaterial({
    vertexShader: screenVertex,
    depthTest: false,
    depthWrite: false,
    uniforms: { image: this.source, glow: { value: this.light.texture } },
    fragmentShader: `
      uniform sampler2D image,glow;
      varying vec2 vUv;
      void main(){
        vec3 c=texture2D(image,vUv).rgb;
        vec3 b=(textureLod(glow,vUv,0.35).rgb*.45
               +textureLod(glow,vUv,1.7).rgb*.35
               +textureLod(glow,vUv,3.1).rgb*.2)*8.0;
        vec2 edge=vUv-.5;
        gl_FragColor=vec4((c+.105*b)*(1.-.21*dot(edge,edge)),1.);
        #include <tonemapping_fragment>
        float value=dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));
        gl_FragColor.rgb=clamp(mix(vec3(value),gl_FragColor.rgb,1.15),0.,1.);
        #include <colorspace_fragment>
      }`,
  });
  private readonly quad = new FullScreenQuad(this.extract);
  constructor() {
    super();
    this.needsSwap = false;
  }
  setSize(w: number, h: number) {
    this.light.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
  }
  render(renderer: T.WebGLRenderer, write: T.WebGLRenderTarget, read: T.WebGLRenderTarget) {
    this.source.value = read.texture;
    renderer.setRenderTarget(this.light);
    this.quad.material = this.extract;
    this.quad.render(renderer);
    renderer.setRenderTarget(this.renderToScreen ? null : write);
    this.quad.material = this.grade;
    this.quad.render(renderer);
  }
  dispose() {
    this.light.dispose();
    this.quad.dispose();
    this.grade.dispose();
    this.extract.dispose();
  }
}

export class RacePipeline {
  private readonly sun = new T.DirectionalLight(0xffe6c5, 2.35);
  private readonly sky = new T.HemisphereLight(0xcce6ff, 0xffcab0, 0.51);
  private readonly direction = new T.Vector3(-0.5, 0.78, 0.38).normalize();
  private readonly right = new T.Vector3()
    .crossVectors(new T.Vector3(0, 1, 0), this.direction)
    .normalize();
  private readonly up = new T.Vector3().crossVectors(this.direction, this.right);
  private environment: T.WebGLRenderTarget | null = null;
  private composer: EffectComposer | null = null;
  private readonly maxSamples: number;
  private activeSamples = 0;
  private readonly hdr: boolean;
  private disposed = false;

  constructor(
    private readonly renderer: T.WebGLRenderer,
    private readonly scene: T.Scene,
    private readonly camera: T.Camera,
    manager?: T.LoadingManager,
  ) {
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.info.autoReset = false;
    // PCFSoftShadowMap foi removido no r188. PCF usa comparação por
    // hardware e amostras de Poisson com raio configurável.
    renderer.shadowMap.type = T.PCFShadowMap;
    scene.fog = new T.FogExp2(0x9ed7ef, 0.0096);
    scene.environmentIntensity = 0.54;
    const shadow = this.sun.shadow;
    shadow.camera.left = -14;
    shadow.camera.right = 14;
    shadow.camera.top = 17;
    shadow.camera.bottom = -17;
    shadow.camera.near = 1;
    shadow.camera.far = 68;
    shadow.camera.updateProjectionMatrix();
    shadow.radius = 1.35;
    shadow.bias = -0.00024;
    shadow.normalBias = 0.025;
    this.sun.castShadow = true;
    scene.add(this.sun, this.sun.target, this.sky);
    const gl = renderer.getContext() as WebGL2RenderingContext;
    this.hdr =
      renderer.extensions.has('EXT_color_buffer_float') ||
      renderer.extensions.has('EXT_color_buffer_half_float');
    const supported = this.hdr
      ? (gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) as Int32Array)
      : null;
    this.maxSamples = supported?.includes(4) ? 4 : supported?.includes(2) ? 2 : 0;
    if (this.hdr) {
      new RGBELoader(manager).load(
        './arara/env_rio.hdr',
        (texture) => {
          if (this.disposed) {
            texture.dispose();
            return;
          }
          const pmrem = new T.PMREMGenerator(renderer);
          try {
            this.environment = pmrem.fromEquirectangular(texture);
            scene.environment = this.environment.texture;
          } finally {
            texture.dispose();
            pmrem.dispose();
          }
        },
        undefined,
        () => {
          this.sky.intensity = 1.65;
        },
      );
    } else this.sky.intensity = 1.65;
  }

  resize(w: number, h: number, tier: PerformanceTier) {
    const preset = LIGHTING_PRESETS[tier];
    const { renderer } = this;
    renderer.setPixelRatio(pixelRatio(tier, w, h, window.devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    // Retirar também o sampler de profundidade da lista de luzes no mínimo.
    this.sun.castShadow = renderer.shadowMap.enabled = preset.shadow > 0;
    const shadow = this.sun.shadow;
    if (shadow.mapSize.x !== preset.shadow) {
      shadow.map?.dispose();
      shadow.map = null;
      shadow.mapSize.set(preset.shadow, preset.shadow);
      shadow.normalBias = preset.shadow >= 1024 ? 0.025 : 0.042;
    }
    if (!preset.bloom || !this.hdr) {
      this.releaseComposer();
      return;
    }
    const desiredSamples = tier === 'ultra' ? this.maxSamples : Math.min(this.maxSamples, 2);
    if (this.composer && this.activeSamples !== desiredSamples) {
      this.releaseComposer();
    }
    if (!this.composer) {
      this.activeSamples = desiredSamples;
      const target = new T.WebGLRenderTarget(1, 1, {
        type: T.HalfFloatType,
        samples: desiredSamples,
        resolveDepthBuffer: false,
        resolveStencilBuffer: false,
      });
      this.composer = new EffectComposer(renderer, target);
      this.composer.setPixelRatio(1);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      if (!desiredSamples) this.composer.addPass(new SMAAPass());
      this.composer.addPass(new BloomOutput());
    }
    this.composer.setSize(renderer.domElement.width, renderer.domElement.height);
  }

  render(x: number, y: number, z: number) {
    const target = this.sun.target.position;
    target.set(x, y, z - 8);
    // Estabilizar a projeção no espaço da luz enquanto a pista corre.
    const n = this.sun.shadow.mapSize.x;
    if (n) {
      const dx = target.dot(this.right),
        dy = target.dot(this.up);
      target.addScaledVector(this.right, (Math.round((dx * n) / 28) * 28) / n - dx);
      target.addScaledVector(this.up, (Math.round((dy * n) / 34) * 34) / n - dy);
    }
    this.sun.position.copy(target).addScaledVector(this.direction, 34);
    // Somar sombras, cena e composição no mesmo contador de orçamento.
    this.renderer.info.reset();
    if (this.composer) this.composer.render(0);
    else this.renderer.render(this.scene, this.camera);
  }

  // Ao sair de HDR, o caminho direto usa outra saída de cor. A primeira
  // compilação fica atrás da capa, sem recriar os alvos do compositor.
  prepareDirect() {
    if (!this.composer) return;
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
  }

  // Apenas para o modo de diagnóstico. Sem consultas WebGL no loop de render.
  inspect() {
    return {
      hdr: this.hdr,
      environmentReady: !!this.scene.environment,
      shadowSize: this.sun.shadow.map?.width ?? 0,
      bloom: !!this.composer,
      antialias: this.composer
        ? this.activeSamples
          ? 'MSAA ' + this.activeSamples + 'x'
          : 'SMAA'
        : this.renderer.getContext().getContextAttributes()?.antialias
          ? 'hardware'
          : 'none',
      pixelRatio: this.renderer.getPixelRatio(),
      textures: this.renderer.info.memory.textures,
    };
  }

  private releaseComposer() {
    if (!this.composer) return;
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
    this.composer = null;
    this.activeSamples = 0;
  }
  dispose() {
    this.disposed = true;
    this.releaseComposer();
    this.scene.environment = null;
    this.environment?.dispose();
    this.environment = null;
    this.scene.remove(this.sun, this.sun.target, this.sky);
    this.sun.dispose();
    this.sky.dispose();
  }
}
