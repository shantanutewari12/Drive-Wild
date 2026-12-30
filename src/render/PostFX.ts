import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { MapConfig } from '../config/maps';
import type { QualitySettings } from '../config/quality';

const FogShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 600 },
    fogColor: { value: new THREE.Color(0x889977) },
    fogDensity: { value: 0.02 },
    fogHeight: { value: 8 },
    steps: { value: 12 },
    time: { value: 0 },
    enabled: { value: 1 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform float cameraNear;
    uniform float cameraFar;
    uniform vec3 fogColor;
    uniform float fogDensity;
    uniform float fogHeight;
    uniform float steps;
    uniform float time;
    uniform float enabled;
    varying vec2 vUv;
    float linearDepth(float d) {
      float z = d * 2.0 - 1.0;
      return (2.0 * cameraNear * cameraFar) / (cameraFar + cameraNear - z * (cameraFar - cameraNear));
    }
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      if (enabled < 0.5) {
        gl_FragColor = color;
        return;
      }
      float depth = linearDepth(texture2D(tDepth, vUv).x);
      float dist = clamp(depth / 420.0, 0.0, 1.0);
      float heightFactor = clamp(1.0 - vUv.y * 0.65, 0.15, 1.0);
      float march = 0.0;
      float n = max(steps, 4.0);
      for (int i = 0; i < 24; i++) {
        if (float(i) >= n) break;
        float t = float(i) / n;
        march += fogDensity * heightFactor * (0.6 + 0.4 * sin(time * 0.3 + t * 6.0 + vUv.x * 4.0));
      }
      float fog = 1.0 - exp(-march * dist * fogHeight * 0.35);
      fog = clamp(fog, 0.0, 0.48);
      gl_FragColor = vec4(mix(color.rgb, fogColor, fog), color.a);
    }
  `,
};

const AoShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 600 },
    samples: { value: 10 },
    radius: { value: 0.55 },
    intensity: { value: 0.85 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform float cameraNear;
    uniform float cameraFar;
    uniform float samples;
    uniform float radius;
    uniform float intensity;
    varying vec2 vUv;
    float linearDepth(float d) {
      float z = d * 2.0 - 1.0;
      return (2.0 * cameraNear * cameraFar) / (cameraFar + cameraNear - z * (cameraFar - cameraNear));
    }
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      float depth = linearDepth(texture2D(tDepth, vUv).x);
      float occ = 0.0;
      float n = max(samples, 4.0);
      for (int i = 0; i < 16; i++) {
        if (float(i) >= n) break;
        float a = float(i) * 2.399963;
        float r = radius * (0.35 + 0.65 * float(i) / n) / max(depth, 1.0);
        vec2 offset = vec2(cos(a), sin(a)) * r;
        float sampleDepth = linearDepth(texture2D(tDepth, vUv + offset).x);
        float diff = depth - sampleDepth;
        occ += step(0.04, diff) * (1.0 - smoothstep(0.04, 1.6, diff));
      }
      occ = clamp(occ / n, 0.0, 1.0);
      float ao = 1.0 - occ * intensity;
      gl_FragColor = vec4(color.rgb * ao, color.a);
    }
  `,
};

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    lift: { value: new THREE.Vector3() },
    gamma: { value: new THREE.Vector3(1, 1, 1) },
    gain: { value: new THREE.Vector3(1, 1, 1) },
    saturation: { value: 1 },
    wet: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec3 lift;
    uniform vec3 gamma;
    uniform vec3 gain;
    uniform float saturation;
    uniform float wet;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb;
      col = col * gain + lift;
      col = pow(max(col, 0.0), 1.0 / max(gamma, vec3(0.001)));
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, saturation);
      col *= 1.0 - wet * 0.08;
      col += wet * 0.03;
      gl_FragColor = vec4(col, c.a);
    }
  `,
};

export class PostFX {
  composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private fogPass: ShaderPass;
  private gradePass: ShaderPass;
  private aoPass: ShaderPass;
  private depthTarget: THREE.WebGLRenderTarget;
  private quality: QualitySettings;
  private renderer: THREE.WebGLRenderer;
  private depthScale: number;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, quality: QualitySettings) {
    this.quality = quality;
    this.renderer = renderer;
    this.depthScale = quality.level === 'low' ? 0.28 : quality.level === 'medium' ? 0.4 : 0.5;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const dw = Math.max(1, Math.floor(size.x * this.depthScale));
    const dh = Math.max(1, Math.floor(size.y * this.depthScale));
    this.depthTarget = new THREE.WebGLRenderTarget(dw, dh);
    this.depthTarget.depthTexture = new THREE.DepthTexture(dw, dh);
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.aoPass = new ShaderPass(AoShader);
    this.aoPass.uniforms.cameraFar.value = camera.far;
    this.aoPass.uniforms.tDepth.value = this.depthTarget.depthTexture;
    this.aoPass.uniforms.samples.value = quality.aoSamples;
    this.aoPass.enabled = false;
    void quality.ao;
    this.composer.addPass(this.aoPass);
    this.bloom = new UnrealBloomPass(renderer.getSize(new THREE.Vector2()), quality.bloomStrength * 0.55, quality.bloomRadius, 0.92);
    this.bloom.enabled = quality.bloom;
    this.composer.addPass(this.bloom);
    this.fogPass = new ShaderPass(FogShader);
    this.fogPass.uniforms.cameraFar.value = camera.far;
    this.fogPass.uniforms.tDepth.value = this.depthTarget.depthTexture;
    this.fogPass.uniforms.steps.value = quality.fogSteps;
    this.fogPass.uniforms.enabled.value = quality.volumetricFog ? 1 : 0;
    this.composer.addPass(this.fogPass);
    this.gradePass = new ShaderPass(GradeShader);
    this.composer.addPass(this.gradePass);
    this.composer.addPass(new OutputPass());
  }

  applyMap(cfg: MapConfig, wet: number): void {
    this.fogPass.uniforms.fogColor.value.setHex(cfg.fogColor);
    this.fogPass.uniforms.fogDensity.value = cfg.fog ? cfg.fogDensity : 0;
    this.fogPass.uniforms.enabled.value = cfg.fog && this.quality.volumetricFog ? 1 : 0;
    this.gradePass.uniforms.lift.value.set(...cfg.grade.lift);
    this.gradePass.uniforms.gamma.value.set(...cfg.grade.gamma);
    this.gradePass.uniforms.gain.value.set(...cfg.grade.gain);
    this.gradePass.uniforms.saturation.value = cfg.grade.saturation;
    this.gradePass.uniforms.wet.value = wet;
  }

  setSize(w: number, h: number): void {
    this.composer.setSize(w, h);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.depthTarget.setSize(Math.max(1, Math.floor(size.x * this.depthScale)), Math.max(1, Math.floor(size.y * this.depthScale)));
  }

  render(_renderer: THREE.WebGLRenderer, _scene: THREE.Scene, camera: THREE.Camera, time: number): void {
    this.fogPass.uniforms.time.value = time;
    const far = (camera as THREE.PerspectiveCamera).far;
    this.fogPass.uniforms.cameraFar.value = far;
    this.aoPass.uniforms.cameraFar.value = far;
    // A second full scene render for depth doubled the frame cost, so distance fog comes from the scene fog.
    this.aoPass.enabled = false;
    this.fogPass.uniforms.enabled.value = 0;
    this.composer.render();
  }

  dispose(): void {
    this.composer.dispose();
    this.depthTarget.dispose();
  }
}
