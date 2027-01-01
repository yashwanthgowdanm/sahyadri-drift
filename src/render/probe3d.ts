// LIVE REFLECTIONS: the player's paint mirrors the real road, trees and other cars. One side of a small cube is redrawn each frame.
import * as THREE from 'three';
export class LiveMirror {
  private rt: THREE.WebGLCubeRenderTarget; private cube: THREE.CubeCamera; private i = 0; private pm: THREE.PMREMGenerator; private env: THREE.WebGLRenderTarget | null = null; private mats: THREE.MeshStandardMaterial[] = [];
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, size: number) { this.rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false }); this.cube = new THREE.CubeCamera(0.4, 900, this.rt); this.cube.coordinateSystem = r.coordinateSystem; this.cube.updateCoordinateSystem(); this.pm = new THREE.PMREMGenerator(r); }
  use(root: THREE.Object3D) { this.mats.length = 0; root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; if (m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial && !this.mats.includes(m)) this.mats.push(m); }); if (this.env) for (const m of this.mats) m.envMap = this.env.texture; }
  update(hero: THREE.Object3D, all = false) {
    const r = this.r, t = r.getRenderTarget(), sm = r.shadowMap.autoUpdate, tm = r.toneMapping, v = hero.visible, xr = r.autoClear; this.cube.position.copy(hero.position); this.cube.position.y += 0.95; this.cube.updateMatrixWorld(true); hero.visible = false; r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NoToneMapping;
    for (let n = all ? 6 : 1; n--;) { r.setRenderTarget(this.rt, this.i); r.render(this.scene, this.cube.children[this.i] as THREE.Camera); this.i = (this.i + 1) % 6; if (!this.i) { this.env = this.pm.fromCubemap(this.rt.texture, (this.env ?? undefined) as never); for (const m of this.mats) if (m.envMap !== this.env.texture) { m.envMap = this.env.texture; m.needsUpdate = true; } } }
    hero.visible = v; r.shadowMap.autoUpdate = sm; r.toneMapping = tm; r.autoClear = xr; r.setRenderTarget(t);
  }
  dispose() { for (const m of this.mats) { m.envMap = null; m.needsUpdate = true; } this.rt.dispose(); this.env?.dispose(); this.pm.dispose(); }
}
