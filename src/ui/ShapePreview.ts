import Phaser from 'phaser';

export class ShapePreview extends Phaser.GameObjects.Graphics {
  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, { x, y });
  }

  drawShape(shape: number[][], cellSize: number, color: number, alpha = 1): void {
    this.clear();
    const rows = shape.length;
    const cols = shape[0].length;
    const totalW = cols * cellSize;
    const totalH = rows * cellSize;
    const ox = -totalW / 2;
    const oy = -totalH / 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!shape[r][c]) continue;
        const x = ox + c * cellSize;
        const y = oy + r * cellSize;
        this.fillStyle(color, alpha);
        this.fillRect(x + 1, y + 1, cellSize - 2, cellSize - 2);
        this.lineStyle(1, 0xffffff, 0.3);
        this.strokeRect(x + 1, y + 1, cellSize - 2, cellSize - 2);
      }
    }
  }
}
