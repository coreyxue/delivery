import Phaser from 'phaser';
import { GAME_W, GAME_H, COLORS } from '../config';
import { VEHICLES } from '../data/VehicleRegistry';
import { PlayerProgress } from '../systems/PlayerProgress';
import { VehicleData } from '../types/VehicleData';
import { fadeIn } from '../utils/SceneTransition';

export class VehicleSelectScene extends Phaser.Scene {
  private selectedId = 'basic_bike';

  constructor() { super({ key: 'VehicleSelect' }); }

  create(): void {
    fadeIn(this);
    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, COLORS.BG);
    this.add.text(GAME_W / 2, 60, '选择载具', { fontSize: '40px', color: '#f0c040' }).setOrigin(0.5);

    const coins = PlayerProgress.getCoins();
    this.add.text(GAME_W - 20, 60, `¥${coins}`, { fontSize: '26px', color: '#f0c040' }).setOrigin(1, 0.5);

    const startY = 140;
    const cardH = 130;
    VEHICLES.forEach((v, i) => {
      this.drawVehicleCard(v, GAME_W / 2, startY + i * (cardH + 12));
    });

    // Confirm button
    const btn = this.add.rectangle(GAME_W / 2, GAME_H - 80, 280, 70, COLORS.ACCENT)
      .setInteractive({ useHandCursor: true });
    this.add.text(GAME_W / 2, GAME_H - 80, '确认', { fontSize: '30px', color: '#fff' }).setOrigin(0.5);
    btn.on('pointerup', () => {
      this.scene.start('MainGame', { vehicleId: this.selectedId });
    });
  }

  private drawVehicleCard(v: VehicleData, x: number, y: number): void {
    const unlocked = PlayerProgress.isUnlocked(v.id);
    const w = 480, h = 120;

    const bg = this.add.rectangle(x, y, w, h, COLORS.PANEL)
      .setStrokeStyle(2, this.selectedId === v.id ? v.color : 0x333333)
      .setInteractive({ useHandCursor: true });

    const nameColor = unlocked ? '#ffffff' : '#666666';
    this.add.text(x - w / 2 + 20, y - 30, v.name, { fontSize: '24px', color: nameColor });
    this.add.text(x - w / 2 + 20, y + 2, v.description, { fontSize: '18px', color: '#888888' });
    this.add.text(x - w / 2 + 20, y + 28, `网格: ${v.gridWidth}×${v.gridHeight}  速度: ${v.speedMultiplier}x`, {
      fontSize: '16px', color: '#aaaaaa',
    });

    if (!unlocked) {
      const costBtn = this.add.text(x + w / 2 - 20, y, `解锁 ¥${v.unlockCost}`, {
        fontSize: '20px', color: '#ffaa44', backgroundColor: '#333333', padding: { x: 8, y: 4 },
      }).setOrigin(1, 0.5).setInteractive({ useHandCursor: true });
      costBtn.on('pointerup', () => {
        if (PlayerProgress.spendCoins(v.unlockCost)) {
          PlayerProgress.unlockVehicle(v.id);
          this.scene.restart();
        }
      });
    }

    bg.on('pointerup', () => {
      if (!unlocked) return;
      this.selectedId = v.id;
      this.scene.restart(); // simple redraw
    });
  }
}
