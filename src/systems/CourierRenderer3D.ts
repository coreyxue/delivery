import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// ── Helpers (ported from notDiablo/character.js) ────────────────────────────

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

      // Detect background colour from corners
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

      // Find character Y bounds
      const x0 = Math.floor(W * 0.2), x1 = Math.floor(W * 0.8);
      const xw = x1 - x0;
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

      // Sample 64 rows → colour stops
      const SAMPLES = 64;
      const stops: { t: number; r: number; g: number; b: number }[] = [];
      for (let s = 0; s < SAMPLES; s++) {
        const rampT = s / (SAMPLES - 1);
        const imgT = 1.0 - rampT;
        const y = Math.round(yTop + imgT * (yBot - yTop));
        const d = sctx.getImageData(x0, y, xw, 1).data;
        let r = 0, g = 0, b = 0, n = 0;
        for (let x = 0; x < xw; x++) {
          const pr = d[x * 4], pg = d[x * 4 + 1], pb = d[x * 4 + 2], pa = d[x * 4 + 3];
          if (!isBg(pr, pg, pb, pa)) { r += pr; g += pg; b += pb; n++; }
        }
        if (n > 0) stops.push({ t: rampT, r: r / n, g: g / n, b: b / n });
      }

      // Build 512×1 gradient texture
      const ramp = document.createElement('canvas');
      ramp.width = 512; ramp.height = 1;
      const rctx = ramp.getContext('2d')!;
      const grad = rctx.createLinearGradient(0, 0, 512, 0);
      for (const s of stops) {
        grad.addColorStop(
          Math.min(1, Math.max(0, s.t)),
          `rgb(${Math.round(s.r)},${Math.round(s.g)},${Math.round(s.b)})`
        );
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

function lerpAngle(current: number, target: number, t: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
}

// ── CourierRenderer3D ────────────────────────────────────────────────────────

interface CharData {
  pivot: THREE.Group;
  model: THREE.Object3D;
  baseY: number;
  animTime: number;
}

export class CourierRenderer3D {
  /** The offscreen WebGL canvas – copy this into Phaser each frame */
  readonly canvas: HTMLCanvasElement;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;

  private charData: CharData | null = null;
  private isMoving = false;
  private currentAngle = 0;
  private targetAngle = 0;
  private loaded = false;

  constructor(size = 256) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = size;
    this.canvas.height = size;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,   // required so drawImage() can read the pixels
    });
    this.renderer.setSize(size, size);
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();

    // Isometric orthographic camera (same angle as notDiablo)
    const v = 1.6;
    this.camera = new THREE.OrthographicCamera(-v, v, v, -v, 0.1, 100);
    this.camera.position.set(7, 7, 7);
    this.camera.lookAt(0, 0.8, 0);

    // Lights
    const ambient = new THREE.AmbientLight(0xffffff, 0.6);
    const dirLight = new THREE.DirectionalLight(0xffeedd, 1.2);
    dirLight.position.set(10, 20, 10);
    dirLight.castShadow = true;
    const rimLight = new THREE.DirectionalLight(0x4466aa, 0.4);
    rimLight.position.set(-8, 5, -8);
    this.scene.add(ambient, dirLight, rimLight);
  }

  async load(glbUrl: string, refImgUrl: string): Promise<void> {
    const rampTex = await buildRampFromImage(refImgUrl);

    return new Promise((resolve, reject) => {
      const loader = new GLTFLoader();
      loader.load(
        glbUrl,
        (gltf) => {
          const model = gltf.scene;
          const meshes: THREE.Mesh[] = [];
          model.traverse(c => { if ((c as THREE.Mesh).isMesh) meshes.push(c as THREE.Mesh); });

          meshes.forEach(mesh => {
            injectYUV(mesh.geometry);
            mesh.material = new THREE.MeshLambertMaterial({ map: rampTex ?? undefined });
            mesh.castShadow = true;
          });

          // Scale & ground
          const box = new THREE.Box3().setFromObject(model);
          const size3 = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          const scale = 2.0 / size3.y;
          model.scale.setScalar(scale);
          model.position.x = -center.x * scale;
          const baseY = -box.min.y * scale;
          model.position.y = baseY;
          model.position.z = -center.z * scale;

          const pivot = new THREE.Group();
          pivot.add(model);
          this.scene.add(pivot);

          this.charData = { pivot, model, baseY, animTime: 0 };
          this.loaded = true;
          resolve();
        },
        undefined,
        (err) => {
          console.error('[CourierRenderer3D] GLB load error', err);
          // Fallback box
          const geo = new THREE.BoxGeometry(0.6, 1.6, 0.4);
          const mat = new THREE.MeshLambertMaterial({ color: 0x4488ff });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.y = 0.8;
          const pivot = new THREE.Group();
          pivot.add(mesh);
          this.scene.add(pivot);
          this.charData = { pivot, model: mesh, baseY: 0.8, animTime: 0 };
          this.loaded = true;
          resolve();
        }
      );
    });
  }

  /**
   * Call before each path segment.
   * screenDx/screenDy: normalised movement vector in Phaser screen space.
   */
  setFacing(screenDx: number, screenDy: number): void {
    // Map 2D screen direction → isometric world rotation Y
    // Camera at (7,7,7): screen-right ≈ world (+X, -Z); screen-down ≈ world (+X, +Z)
    const worldX = screenDx + screenDy;
    const worldZ = screenDy - screenDx;
    this.targetAngle = Math.atan2(worldX, worldZ);
  }

  setMoving(moving: boolean): void {
    this.isMoving = moving;
  }

  /** Call every Phaser update tick. delta is in seconds. */
  render(delta: number): void {
    if (!this.charData) return;

    const { pivot, model, baseY } = this.charData;
    this.charData.animTime += delta;
    const animTime = this.charData.animTime;

    // Smooth rotation toward target angle
    this.currentAngle = lerpAngle(this.currentAngle, this.targetAngle, Math.min(1, delta * 8));
    pivot.rotation.y = this.currentAngle;

    // Walk animation (same as notDiablo)
    if (this.isMoving) {
      const freq = 8;
      (model as THREE.Object3D & { position: THREE.Vector3; rotation: THREE.Euler }).position.y =
        baseY + Math.abs(Math.sin(animTime * freq)) * 0.06;
      (model as any).rotation.x = -0.12;
      (model as any).rotation.z = Math.sin(animTime * freq * 0.5) * 0.04;
    } else {
      const s = 1 - Math.pow(0.01, delta);
      (model as any).position.y = baseY + ((model as any).position.y - baseY) * (1 - s);
      (model as any).rotation.x = (model as any).rotation.x * (1 - s);
      (model as any).rotation.z = (model as any).rotation.z * (1 - s);
    }

    this.renderer.render(this.scene, this.camera);
  }

  get isReady(): boolean { return this.loaded; }
}
