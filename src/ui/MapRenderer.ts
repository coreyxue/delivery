import Phaser from 'phaser';
import { MapGraph } from '../systems/MapGraph';
import { NodeType } from '../types/MapTypes';
import { COLORS } from '../config';

export class MapRenderer extends Phaser.GameObjects.Container {
  private gfx: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, x: number, y: number, private graph: MapGraph, private scale2: number = 1) {
    super(scene, x, y);
    this.gfx = scene.add.graphics();
    this.add(this.gfx);
    this.draw();
  }

  draw(highlightPath?: number[]): void {
    this.gfx.clear();
    const s = this.scale2;

    // Draw edges
    for (const edge of this.graph.edges) {
      const a = this.graph.getNodePosition(edge.from);
      const b = this.graph.getNodePosition(edge.to);
      this.gfx.lineStyle(2, COLORS.GRID_BORDER, 0.7);
      this.gfx.beginPath();
      this.gfx.moveTo(a.x * s, a.y * s);
      this.gfx.lineTo(b.x * s, b.y * s);
      this.gfx.strokePath();
    }

    // Draw highlighted route
    if (highlightPath && highlightPath.length > 1) {
      for (let i = 1; i < highlightPath.length; i++) {
        const a = this.graph.getNodePosition(highlightPath[i - 1]);
        const b = this.graph.getNodePosition(highlightPath[i]);
        this.gfx.lineStyle(4, COLORS.ROUTE, 0.9);
        this.gfx.beginPath();
        this.gfx.moveTo(a.x * s, a.y * s);
        this.gfx.lineTo(b.x * s, b.y * s);
        this.gfx.strokePath();
      }
    }

    // Draw nodes
    for (const node of this.graph.getAllNodes()) {
      const p = node.pos;
      let color: number;
      let radius: number;
      if (node.type === NodeType.DEPOT) { color = COLORS.DEPOT; radius = 14; }
      else if (node.type === NodeType.DESTINATION) { color = COLORS.DESTINATION; radius = 12; }
      else { color = COLORS.JUNCTION; radius = 6; }

      this.gfx.fillStyle(color);
      this.gfx.fillCircle(p.x * s, p.y * s, radius);

      if (node.type !== NodeType.JUNCTION) {
        const label = this.scene.add.text(p.x * s, p.y * s - radius - 10, node.label, {
          fontSize: '16px', color: '#ffffff', stroke: '#000000', strokeThickness: 3,
        }).setOrigin(0.5, 1);
        this.add(label);
      }
    }
  }

  updateRoute(highlightPath: number[]): void {
    // Remove old labels then redraw
    this.getAll().forEach(obj => { if (obj !== this.gfx) obj.destroy(); });
    this.draw(highlightPath);
  }
}
