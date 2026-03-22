import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Small Three.js panel that shows the player model with 360° drag-to-spin.
 * Positioned via CSS fixed coordinates derived from the Phaser canvas bounds.
 */
export class VehiclePreview3D {
  private renderer: THREE.WebGLRenderer;
  private scene:    THREE.Scene;
  private camera:   THREE.PerspectiveCamera;
  private canvas:   HTMLCanvasElement;
  private pivot:    THREE.Group;
  private raf = 0;
  private rotY   = 0;
  private dragX  = 0;
  private active = false; // dragging

  constructor(cssLeft: number, cssTop: number, cssSize: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = [
      'position:fixed',
      `left:${cssLeft}px`,
      `top:${cssTop}px`,
      `width:${cssSize}px`,
      `height:${cssSize}px`,
      'z-index:105',
      'border-radius:10px',
      'border:1px solid rgba(100,180,255,0.22)',
      'touch-action:none',
      'background:#080e18',
    ].join(';');
    document.body.appendChild(this.canvas);

    const dpr = Math.min(window.devicePixelRatio, 2);
    const px  = Math.round(cssSize * dpr);
    this.canvas.width  = px;
    this.canvas.height = px;

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(cssSize, cssSize, false);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x080e18);

    this.camera = new THREE.PerspectiveCamera(36, 1, 0.01, 100);
    this.camera.position.set(0, 1.1, 3.0);
    this.camera.lookAt(0, 0.6, 0);

    // Lights
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const key = new THREE.DirectionalLight(0xffeedd, 1.5);
    key.position.set(3, 5, 4);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x4499cc, 0.5);
    rim.position.set(-3, 2, -3);
    this.scene.add(rim);

    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);

    this.loadModel();
    this.setupInput();
    this.animate();
  }

  private loadModel(): void {
    new GLTFLoader().load('assets/player.glb', (gltf: any) => {
      const model: THREE.Object3D = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const sz  = box.getSize(new THREE.Vector3());
      const ctr = box.getCenter(new THREE.Vector3());
      const sc  = 1.8 / Math.max(sz.y, 0.001);
      model.scale.setScalar(sc);
      model.position.set(-ctr.x * sc, -box.min.y * sc, -ctr.z * sc);
      this.pivot.add(model);
    });
  }

  private setupInput(): void {
    const c = this.canvas;

    // Touch
    c.addEventListener('touchstart', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (e.touches.length === 1) { this.active = true; this.dragX = e.touches[0].clientX; }
    }, { passive: false });
    c.addEventListener('touchmove', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (this.active && e.touches.length === 1) {
        this.rotY += (e.touches[0].clientX - this.dragX) * 0.020;
        this.dragX = e.touches[0].clientX;
      }
    }, { passive: false });
    c.addEventListener('touchend',   (e) => { e.preventDefault(); this.active = false; }, { passive: false });

    // Mouse (desktop)
    c.addEventListener('mousedown', (e) => { this.active = true;  this.dragX = e.clientX; });
    c.addEventListener('mousemove', (e) => {
      if (this.active) { this.rotY += (e.clientX - this.dragX) * 0.020; this.dragX = e.clientX; }
    });
    c.addEventListener('mouseup', () => { this.active = false; });
  }

  private animate = (): void => {
    this.raf = requestAnimationFrame(this.animate);
    if (!this.active) this.rotY += 0.007; // slow auto-spin
    this.pivot.rotation.y = this.rotY;
    this.renderer.render(this.scene, this.camera);
  };

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.renderer.dispose();
    this.canvas.parentNode?.removeChild(this.canvas);
  }
}
