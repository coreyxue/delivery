import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MapGraph } from '../systems/MapGraph';
import { PlacedPackage } from '../types/PackageData';
import { ResultData } from '../types/SceneData';
import { getVehicle } from '../data/VehicleRegistry';
import { calculateReward } from '../systems/RewardCalculator';
import { NodeType } from '../types/MapTypes';

// ── Shared helpers ──────────────────────────────────────────────────────────

function buildRampFromImage(imgUrl: string): Promise<THREE.CanvasTexture | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const W = img.width, H = img.height;
      const src = document.createElement('canvas');
      src.width = W; src.height = H;
      const sctx = src.getContext('2d')!;
      sctx.drawImage(img, 0, 0);

      const corners = [
        sctx.getImageData(0, 0, 1, 1).data, sctx.getImageData(W-1, 0, 1, 1).data,
        sctx.getImageData(0, H-1, 1, 1).data, sctx.getImageData(W-1, H-1, 1, 1).data,
      ];
      const bgR = corners.reduce((a, c) => a + c[0], 0) / 4;
      const bgG = corners.reduce((a, c) => a + c[1], 0) / 4;
      const bgB = corners.reduce((a, c) => a + c[2], 0) / 4;
      const isBg = (r: number, g: number, b: number, a: number) =>
        a < 100 || Math.abs(r-bgR)+Math.abs(g-bgG)+Math.abs(b-bgB) < 35;

      const x0 = Math.floor(W*0.2), x1 = Math.floor(W*0.8), xw = x1-x0;
      let yTop = H, yBot = 0;
      for (let y = 0; y < H; y++) {
        const d = sctx.getImageData(x0, y, xw, 1).data;
        let cnt = 0;
        for (let x = 0; x < xw; x++) if (!isBg(d[x*4],d[x*4+1],d[x*4+2],d[x*4+3])) cnt++;
        if (cnt > 4) { yTop = Math.min(yTop, y); yBot = Math.max(yBot, y); }
      }
      if (yBot <= yTop) { yTop = 0; yBot = H-1; }

      const stops: { t: number; r: number; g: number; b: number }[] = [];
      for (let s = 0; s < 64; s++) {
        const rampT = s / 63;
        const y = Math.round(yTop + (1-rampT) * (yBot-yTop));
        const d = sctx.getImageData(x0, y, xw, 1).data;
        let r=0,g=0,b=0,n=0;
        for (let x=0;x<xw;x++) {
          const pr=d[x*4],pg=d[x*4+1],pb=d[x*4+2],pa=d[x*4+3];
          if (!isBg(pr,pg,pb,pa)) { r+=pr; g+=pg; b+=pb; n++; }
        }
        if (n>0) stops.push({ t:rampT, r:r/n, g:g/n, b:b/n });
      }
      const ramp = document.createElement('canvas');
      ramp.width = 512; ramp.height = 1;
      const rctx = ramp.getContext('2d')!;
      const grad = rctx.createLinearGradient(0,0,512,0);
      for (const s of stops)
        grad.addColorStop(Math.min(1,Math.max(0,s.t)),
          `rgb(${Math.round(s.r)},${Math.round(s.g)},${Math.round(s.b)})`);
      rctx.fillStyle = grad; rctx.fillRect(0,0,512,1);
      const tex = new THREE.CanvasTexture(ramp); tex.needsUpdate = true;
      resolve(tex);
    };
    img.onerror = () => resolve(null);
    img.src = imgUrl;
  });
}

function injectYUV(geo: THREE.BufferGeometry): void {
  const pos = geo.attributes.position;
  let yMin = Infinity, yMax = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i); if (y < yMin) yMin = y; if (y > yMax) yMax = y;
  }
  const yRange = yMax - yMin || 1;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i*2] = (pos.getY(i)-yMin)/yRange; uv[i*2+1] = 0.5;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function lerpAngle(cur: number, tgt: number, t: number): number {
  let d = tgt - cur;
  while (d > Math.PI) d -= Math.PI*2;
  while (d < -Math.PI) d += Math.PI*2;
  return cur + d*t;
}

// ── Delivery3DRunner ────────────────────────────────────────────────────────

type Tween = { start: number; duration: number; update: (t: number) => void; resolve: () => void };

export class Delivery3DRunner {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private canvas: HTMLCanvasElement;
  private hud: HTMLElement;

  // Map coordinate system
  private mapScale = 0.045;
  private mapOffsetX = 0;
  private mapOffsetY = 0;

  // Courier
  private courierPivot: THREE.Group;
  private courierModel: THREE.Object3D | null = null;
  private courierBaseY = 0;
  private animTime = 0;
  private isMoving = false;
  private targetFacing = 0;
  private currentFacing = 0;

  // Tween
  private activeTween: Tween | null = null;

  // Camera zoom
  private cameraLookAt    = new THREE.Vector3();
  private cameraBaseOffset = new THREE.Vector3();
  private cameraPanOffset  = new THREE.Vector3();
  private touchPinchDist  = 0;
  private touchPanLast: { x: number; y: number } | null = null;

  // Per-destination packages & reward
  private destPackages  = new Map<number, PlacedPackage[]>();
  private storedPathCost = 0;

  // Coin particles
  private coins: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; life: number; maxLife: number }> = [];
  private coinGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.025, 8);

  // Minimap
  private minimapCanvas!: HTMLCanvasElement;
  private minimapCtx!: CanvasRenderingContext2D;
  private graphRef: MapGraph | null = null;
  private deliveredDests = new Set<number>();

  private raf = 0;
  private lastTime = 0;
  private delivered = 0;
  private total = 0;
  private destPins = new Map<number, THREE.Mesh>();

  constructor() {
    // Full-screen Three.js canvas over Phaser
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;z-index:100;display:block;touch-action:none;';
    document.body.appendChild(this.canvas);

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = false;
    this.renderer.autoClear = true;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d1a10);

    // Placeholder camera — updated in computeMapBounds
    this.camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 300);

    // Lights (same as notDiablo)
    const ambient  = new THREE.AmbientLight(0xffffff, 0.7);
    const dirLight = new THREE.DirectionalLight(0xffeedd, 1.2);
    dirLight.position.set(10, 20, 10);
    const rimLight = new THREE.DirectionalLight(0x4466aa, 0.4);
    rimLight.position.set(-8, 5, -8);
    this.scene.add(ambient, dirLight, rimLight);

    this.courierPivot = new THREE.Group();
    this.scene.add(this.courierPivot);

    // HUD
    this.hud = document.createElement('div');
    this.hud.style.cssText = [
      'position:fixed', 'top:40px', 'left:50%', 'transform:translateX(-50%)',
      'color:#fff', 'font-size:28px', 'font-family:sans-serif', 'font-weight:bold',
      'text-shadow:2px 2px 8px #000,0 0 20px #00ccff',
      'pointer-events:none', 'z-index:101', 'white-space:nowrap',
    ].join(';');
    document.body.appendChild(this.hud);

    // Minimap (top-right overlay)
    this.minimapCanvas = document.createElement('canvas');
    this.minimapCanvas.width  = 160;
    this.minimapCanvas.height = 160;
    this.minimapCanvas.style.cssText = [
      'position:fixed', 'top:16px', 'right:16px',
      'width:160px', 'height:160px', 'z-index:102',
      'border:2px solid rgba(255,255,255,0.25)', 'border-radius:10px',
      'background:rgba(0,0,0,0.55)', 'pointer-events:none',
    ].join(';');
    document.body.appendChild(this.minimapCanvas);
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;

    window.addEventListener('resize', this.onResize);

    // Touch / wheel zoom+pan
    this.canvas.addEventListener('touchstart', this.onTouchStart, { passive: false });
    this.canvas.addEventListener('touchmove',  this.onTouchMove,  { passive: false });
    this.canvas.addEventListener('touchend',   this.onTouchEnd,   { passive: false });
    this.canvas.addEventListener('wheel',      this.onWheel,      { passive: false });
  }

  // ── Coordinate helpers ───────────────────────────────────────────────────

  private toWorld(pos: { x: number; y: number }): THREE.Vector3 {
    return new THREE.Vector3(
      (pos.x - this.mapOffsetX) * this.mapScale,
      0,
      (pos.y - this.mapOffsetY) * this.mapScale,
    );
  }

  private computeMapBounds(graph: MapGraph): void {
    const nodes = graph.getAllNodes();
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of nodes) {
      if (n.pos.x < minX) minX = n.pos.x; if (n.pos.x > maxX) maxX = n.pos.x;
      if (n.pos.y < minY) minY = n.pos.y; if (n.pos.y > maxY) maxY = n.pos.y;
    }
    this.mapOffsetX = (minX + maxX) / 2;
    this.mapOffsetY = (minY + maxY) / 2;

    const worldW = (maxX - minX) * this.mapScale;
    const worldH = (maxY - minY) * this.mapScale;

    // Isometric camera: position at (D, D, D), look at map center
    // Project all four ground corners to find the required frustum size
    // Camera right ≈ (-1,0,1)/√2, camera up ≈ (-1,2,-1)/√6
    const cr = new THREE.Vector3(-1, 0, 1).normalize();   // camera right
    const cu = new THREE.Vector3(-1, 2, -1).normalize();  // camera up

    const hw = worldW / 2 + 1.5;
    const hh = worldH / 2 + 1.5;

    // Four ground corners in world space (centred at 0)
    const corners = [
      new THREE.Vector3(-hw, 0, -hh), new THREE.Vector3( hw, 0, -hh),
      new THREE.Vector3( hw, 0,  hh), new THREE.Vector3(-hw, 0,  hh),
    ];
    let maxSX = 0, maxSY = 0;
    for (const c of corners) {
      maxSX = Math.max(maxSX, Math.abs(c.dot(cr)));
      maxSY = Math.max(maxSY, Math.abs(c.dot(cu)));
    }
    // Add building height margin (buildings ≈ 1.5 units tall)
    maxSY += 1.5 / Math.sqrt(6) * 2;

    const aspect = window.innerWidth / window.innerHeight;
    const viewSize = Math.max(maxSX / aspect, maxSY) * 1.05;

    this.camera.left   = -viewSize * aspect;
    this.camera.right  =  viewSize * aspect;
    this.camera.top    =  viewSize;
    this.camera.bottom = -viewSize;
    this.camera.updateProjectionMatrix();

    const camD = Math.max(worldW, worldH) * 1.5;
    this.cameraBaseOffset.set(camD, camD, camD);
    this.cameraLookAt.set(0, 0, 0);
    this.camera.position.set(camD, camD, camD);
    this.camera.lookAt(0, 0, 0);
    this.camera.zoom = 3.5;
    this.camera.updateProjectionMatrix();

  }

  // ── Pan / Zoom ────────────────────────────────────────────────────────────

  private panCamera(screenDx: number, screenDy: number): void {
    this.camera.updateMatrixWorld(true);
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const up    = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    const frustumH = (this.camera.top - this.camera.bottom) / this.camera.zoom;
    const scale = frustumH / window.innerHeight;
    this.cameraPanOffset.addScaledVector(right, -screenDx * scale);
    this.cameraPanOffset.addScaledVector(up,     screenDy * scale);
  }

  private zoomCamera(factor: number): void {
    this.camera.zoom = Math.max(0.3, Math.min(6, this.camera.zoom * factor));
    this.camera.updateProjectionMatrix();
  }

  private onTouchStart = (e: TouchEvent): void => {
    e.preventDefault();
    if (e.touches.length === 1) {
      this.touchPanLast = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      this.touchPinchDist = 0;
    } else if (e.touches.length === 2) {
      this.touchPanLast = null;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      this.touchPinchDist = Math.sqrt(dx*dx + dy*dy);
    }
  };

  private onTouchMove = (e: TouchEvent): void => {
    e.preventDefault();
    if (e.touches.length === 1 && this.touchPanLast) {
      const dx = e.touches[0].clientX - this.touchPanLast.x;
      const dy = e.touches[0].clientY - this.touchPanLast.y;
      this.panCamera(dx, dy);
      this.touchPanLast = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    } else if (e.touches.length === 2 && this.touchPinchDist > 0) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const newDist = Math.sqrt(dx*dx + dy*dy);
      this.zoomCamera(newDist / this.touchPinchDist);
      this.touchPinchDist = newDist;
    }
  };

  private onTouchEnd = (e: TouchEvent): void => {
    e.preventDefault();
    if (e.touches.length === 1) {
      this.touchPanLast = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      this.touchPinchDist = 0;
    } else if (e.touches.length === 0) {
      this.touchPanLast = null;
      this.touchPinchDist = 0;
    }
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.zoomCamera(e.deltaY > 0 ? 0.9 : 1 / 0.9);
  };

  private onResize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    // Re-run full camera fit would need graph, so just adjust aspect
    const aspect = w / h;
    const v = this.camera.top;
    this.camera.left = -v * aspect; this.camera.right = v * aspect;
    this.camera.updateProjectionMatrix();
  };

  // ── Delivery FX ──────────────────────────────────────────────────────────

  private spawnCoins(pos: THREE.Vector3, count = 12): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshLambertMaterial({
        color: 0xffd700, emissive: new THREE.Color(0x664400), transparent: true, opacity: 1,
      });
      const mesh = new THREE.Mesh(this.coinGeo, mat);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * 0.3,
        pos.y + 0.3 + Math.random() * 0.2,
        pos.z + (Math.random() - 0.5) * 0.3,
      );
      const angle = Math.random() * Math.PI * 2;
      const spd   = 1.2 + Math.random() * 1.8;
      const life  = 0.9 + Math.random() * 0.5;
      this.scene.add(mesh);
      this.coins.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * spd * 0.5, 3 + Math.random() * 2.5, Math.sin(angle) * spd * 0.5),
        life, maxLife: life,
      });
    }
  }

  private showDeliveryPopup(worldPos: THREE.Vector3, amount: number, names: string): void {
    const v = worldPos.clone().project(this.camera);
    const x = ( v.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-v.y * 0.5 + 0.5) * window.innerHeight;

    const div = document.createElement('div');
    div.style.cssText = [
      `position:fixed`, `left:${x}px`, `top:${y}px`,
      `transform:translate(-50%,-100%)`,
      `color:#ffe033`, `font-size:30px`, `font-weight:bold`,
      `font-family:sans-serif`,
      `text-shadow:0 0 12px #ff8800,2px 2px 6px #000`,
      `pointer-events:none`, `z-index:103`, `white-space:nowrap`,
      `transition:opacity 1.4s ease-out, transform 1.4s ease-out`,
    ].join(';');
    div.innerHTML = `+¥${amount}<br><span style="font-size:17px;color:#fff;text-shadow:1px 1px 4px #000">${names}</span>`;
    document.body.appendChild(div);

    requestAnimationFrame(() => {
      div.style.transform = `translate(-50%, calc(-100% - 70px))`;
      div.style.opacity   = '0';
    });
    setTimeout(() => div.parentNode?.removeChild(div), 1500);
  }

  // ── Minimap ───────────────────────────────────────────────────────────────

  private drawMinimap(): void {
    const g = this.graphRef;
    if (!g) return;
    const ctx = this.minimapCtx;
    const sz  = this.minimapCanvas.width;
    ctx.clearRect(0, 0, sz, sz);

    const nodes = g.getAllNodes();
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const n of nodes) {
      const w = this.toWorld(n.pos);
      if (w.x < minX) minX = w.x; if (w.x > maxX) maxX = w.x;
      if (w.z < minZ) minZ = w.z; if (w.z > maxZ) maxZ = w.z;
    }
    const pad = 0.6;
    minX -= pad; minZ -= pad; maxX += pad; maxZ += pad;
    const rX = maxX - minX || 1, rZ = maxZ - minZ || 1;
    const ip = 10; // inner padding px
    const mx = (wx: number) => ip + ((wx - minX) / rX) * (sz - ip * 2);
    const mz = (wz: number) => ip + ((wz - minZ) / rZ) * (sz - ip * 2);

    // Edges
    ctx.strokeStyle = 'rgba(80,130,200,0.65)';
    ctx.lineWidth = 1.5;
    for (const edge of g.edges) {
      const a = this.toWorld(g.getNodePosition(edge.from));
      const b = this.toWorld(g.getNodePosition(edge.to));
      ctx.beginPath();
      ctx.moveTo(mx(a.x), mz(a.z));
      ctx.lineTo(mx(b.x), mz(b.z));
      ctx.stroke();
    }

    // Nodes
    for (const n of nodes) {
      const w = this.toWorld(n.pos);
      if (n.type === NodeType.DEPOT) {
        ctx.fillStyle = '#ffd700';
        ctx.beginPath(); ctx.arc(mx(w.x), mz(w.z), 5, 0, Math.PI * 2); ctx.fill();
      } else if (n.type === NodeType.DESTINATION) {
        ctx.fillStyle = this.deliveredDests.has(n.id) ? '#44cc44' : '#ff6644';
        ctx.beginPath(); ctx.arc(mx(w.x), mz(w.z), 3.5, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Courier dot
    const cp = this.courierPivot.position;
    ctx.fillStyle = '#00ddff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(mx(cp.x), mz(cp.z), 5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }

  // ── Scene builders ────────────────────────────────────────────────────────

  private async buildGround(
    graph: MapGraph, groundTexUrl?: string, imgW = 0, imgH = 0,
  ): Promise<void> {
    let cx: number, cz: number, geoW: number, geoH: number;

    if (groundTexUrl && imgW > 0 && imgH > 0) {
      // loadFromData halves all positions, so game-space extent = imgW/2
      // center in game-space = imgW/4
      geoW = (imgW / 2) * this.mapScale;
      geoH = (imgH / 2) * this.mapScale;
      cx   = (imgW / 4 - this.mapOffsetX) * this.mapScale;
      cz   = (imgH / 4 - this.mapOffsetY) * this.mapScale;
    } else {
      const nodes = graph.getAllNodes();
      let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
      for (const n of nodes) {
        const w = this.toWorld(n.pos);
        if (w.x < minX) minX = w.x; if (w.x > maxX) maxX = w.x;
        if (w.z < minZ) minZ = w.z; if (w.z > maxZ) maxZ = w.z;
      }
      const pad = 1.5;
      geoW = maxX - minX + pad * 2;
      geoH = maxZ - minZ + pad * 2;
      cx   = (minX + maxX) / 2;
      cz   = (minZ + maxZ) / 2;
    }

    const geo = new THREE.PlaneGeometry(geoW, geoH);
    let mat: THREE.MeshLambertMaterial;
    if (groundTexUrl) {
      const tex = await new THREE.TextureLoader().loadAsync(groundTexUrl);
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      mat = new THREE.MeshLambertMaterial({ map: tex });
    } else {
      mat = new THREE.MeshLambertMaterial({ color: 0x1e2b1e });
    }

    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(cx, -0.01, cz);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private async buildRoads(graph: MapGraph, expanded: number[]): Promise<void> {
    const roadTex = await new THREE.TextureLoader().loadAsync('assets/road.png');

    const routeEdges = new Set<string>();
    for (let i = 1; i < expanded.length; i++) {
      const a = Math.min(expanded[i-1], expanded[i]), b = Math.max(expanded[i-1], expanded[i]);
      routeEdges.add(`${a}-${b}`);
    }

    const roadWidth = 0.45; // world units

    for (const edge of graph.edges) {
      const a = this.toWorld(graph.getNodePosition(edge.from));
      const b = this.toWorld(graph.getNodePosition(edge.to));
      const len = a.distanceTo(b);
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      const angle = Math.atan2(b.x - a.x, b.z - a.z);

      const key = `${Math.min(edge.from,edge.to)}-${Math.max(edge.from,edge.to)}`;
      const onRoute = routeEdges.has(key);

      // Road surface: PlaneGeometry laid flat, road.png tiled along length
      const tex = roadTex.clone();
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1, len / 1.2);   // one road "section" = 1.2 world units
      tex.needsUpdate = true;

      const geo = new THREE.PlaneGeometry(roadWidth, len);
      const mat = new THREE.MeshLambertMaterial({ map: tex });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.receiveShadow = true;

      const grp = new THREE.Group();
      grp.position.copy(mid);
      grp.rotation.y = angle;
      grp.add(mesh);
      this.scene.add(grp);

      // Thin glow overlay for route edges
      if (onRoute) {
        const hlGeo = new THREE.PlaneGeometry(roadWidth + 0.12, len);
        const hlMat = new THREE.MeshBasicMaterial({ color: 0x0055aa, transparent: true, opacity: 0.35 });
        const hl = new THREE.Mesh(hlGeo, hlMat);
        hl.rotation.x = -Math.PI / 2;
        hl.position.y = 0.005;
        const hlGrp = new THREE.Group();
        hlGrp.position.copy(mid); hlGrp.rotation.y = angle;
        hlGrp.add(hl);
        this.scene.add(hlGrp);
      }
    }
  }

  private async buildBuildings(graph: MapGraph): Promise<void> {
    const TYPES = [
      { glb: 'assets/school.glb',   ref: 'assets/school_ref.png' },
      { glb: 'assets/hospital.glb', ref: 'assets/hospital_ref.png' },
    ];

    const destIds = graph.getDestinationIds();
    const allNodes = graph.getAllNodes();

    // Destination buildings + pins
    const pinGeo = new THREE.CylinderGeometry(0.10, 0.06, 0.7, 8);
    for (let i = 0; i < destIds.length; i++) {
      const id = destIds[i];
      const wp = this.toWorld(graph.getNodePosition(id));

      const pinMat = new THREE.MeshLambertMaterial({ color: 0xff6644, emissive: 0x441100 });
      const pin = new THREE.Mesh(pinGeo, pinMat);
      pin.position.set(wp.x, 0.35, wp.z);
      pin.castShadow = true;
      this.scene.add(pin);
      this.destPins.set(id, pin);

      const bldg = TYPES[i % TYPES.length];
      this.loadBuilding(bldg.glb, bldg.ref, wp).catch(() => {/* silent */});
    }

    // Depot marker (gold hexagonal prism)
    const depotId = graph.getDepotId();
    const depotWp = this.toWorld(graph.getNodePosition(depotId));
    const hexGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.12, 6);
    const hexMat = new THREE.MeshLambertMaterial({ color: 0xffd700, emissive: 0x332200 });
    const hex = new THREE.Mesh(hexGeo, hexMat);
    hex.position.set(depotWp.x, 0.06, depotWp.z);
    hex.receiveShadow = true;
    this.scene.add(hex);

    // Junction dots
    for (const n of allNodes) {
      if (n.type === NodeType.JUNCTION) {
        const wp = this.toWorld(n.pos);
        const jGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.04, 8);
        const jMat = new THREE.MeshLambertMaterial({ color: 0x334455 });
        const jm = new THREE.Mesh(jGeo, jMat);
        jm.position.set(wp.x, 0.02, wp.z);
        this.scene.add(jm);
      }
    }
  }

  private async loadBuilding(glbUrl: string, refUrl: string, worldPos: THREE.Vector3): Promise<void> {
    const rampTex = await buildRampFromImage(refUrl);
    return new Promise(resolve => {
      new GLTFLoader().load(glbUrl, (gltf: any) => {
        const model: THREE.Object3D = gltf.scene;
        const meshes: THREE.Mesh[] = [];
        model.traverse((c: any) => { if (c.isMesh) meshes.push(c); });
        meshes.forEach(mesh => {
          injectYUV(mesh.geometry);
          mesh.material = new THREE.MeshLambertMaterial({ map: rampTex ?? undefined });
          mesh.castShadow = true; mesh.receiveShadow = true;
        });

        const box = new THREE.Box3().setFromObject(model);
        const sz  = box.getSize(new THREE.Vector3());
        const ctr = box.getCenter(new THREE.Vector3());
        const sc  = 1.4 / Math.max(sz.x, sz.y, sz.z);
        model.scale.setScalar(sc);
        model.position.x = -ctr.x * sc;
        model.position.y = -box.min.y * sc;
        model.position.z = -ctr.z * sc;

        const pivot = new THREE.Group();
        pivot.position.set(worldPos.x, 0, worldPos.z);
        pivot.add(model);
        this.scene.add(pivot);
        resolve();
      }, undefined, () => resolve());
    });
  }

  // ── Procedural scenery ───────────────────────────────────────────────────

  private buildScenery(graph: MapGraph): void {
    const nodes = graph.getAllNodes();
    const worldPts = nodes.map(n => this.toWorld(n.pos));

    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const w of worldPts) {
      if (w.x < minX) minX = w.x; if (w.x > maxX) maxX = w.x;
      if (w.z < minZ) minZ = w.z; if (w.z > maxZ) maxZ = w.z;
    }
    const pad = 1.2;
    minX -= pad; minZ -= pad; maxX += pad; maxZ += pad;

    // Seeded LCG so layout is deterministic
    let seed = 9973;
    const rand = () => { seed = (seed * 1664525 + 1013904223) & 0x7fffffff; return seed / 0x7fffffff; };

    const tooClose = (x: number, z: number, r = 0.9) => {
      for (const p of worldPts) {
        const dx = x - p.x, dz = z - p.z;
        if (dx*dx + dz*dz < r*r) return true;
      }
      return false;
    };

    // ── Shared geometries ────────────────────────────────────────────────
    const trunkGeo   = new THREE.CylinderGeometry(0.035, 0.055, 0.30, 6);
    const foliage1   = new THREE.ConeGeometry(0.20, 0.38, 7);
    const foliage2   = new THREE.ConeGeometry(0.14, 0.28, 7);
    const trunkMat   = new THREE.MeshLambertMaterial({ color: 0x6b3d0f });
    const leafMats   = [0x2d6a1f, 0x3a7a28, 0x1e5a15, 0x4a8a30].map(
      c => new THREE.MeshLambertMaterial({ color: c }));

    const wallGeo    = new THREE.BoxGeometry(0.40, 0.30, 0.40);
    const roofGeo    = new THREE.CylinderGeometry(0, 0.30, 0.22, 4);
    const doorGeo    = new THREE.BoxGeometry(0.08, 0.12, 0.02);
    const wallColors = [0xd4a574, 0xc4b89a, 0xa08070, 0xe8c8a0, 0xb8d0c0, 0xd0b8b0];
    const roofColors = [0x8b3a0f, 0x6b2a0a, 0xa04020, 0x5a2a1a, 0x3a5a7a];
    const doorMat    = new THREE.MeshLambertMaterial({ color: 0x4a2a0a });

    const place = (fn: (x: number, z: number) => void) => {
      let x = 0, z = 0, tries = 0;
      do { x = minX + rand()*(maxX-minX); z = minZ + rand()*(maxZ-minZ); tries++; }
      while (tooClose(x, z) && tries < 25);
      if (tries < 25) fn(x, z);
    };

    // ── Trees ────────────────────────────────────────────────────────────
    for (let i = 0; i < 40; i++) {
      place((x: number, z: number) => {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.rotation.y = rand() * Math.PI * 2;
        const sc = 0.65 + rand() * 0.7;
        g.scale.setScalar(sc);

        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = 0.15;
        g.add(trunk);

        const lm = leafMats[Math.floor(rand() * leafMats.length)];
        const lo = new THREE.Mesh(foliage1, lm);
        lo.position.y = 0.46;
        g.add(lo);
        // second smaller cone on top for layered look
        const lo2 = new THREE.Mesh(foliage2, lm);
        lo2.position.y = 0.66;
        g.add(lo2);

        this.scene.add(g);
      });
    }

    // ── Houses ───────────────────────────────────────────────────────────
    for (let i = 0; i < 25; i++) {
      place((x: number, z: number) => {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.rotation.y = Math.floor(rand() * 4) * Math.PI / 2;
        const sc = 0.55 + rand() * 0.65;
        g.scale.setScalar(sc);

        const wc = wallColors[Math.floor(rand() * wallColors.length)];
        const rc = roofColors[Math.floor(rand() * roofColors.length)];

        const walls = new THREE.Mesh(wallGeo, new THREE.MeshLambertMaterial({ color: wc }));
        walls.position.y = 0.15;
        g.add(walls);

        const roof = new THREE.Mesh(roofGeo, new THREE.MeshLambertMaterial({ color: rc }));
        roof.position.y = 0.41;
        g.add(roof);

        // door
        const door = new THREE.Mesh(doorGeo, doorMat);
        door.position.set(0, 0.06, 0.21);
        g.add(door);

        this.scene.add(g);
      });
    }
  }

  // ── City map GLB ─────────────────────────────────────────────────────────

  private async buildCityMapGlb(glbUrl: string, refUrl: string, graph: MapGraph): Promise<void> {
    const rampTex = await buildRampFromImage(refUrl);
    return new Promise(resolve => {
      new GLTFLoader().load(glbUrl, (gltf: any) => {
        const model: THREE.Object3D = gltf.scene;
        model.traverse((c: any) => {
          if (!c.isMesh) return;
          injectYUV((c as THREE.Mesh).geometry);
          (c as THREE.Mesh).material = new THREE.MeshLambertMaterial({
            map: rampTex ?? undefined,
          });
        });

        // Compute world bounds from nodes
        const nodes = graph.getAllNodes();
        let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
        for (const n of nodes) {
          const w = this.toWorld(n.pos);
          if (w.x < minX) minX = w.x; if (w.x > maxX) maxX = w.x;
          if (w.z < minZ) minZ = w.z; if (w.z > maxZ) maxZ = w.z;
        }
        const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
        const worldW = maxX - minX + 2.0, worldH = maxZ - minZ + 2.0;

        // Auto-orient: pick the Y rotation (0 or 90°) that best matches worldW/worldH aspect
        const box0  = new THREE.Box3().setFromObject(model);
        const size0 = box0.getSize(new THREE.Vector3());
        const worldAspect = worldW / Math.max(worldH, 0.001);
        const modelAspect = size0.x / Math.max(size0.z, 0.001);
        // If rotating 90° gives a closer aspect ratio match, apply it
        if (Math.abs(Math.log(modelAspect / worldAspect)) >
            Math.abs(Math.log((1 / modelAspect) / worldAspect))) {
          model.rotation.y = Math.PI / 2;
          model.updateMatrixWorld(true);
        }

        // Fit GLB bounding box to world extent (non-uniform XZ to match node layout)
        const box  = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const ctr  = box.getCenter(new THREE.Vector3());
        const scX  = worldW / Math.max(size.x, 0.001);
        const scZ  = worldH / Math.max(size.z, 0.001);
        const scY  = (scX + scZ) / 2;

        model.scale.set(scX, scY, scZ);
        // Recompute after scale to ground the model
        const box2 = new THREE.Box3().setFromObject(model);
        model.position.set(
          cx - ctr.x * scX,
          -box2.min.y,
          cz - ctr.z * scZ,
        );

        this.scene.add(model);
        resolve();
      }, undefined, () => resolve());
    });
  }

  // Only place nav markers (pins + depot) without loading GLB buildings
  private buildMarkers(graph: MapGraph): void {
    const pinGeo  = new THREE.CylinderGeometry(0.10, 0.06, 0.7, 8);
    const pinMat  = new THREE.MeshLambertMaterial({ color: 0xff6644, emissive: 0x441100 });

    for (const id of graph.getDestinationIds()) {
      const wp  = this.toWorld(graph.getNodePosition(id));
      const pin = new THREE.Mesh(pinGeo, pinMat.clone());
      pin.position.set(wp.x, 0.35, wp.z);
      this.scene.add(pin);
      this.destPins.set(id, pin);
    }

    const depotWp  = this.toWorld(graph.getNodePosition(graph.getDepotId()));
    const hexGeo   = new THREE.CylinderGeometry(0.35, 0.35, 0.12, 6);
    const hexMat   = new THREE.MeshLambertMaterial({ color: 0xffd700, emissive: 0x332200 });
    const hex      = new THREE.Mesh(hexGeo, hexMat);
    hex.position.set(depotWp.x, 0.06, depotWp.z);
    this.scene.add(hex);
  }

  private async loadCourier(): Promise<void> {
    return new Promise(resolve => {
      new GLTFLoader().load('assets/player.glb', (gltf: any) => {
        const model: THREE.Object3D = gltf.scene;
        model.traverse((c: any) => {
          if (!c.isMesh) return;
          const mesh = c as THREE.Mesh;
          // Keep original PBR materials, just ensure always-on-top rendering
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m: THREE.Material) => { m.depthTest = false; });
          mesh.renderOrder = 999;
          mesh.castShadow = false;
        });

        const box = new THREE.Box3().setFromObject(model);
        const sz  = box.getSize(new THREE.Vector3());
        const ctr = box.getCenter(new THREE.Vector3());
        const sc  = 0.7 / sz.y;
        model.scale.setScalar(sc);
        model.position.x = -ctr.x * sc;
        this.courierBaseY = -box.min.y * sc;
        model.position.y = this.courierBaseY;
        model.position.z = -ctr.z * sc;

        this.courierModel = model;
        this.courierPivot.add(model);
        resolve();
      }, undefined, () => resolve());
    });
  }

  // ── Animation loop ───────────────────────────────────────────────────────

  private animate = (time: number): void => {
    const delta = Math.min((time - this.lastTime) / 1000, 0.1);
    this.lastTime = time;
    this.animTime += delta;

    // Process active tween
    if (this.activeTween) {
      const t = Math.min(1, (time - this.activeTween.start) / this.activeTween.duration);
      this.activeTween.update(t);
      if (t >= 1) { const r = this.activeTween.resolve; this.activeTween = null; r(); }
    }

    // Camera follows courier + manual pan offset
    this.cameraLookAt.copy(this.courierPivot.position).add(this.cameraPanOffset);
    this.cameraLookAt.y = 0;
    this.camera.position.copy(this.cameraLookAt).add(this.cameraBaseOffset);
    this.camera.lookAt(this.cameraLookAt);
    this.camera.updateMatrixWorld(true);

    // Smooth rotation
    this.currentFacing = lerpAngle(this.currentFacing, this.targetFacing, Math.min(1, delta * 8));
    this.courierPivot.rotation.y = this.currentFacing;

    // Walk animation (same as notDiablo)
    if (this.courierModel) {
      const m = this.courierModel as any;
      if (this.isMoving) {
        const f = 8;
        m.position.y = this.courierBaseY + Math.abs(Math.sin(this.animTime * f)) * 0.06;
        m.rotation.x = -0.12;
        m.rotation.z = Math.sin(this.animTime * f * 0.5) * 0.04;
      } else {
        const s = 1 - Math.pow(0.01, delta);
        m.position.y = this.courierBaseY + (m.position.y - this.courierBaseY) * (1 - s);
        m.rotation.x = m.rotation.x * (1 - s);
        m.rotation.z = m.rotation.z * (1 - s);
      }
    }

    // Destination pin float
    for (const pin of this.destPins.values()) {
      const mat = pin.material as THREE.MeshLambertMaterial;
      if (mat.color.getHex() !== 0x44cc44) {
        pin.position.y = 0.35 + Math.sin(this.animTime * 2 + pin.position.x) * 0.07;
      }
    }

    // Coin particles
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.life -= delta;
      if (c.life <= 0) { this.scene.remove(c.mesh); this.coins.splice(i, 1); continue; }
      c.vel.y -= 6 * delta;
      c.mesh.position.addScaledVector(c.vel, delta);
      c.mesh.rotation.x += delta * 8;
      c.mesh.rotation.z += delta * 5;
      (c.mesh.material as THREE.MeshLambertMaterial).opacity = c.life / c.maxLife;
    }

    this.renderer.render(this.scene, this.camera);
    this.drawMinimap();
    this.raf = requestAnimationFrame(this.animate);
  };

  // ── Path following ───────────────────────────────────────────────────────

  private startMove(from: THREE.Vector3, to: THREE.Vector3, duration: number): Promise<void> {
    return new Promise(resolve => {
      this.targetFacing = Math.atan2(to.x - from.x, to.z - from.z);
      this.isMoving = true;
      this.activeTween = {
        start: performance.now(), duration,
        update: t => { this.courierPivot.position.lerpVectors(from, to, t); },
        resolve,
      };
    });
  }

  private wait(ms: number): Promise<void> { return new Promise(r => setTimeout(r, ms)); }

  private async followPath(graph: MapGraph, path: number[], speedMult: number): Promise<void> {
    const speed = 2.5 * speedMult; // world units / second
    for (let i = 1; i < path.length; i++) {
      const from = this.toWorld(graph.getNodePosition(path[i-1]));
      const to   = this.toWorld(graph.getNodePosition(path[i]));
      await this.startMove(from, to, (from.distanceTo(to) / speed) * 1000);

      if (graph.isDestination(path[i])) {
        this.isMoving = false;
        this.delivered++;
        this.deliveredDests.add(path[i]);
        this.hud.textContent = `配送: ${this.delivered}/${this.total}`;

        // Coin burst + popup
        const wp = this.toWorld(graph.getNodePosition(path[i]));
        const pkgs = this.destPackages.get(path[i]) ?? [];
        const distFactor = 1.0 + this.storedPathCost * 0.005;
        const reward = pkgs.reduce((s, pp) => s + Math.round(pp.pkg.baseReward * distFactor), 0);
        const names  = pkgs.map(pp => pp.pkg.name).join('、') || '包裹';
        this.spawnCoins(wp);
        this.showDeliveryPopup(wp, reward, names);

        const pin = this.destPins.get(path[i]);
        if (pin) {
          (pin.material as THREE.MeshLambertMaterial).color.set(0x44cc44);
          (pin.material as THREE.MeshLambertMaterial).emissive.set(0x114411);
          pin.position.y = 0.35;
        }
        await this.wait(600);
      }
    }
    this.isMoving = false;
  }

  // ── Public API ───────────────────────────────────────────────────────────

  async run(
    graph: MapGraph,
    vehicleId: string,
    orderedDestIds: number[],
    placedPackages: PlacedPackage[],
    totalPathCost: number,
    onComplete: (result: ResultData) => void,
    groundTexUrl?: string,
    groundImgW = 0,
    groundImgH = 0,
    cityGlbUrl?: string,   // if set, use full GLB city map (skips ground/roads/scenery)
    cityGlbRef?: string,
  ): Promise<void> {
    this.graphRef = graph;
    this.deliveredDests.clear();
    this.storedPathCost = totalPathCost;
    this.cameraPanOffset.set(0, 0, 0);
    this.destPackages.clear();
    for (const pp of placedPackages) {
      const list = this.destPackages.get(pp.pkg.destNodeId) ?? [];
      list.push(pp);
      this.destPackages.set(pp.pkg.destNodeId, list);
    }
    this.total = orderedDestIds.length;
    this.hud.textContent = `配送: 0/${this.total}`;

    this.computeMapBounds(graph);

    const route    = [graph.getDepotId(), ...orderedDestIds];
    const expanded = graph.expandRoute(route);

    // Place courier at depot, then immediately snap camera to it
    this.courierPivot.position.copy(this.toWorld(graph.getNodePosition(graph.getDepotId())));
    this.cameraLookAt.set(this.courierPivot.position.x, 0, this.courierPivot.position.z);
    this.camera.position.copy(this.cameraLookAt).add(this.cameraBaseOffset);
    this.camera.lookAt(this.cameraLookAt);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);

    // Start render loop
    this.lastTime = performance.now();
    this.raf = requestAnimationFrame(this.animate);

    // Build scene
    if (cityGlbUrl && cityGlbRef) {
      // GLB city map: the model provides ground + roads + scenery
      this.buildMarkers(graph);
      await Promise.all([
        this.buildCityMapGlb(cityGlbUrl, cityGlbRef, graph),
        this.loadCourier(),
      ]);
    } else {
      // Procedural scene
      this.buildScenery(graph);
      await Promise.all([
        this.buildGround(graph, groundTexUrl, groundImgW, groundImgH),
        this.buildRoads(graph, expanded),
        this.buildBuildings(graph),
        this.loadCourier(),
      ]);
    }


    await this.wait(600);

    const vehicle = getVehicle(vehicleId);
    await this.followPath(graph, expanded, vehicle.speedMultiplier);

    await this.wait(800);
    onComplete(calculateReward(placedPackages, totalPathCost));
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    this.canvas.removeEventListener('touchstart', this.onTouchStart);
    this.canvas.removeEventListener('touchmove',  this.onTouchMove);
    this.canvas.removeEventListener('touchend',   this.onTouchEnd);
    this.canvas.removeEventListener('wheel',      this.onWheel);
    for (const c of this.coins) this.scene.remove(c.mesh);
    this.coins = [];
    this.coinGeo.dispose();
    this.renderer.dispose();
    this.canvas.parentNode?.removeChild(this.canvas);
    this.hud.parentNode?.removeChild(this.hud);
    this.minimapCanvas.parentNode?.removeChild(this.minimapCanvas);
  }
}
