import Phaser from 'phaser';
import { MapGraph } from '../systems/MapGraph';
import { NodeType } from '../types/MapTypes';

export class MapRenderer extends Phaser.GameObjects.Container {
  private gfx: Phaser.GameObjects.Graphics;

  constructor(
    scene: Phaser.Scene, x: number, y: number,
    private graph: MapGraph, private scale2: number = 1,
    private showBackground = true,
  ) {
    super(scene, x, y);
    this.gfx = scene.add.graphics();
    this.add(this.gfx);
    this.draw();
  }

  draw(highlightPath?: number[]): void {
    this.gfx.clear();

    // Build set of highlighted edge pairs
    const routeEdgeSet = new Set<string>();
    if (highlightPath && highlightPath.length > 1) {
      for (let i = 1; i < highlightPath.length; i++) {
        const a = Math.min(highlightPath[i - 1], highlightPath[i]);
        const b = Math.max(highlightPath[i - 1], highlightPath[i]);
        routeEdgeSet.add(`${a}-${b}`);
      }
    }

    if (this.showBackground) this.drawBackground();

    // Draw edges
    for (const edge of this.graph.edges) {
      const a = this.graph.getNodePosition(edge.from);
      const b = this.graph.getNodePosition(edge.to);
      const key = `${Math.min(edge.from, edge.to)}-${Math.max(edge.from, edge.to)}`;
      this.drawEdge(a, b, routeEdgeSet.has(key));
    }

    // Weight labels (drawn after all edges so they appear on top)
    for (const edge of this.graph.edges) {
      const a = this.graph.getNodePosition(edge.from);
      const b = this.graph.getNodePosition(edge.to);
      const key = `${Math.min(edge.from, edge.to)}-${Math.max(edge.from, edge.to)}`;
      const onRoute = routeEdgeSet.has(key);
      const s = this.scale2;
      const mx = (a.x + b.x) / 2 * s;
      const my = (a.y + b.y) / 2 * s;

      const weightTxt = this.scene.add.text(mx, my, `${edge.weight}`, {
        fontSize: '11px',
        color: onRoute ? '#ffdd55' : '#88aacc',
        stroke: '#000000',
        strokeThickness: 3,
        backgroundColor: onRoute ? '#00000099' : '#00000066',
        padding: { x: 3, y: 2 },
      }).setOrigin(0.5);
      this.add(weightTxt);
    }

    // Draw nodes
    for (const node of this.graph.getAllNodes()) {
      this.drawNode(node);
    }
  }

  private drawBackground(): void {
    const s = this.scale2;
    const nodes = this.graph.getAllNodes();
    if (nodes.length === 0) return;

    // Compute bounding box of all nodes
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.pos.x);
      minY = Math.min(minY, n.pos.y);
      maxX = Math.max(maxX, n.pos.x);
      maxY = Math.max(maxY, n.pos.y);
    }
    const pad = 40;
    const rx = (minX - pad) * s;
    const ry = (minY - pad) * s;
    const rw = (maxX - minX + pad * 2) * s;
    const rh = (maxY - minY + pad * 2) * s;

    // Base background
    this.gfx.fillStyle(0x0e1f2e, 1);
    this.gfx.fillRect(rx, ry, rw, rh);

    // Subtle "city block" texture: scattered semi-transparent rectangles
    this.gfx.fillStyle(0x1a3a5a, 0.04);
    const blockCount = 20;
    const seed = 42;
    for (let i = 0; i < blockCount; i++) {
      // Deterministic pseudo-random via simple LCG
      const t = ((seed * (i * 7 + 3) * 1664525 + 1013904223) & 0x7fffffff) / 0x7fffffff;
      const t2 = ((seed * (i * 13 + 7) * 1664525 + 1013904223) & 0x7fffffff) / 0x7fffffff;
      const t3 = ((seed * (i * 19 + 11) * 1664525 + 1013904223) & 0x7fffffff) / 0x7fffffff;
      const t4 = ((seed * (i * 23 + 17) * 1664525 + 1013904223) & 0x7fffffff) / 0x7fffffff;
      const bx = rx + t * rw;
      const by = ry + t2 * rh;
      const bw = t3 * 60 * s + 20 * s;
      const bh = t4 * 40 * s + 15 * s;
      this.gfx.fillRect(bx, by, bw, bh);
    }
  }

  private drawEdge(a: { x: number; y: number }, b: { x: number; y: number }, onRoute: boolean): void {
    const s = this.scale2;
    const ax = a.x * s, ay = a.y * s, bx = b.x * s, by = b.y * s;

    if (onRoute) {
      // Glow layer
      this.gfx.lineStyle(9, 0x003366, 0.35);
      this.gfx.beginPath();
      this.gfx.moveTo(ax, ay);
      this.gfx.lineTo(bx, by);
      this.gfx.strokePath();

      // Highlight layer
      this.gfx.lineStyle(5, 0x00ccff, 0.9);
      this.gfx.beginPath();
      this.gfx.moveTo(ax, ay);
      this.gfx.lineTo(bx, by);
      this.gfx.strokePath();
    } else {
      // Shadow layer
      this.gfx.lineStyle(5, 0x000000, 0.3);
      this.gfx.beginPath();
      this.gfx.moveTo(ax, ay);
      this.gfx.lineTo(bx, by);
      this.gfx.strokePath();

      // Road surface layer
      this.gfx.lineStyle(3, 0x1a3a5a, 0.8);
      this.gfx.beginPath();
      this.gfx.moveTo(ax, ay);
      this.gfx.lineTo(bx, by);
      this.gfx.strokePath();
    }
  }

  private drawNode(node: { id: number; pos: { x: number; y: number }; type: NodeType; label: string }): void {
    const s = this.scale2;
    const px = node.pos.x * s;
    const py = node.pos.y * s;

    if (node.type === NodeType.DEPOT) {
      // Hexagon background, gold
      this.gfx.fillStyle(0xffd700, 1);
      const r = 18;
      const hex: number[] = [];
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 6;
        hex.push(px + r * Math.cos(angle), py + r * Math.sin(angle));
      }
      this.gfx.fillPoints(
        hex.reduce<{ x: number; y: number }[]>((acc, _, i, arr) =>
          i % 2 === 0 ? [...acc, { x: arr[i], y: arr[i + 1] }] : acc, []),
        true
      );

      // Label with background
      const label = this.scene.add.text(px, py - 28, node.label, {
        fontSize: '14px',
        color: '#ffffff',
        stroke: '#000000',
        strokeThickness: 3,
        backgroundColor: '#00000088',
        padding: { x: 4, y: 2 },
      }).setOrigin(0.5, 1);
      this.add(label);

    } else if (node.type === NodeType.DESTINATION) {
      // Circle background, blue with white stroke
      this.gfx.fillStyle(0x2a6a9a, 1);
      this.gfx.fillCircle(px, py, 15);
      this.gfx.lineStyle(1.5, 0xffffff, 0.9);
      this.gfx.strokeCircle(px, py, 15);

      // Label with background
      const label = this.scene.add.text(px, py - 24, node.label, {
        fontSize: '14px',
        color: '#ffffff',
        stroke: '#000000',
        strokeThickness: 3,
        backgroundColor: '#00000088',
        padding: { x: 4, y: 2 },
      }).setOrigin(0.5, 1);
      this.add(label);

    } else {
      // JUNCTION: not rendered
    }
  }

  updateRoute(highlightPath: number[]): void {
    this.getAll().forEach(obj => { if (obj !== this.gfx) obj.destroy(); });
    this.draw(highlightPath);
  }

  setZoom(zoom: number): void {
    const inv = 1 / zoom;
    this.getAll().forEach(obj => {
      if (obj instanceof Phaser.GameObjects.Text) {
        obj.setScale(inv);
      }
    });
  }
}
