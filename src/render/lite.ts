// LITE: the picture for weak graphics chips. Same world, but simple materials and no passes after the scene:
// film colours are worked out in the material itself, haze is ordinary fog. Switched on by the Low quality level.
import * as THREE from 'three';
import type { Mood } from '../data/routes';
export const mode = { lite: false, pom: false };

// three.js leaves this function free for games: the same film curve as the full camera pass.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `vec3 CustomToneMapping( vec3 color ) { vec3 c = max(AgXToneMapping(color), 0.); c = pow(c, vec3(1.3)) * 1.02; return clamp(mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1.12), 0., 1.); }`);

/** Full or simple lighting for the same surface description. */
export function lit(p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  if (!mode.lite) return new THREE.MeshStandardMaterial(p);
  const { roughness: _r, metalness: _m, envMapIntensity: _e, ...q } = p as Record<string, unknown>; void _r; void _m; void _e; return new THREE.MeshLambertMaterial(q as THREE.MeshLambertMaterialParameters) as unknown as THREE.MeshStandardMaterial;
}

/** Stands in for the camera pass. */
export class LiteLook {
  o: Record<string, number | null | unknown> & { fog: number; blur: number; bloom: number; steps: number } = { fog: 0, blur: 0, bloom: 0, steps: 0, floor: 0 }; prev: unknown = null; private fog: THREE.FogExp2; private sky: THREE.HemisphereLight;
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, private cam: THREE.Camera, m: Mood, night = false) {
    const H = new THREE.Color(m.horizon), Z = new THREE.Color(m.zenith); this.fog = new THREE.FogExp2(H.clone().lerp(new THREE.Color(m.glow), 0.22).multiplyScalar(0.85 * m.light), 0.002); scene.fog = this.fog;
    this.sky = new THREE.HemisphereLight(Z.lerp(H, 0.6).multiplyScalar(m.light), new THREE.Color(m.ground), Math.PI * 0.95); if (night) { this.sky.color.set('#4a6aa0'); this.sky.groundColor.set('#1a1e24'); this.sky.intensity = 0.62; this.fog.color.set('#141d2c'); } scene.add(this.sky); scene.environmentIntensity = 0.55; r.toneMappingExposure = m.exposure * 1.06; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
  }
  sharp() {} size() {}
  private n = 0;
  render() { const r = this.r; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = this.n++ % 2 === 0 || this.n < 4;   // the shadow picture every other frame is enough here
    this.fog.density = 0.0010 + this.o.fog * 0.95; r.toneMapping = THREE.CustomToneMapping; r.setRenderTarget(null); r.render(this.scene, this.cam); r.toneMapping = THREE.NoToneMapping; }
  check() { return { say: ['not measured on Low'] }; }
  dispose() { this.r.shadowMap.autoUpdate = true; this.scene.fog = null; this.scene.remove(this.sky); this.sky.dispose(); }
}
