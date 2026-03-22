import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// ── Shared helpers (same technique as notDiablo / CourierRenderer3D) ─────────

function buildRampFromImage(imgUrl: string): Promise<THREE.CanvasTexture | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const W = img.width, H = img.height;
      const src = document.createElement('canvas');
      src.width = W; src.height = H;
      const sctx = src.getContext('2d')!;
      sctx.drawImage(img, 0, 0);

      const corners = [
        sctx.getImageData(0, 0, 1, 1).data,
        sctx.getImageData(W - 1, 0, 1, 1).data,
        sctx.getImageData(0, H - 1, 1, 1).data,
        sctx.getImageData(W - 1, H - 1, 1, 1).data,
      ];
      const bgR = corners.reduce((a, c) => a + c[0], 0) / 4;
      const bgG = corners.reduce((a, c) => a + c[1], 0) / 4;
      const bgB = corners.reduce((a, c) => a + c[2], 0) / 4;
      const isBg = (r: number, g: number, b: number, a: number) =>
        a < 100 || Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB) < 35;

      const x0 = Math.floor(W * 0.2), x1 = Math.floor(W * 0.8), xw = x1 - x0;
      let yTop = H, yBot = 0;
      for (let y = 0; y < H; y++) {
        const d = sctx.getImageData(x0, y, xw, 1).data;
        let count = 0;
        for (let x = 0; x < xw; x++) {
          if (!isBg(d[x * 4], d[x * 4 + 1], d[x * 4 + 2], d[x * 4 + 3])) count++;
        }
        if (count > 4) { yTop = Math.min(yTop, y); yBot = Math.max(yBot, y); }
      }
      if (yBot <= yTop) { yTop = 0; yBot = H - 1; }

      const SAMPLES = 64;
      const stops: { t: number; r: number; g: number; b: number }[] = [];
      for (let s = 0; s < SAMPLES; s++) {
        const rampT = s / (SAMPLES - 1);
        const y = Math.round(yTop + (1 - rampT) * (yBot - yTop));
        const d = sctx.getImageData(x0, y, xw, 1).data;
        let r = 0, g = 0, b = 0, n = 0;
        for (let x = 0; x < xw; x++) {
          const pr = d[x * 4], pg = d[x * 4 + 1], pb = d[x * 4 + 2], pa = d[x * 4 + 3];
          if (!isBg(pr, pg, pb, pa)) { r += pr; g += pg; b += pb; n++; }
        }
        if (n > 0) stops.push({ t: rampT, r: r / n, g: g / n, b: b / n });
      }

      const ramp = document.createElement('canvas');
      ramp.width = 512; ramp.height = 1;
      const rctx = ramp.getContext('2d')!;
      const grad = rctx.createLinearGradient(0, 0, 512, 0);
      for (const s of stops) {
        grad.addColorStop(Math.min(1, Math.max(0, s.t)),
          `rgb(${Math.round(s.r)},${Math.round(s.g)},${Math.round(s.b)})`);
      }
      rctx.fillStyle = grad;
      rctx.fillRect(0, 0, 512, 1);

      const tex = new THREE.CanvasTexture(ramp);
      tex.needsUpdate = true;
      resolve(tex);
    };
    img.onerror = () => resolve(null);
    img.src = imgUrl;
  });
}

function injectYUV(geometry: THREE.BufferGeometry): void {
  const pos = geometry.attributes.position;
  const count = pos.count;
  let yMin = Infinity, yMax = -Infinity;
  for (let i = 0; i < count; i++) {
    const y = pos.getY(i);
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
  }
  const yRange = yMax - yMin || 1;
  const uv = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    uv[i * 2] = (pos.getY(i) - yMin) / yRange;
    uv[i * 2 + 1] = 0.5;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// ── BuildingRenderer3D ────────────────────────────────────────────────────────

/**
 * Renders a static GLB building model to an HTMLCanvasElement (one frame).
 * The resulting canvas can be used directly as a Phaser texture via addCanvas.
 */
export class BuildingRenderer3D {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private offscreen: HTMLCanvasElement;

  constructor(size = 128) {
    this.offscreen = document.createElement('canvas');
    this.offscreen.width = size;
    this.offscreen.height = size;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.offscreen,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(size, size);
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();

    // Same isometric angle as CourierRenderer3D / notDiablo
    const v = 2.0;
    this.camera = new THREE.OrthographicCamera(-v, v, v, -v, 0.1, 100);
    this.camera.position.set(7, 7, 7);
    this.camera.lookAt(0, 1, 0);

    const ambient  = new THREE.AmbientLight(0xffffff, 0.7);
    const dirLight = new THREE.DirectionalLight(0xffeedd, 1.2);
    dirLight.position.set(10, 20, 10);
    dirLight.castShadow = true;
    const rimLight = new THREE.DirectionalLight(0x4466aa, 0.4);
    rimLight.position.set(-8, 5, -8);
    this.scene.add(ambient, dirLight, rimLight);
  }

  /**
   * Load a GLB, apply colour ramp, render one frame, return the pixel canvas.
   * Call this once per building type; the returned canvas is a static snapshot.
   */
  async renderBuilding(glbUrl: string, refImgUrl: string): Promise<HTMLCanvasElement> {
    // Remove any previously loaded model groups
    const old = this.scene.children.filter(
      c => c.type === 'Group' || c.type === 'Object3D'
    );
    old.forEach(c => this.scene.remove(c));

    const rampTex = await buildRampFromImage(refImgUrl);

    return new Promise((resolve) => {
      const loader = new GLTFLoader();
      const onLoad = (gltf: any) => {
        const model: THREE.Object3D = gltf.scene;
        const meshes: THREE.Mesh[] = [];
        model.traverse((c: any) => { if (c.isMesh) meshes.push(c); });

        meshes.forEach(mesh => {
          injectYUV(mesh.geometry);
          mesh.material = new THREE.MeshLambertMaterial({ map: rampTex ?? undefined });
          mesh.castShadow = true;
        });

        // Normalise: scale so longest dimension = 2 units, ground at y=0
        const box = new THREE.Box3().setFromObject(model);
        const size3 = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const scale = 2.0 / Math.max(size3.x, size3.y, size3.z);
        model.scale.setScalar(scale);
        model.position.x = -center.x * scale;
        model.position.y = -box.min.y * scale;
        model.position.z = -center.z * scale;

        const pivot = new THREE.Group();
        pivot.add(model);
        this.scene.add(pivot);

        // Render one frame
        this.renderer.render(this.scene, this.camera);

        // Copy WebGL canvas → 2D canvas (snapshot)
        const snap = document.createElement('canvas');
        snap.width  = this.offscreen.width;
        snap.height = this.offscreen.height;
        snap.getContext('2d')!.drawImage(this.offscreen, 0, 0);
        resolve(snap);
      };

      const onError = () => {
        // Fallback: plain grey square
        const snap = document.createElement('canvas');
        snap.width = this.offscreen.width;
        snap.height = this.offscreen.height;
        const ctx = snap.getContext('2d')!;
        ctx.fillStyle = '#667788';
        ctx.fillRect(20, 20, snap.width - 40, snap.height - 40);
        resolve(snap);
      };

      loader.load(glbUrl, onLoad, undefined, onError);
    });
  }

  dispose(): void {
    this.renderer.dispose();
  }
}
