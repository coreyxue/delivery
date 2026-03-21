import Phaser from 'phaser';
import { GridInventory } from '../systems/GridInventory';
import { COLORS } from '../config';

export class GridDisplay extends Phaser.GameObjects.Container {
  private gfx: Phaser.GameObjects.Graphics;

  constructor(
    scene: Phaser.Scene,
    x: number, y: number,
    public readonly cols: number,
    public readonly rows: number,
    public readonly cellSize: number,
  ) {
    super(scene, x, y);
    this.gfx = scene.add.graphics();
    this.add(this.gfx);
    this.drawEmpty();
  }

  private drawEmpty(): void {
    this.gfx.clear();
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        this.drawCell(c, r, COLORS.GRID_EMPTY, COLORS.GRID_BORDER);
      }
    }
  }

  private drawCell(col: number, row: number, fill: number, border: number, alpha = 1): void {
    const x = col * this.cellSize;
    const y = row * this.cellSize;
    const s = this.cellSize;
    this.gfx.fillStyle(fill, alpha);
    this.gfx.fillRect(x + 1, y + 1, s - 2, s - 2);
    this.gfx.lineStyle(1, border, 0.8);
    this.gfx.strokeRect(x + 1, y + 1, s - 2, s - 2);
  }

  redraw(inventory: GridInventory, colorMap: Map<string, number>): void {
    this.gfx.clear();
    const cells = inventory.getCells();
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const pkgId = cells[r][c];
        const fill = pkgId ? (colorMap.get(pkgId) ?? 0x888888) : COLORS.GRID_EMPTY;
        const border = pkgId ? Phaser.Display.Color.IntegerToColor(fill).lighten(30).color : COLORS.GRID_BORDER;
        this.drawCell(c, r, fill, border);
      }
    }
    // border
    this.gfx.lineStyle(2, 0x4488aa, 1);
    this.gfx.strokeRect(0, 0, this.cols * this.cellSize, this.rows * this.cellSize);
  }

  drawPreview(col: number, row: number, shape: number[][], valid: boolean): void {
    const color = valid ? COLORS.VALID : COLORS.INVALID;
    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (!shape[r][c]) continue;
        this.gfx.fillStyle(color, 0.5);
        const x = (col + c) * this.cellSize + 1;
        const y = (row + r) * this.cellSize + 1;
        const s = this.cellSize - 2;
        this.gfx.fillRect(x, y, s, s);
      }
    }
  }

  getCellAt(worldX: number, worldY: number): { col: number; row: number } | null {
    const lx = worldX - this.x;
    const ly = worldY - this.y;
    const col = Math.floor(lx / this.cellSize);
    const row = Math.floor(ly / this.cellSize);
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return null;
    return { col, row };
  }

  getCellWorldPos(col: number, row: number): { x: number; y: number } {
    return {
      x: this.x + (col + 0.5) * this.cellSize,
      y: this.y + (row + 0.5) * this.cellSize,
    };
  }

  getTotalWidth(): number { return this.cols * this.cellSize; }
  getTotalHeight(): number { return this.rows * this.cellSize; }
}
