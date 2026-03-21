import Phaser from 'phaser';
import { PackageData } from '../types/PackageData';
import { ShapePreview } from './ShapePreview';
import { COLORS } from '../config';

export class PackageCard extends Phaser.GameObjects.Container {
  private bg: Phaser.GameObjects.Rectangle;
  private preview: ShapePreview;
  public readonly pkg: PackageData;
  public homeX = 0;
  public homeY = 0;

  constructor(scene: Phaser.Scene, x: number, y: number, pkg: PackageData, width = 220, height = 100) {
    super(scene, x, y);
    this.pkg = pkg;

    const alpha = pkg.selectable ? 1 : 0.35;

    this.bg = scene.add.rectangle(0, 0, width, height, COLORS.PANEL)
      .setStrokeStyle(2, pkg.selectable ? pkg.color : 0x444444);
    this.add(this.bg);

    // Shape preview on left
    this.preview = new ShapePreview(scene, -width / 2 + 44, 0);
    this.preview.drawShape(pkg.shape, 16, pkg.color, alpha);
    scene.add.existing(this.preview);
    this.add(this.preview);

    // Name text
    const name = scene.add.text(-width / 2 + 90, -18, pkg.name, {
      fontSize: '20px', color: pkg.selectable ? '#ffffff' : '#666666',
    });
    this.add(name);

    // Reward text
    const reward = scene.add.text(-width / 2 + 90, 4, `¥${pkg.baseReward}`, {
      fontSize: '18px', color: pkg.selectable ? '#f0c040' : '#555555',
    });
    this.add(reward);

    // Tags
    if (pkg.tags.length > 1) {
      const tagNames: Record<number, string> = { 1: '易碎', 2: '生鲜', 3: '宠物', 4: '危险' };
      const tagStr = pkg.tags.slice(1).map(t => tagNames[t] ?? '').join(' ');
      const tag = scene.add.text(width / 2 - 8, -height / 2 + 8, tagStr, {
        fontSize: '14px', color: '#ffaa44',
      }).setOrigin(1, 0);
      this.add(tag);
    }

    if (pkg.selectable) {
      this.bg.setInteractive({ useHandCursor: true });
    }
  }

  highlight(on: boolean): void {
    this.bg.setStrokeStyle(on ? 3 : 2, on ? COLORS.ACCENT : (this.pkg.selectable ? this.pkg.color : 0x444444));
  }

  setDim(on: boolean): void {
    this.setAlpha(on ? 0.4 : 1);
  }
}
