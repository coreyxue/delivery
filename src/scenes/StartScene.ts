import Phaser from 'phaser';
import { GAME_W, GAME_H, COLORS } from '../config';
import { PlayerProgress } from '../systems/PlayerProgress';
import { fadeIn } from '../utils/SceneTransition';

export class StartScene extends Phaser.Scene {
  constructor() { super({ key: 'Start' }); }

  create(): void {
    fadeIn(this);

    // Background gradient
    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, COLORS.BG);

    // Title
    this.add.text(GAME_W / 2, GAME_H * 0.28, '配送急递', {
      fontSize: '72px', color: '#f0c040',
      stroke: '#000000', strokeThickness: 6,
    }).setOrigin(0.5);

    this.add.text(GAME_W / 2, GAME_H * 0.38, 'Delivery Rush', {
      fontSize: '28px', color: '#aaaaaa',
    }).setOrigin(0.5);

    // Coins display
    const coins = PlayerProgress.getCoins();
    this.add.text(GAME_W / 2, GAME_H * 0.48, `硬币: ¥${coins}`, {
      fontSize: '28px', color: COLORS.GOLD.toString(16).padStart(6, '0').replace(/^/, '#'),
    }).setOrigin(0.5);

    // Best reward
    const best = PlayerProgress.getBestReward();
    if (best > 0) {
      this.add.text(GAME_W / 2, GAME_H * 0.54, `最高收益: ¥${best}`, {
        fontSize: '22px', color: '#888888',
      }).setOrigin(0.5);
    }

    // Start button
    this.makeButton(GAME_W / 2, GAME_H * 0.65, '开始游戏', () => {
      this.scene.start('MainGame', { vehicleId: 'basic_bike' });
    });

    // Vehicle select button
    this.makeButton(GAME_W / 2, GAME_H * 0.75, '选择载具', () => {
      this.scene.start('VehicleSelect');
    });
  }

  private makeButton(x: number, y: number, label: string, cb: () => void): void {
    const w = 280, h = 70;
    const bg = this.add.rectangle(x, y, w, h, COLORS.ACCENT2)
      .setStrokeStyle(2, COLORS.ACCENT)
      .setInteractive({ useHandCursor: true });
    const txt = this.add.text(x, y, label, { fontSize: '30px', color: '#ffffff' }).setOrigin(0.5);
    bg.on('pointerdown', () => { bg.setFillStyle(COLORS.ACCENT); });
    bg.on('pointerup', () => { bg.setFillStyle(COLORS.ACCENT2); cb(); });
    bg.on('pointerout', () => { bg.setFillStyle(COLORS.ACCENT2); });
  }
}
