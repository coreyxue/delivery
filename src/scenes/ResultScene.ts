import Phaser from 'phaser';
import { GAME_W, GAME_H, COLORS } from '../config';
import { PlayerProgress } from '../systems/PlayerProgress';
import { ResultData } from '../types/SceneData';
import { fadeIn } from '../utils/SceneTransition';

export class ResultScene extends Phaser.Scene {
  private resultData!: ResultData;

  constructor() { super({ key: 'Result' }); }

  init(data: ResultData): void {
    this.resultData = data;
  }

  create(): void {
    fadeIn(this);
    const d = this.resultData;

    PlayerProgress.addCoins(d.total);
    PlayerProgress.updateBestReward(d.total);

    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, COLORS.BG);

    // Title
    this.add.text(GAME_W / 2, 70, '配送完成！', { fontSize: '46px', color: '#f0c040' }).setOrigin(0.5);

    // Total
    this.add.text(GAME_W / 2, 150, `总收益: ¥${d.total}`, {
      fontSize: '38px', color: '#ffffff', stroke: '#000000', strokeThickness: 3,
    }).setOrigin(0.5);

    // Distance factor
    this.add.text(GAME_W / 2, 210, `距离加成: ×${d.distanceFactor.toFixed(2)}`, {
      fontSize: '22px', color: '#aaaaaa',
    }).setOrigin(0.5);

    // Breakdown header
    const hY = 270;
    this.add.text(40, hY, '包裹', { fontSize: '20px', color: '#888888' });
    this.add.text(GAME_W - 180, hY, '基础', { fontSize: '20px', color: '#888888' }).setOrigin(0, 0);
    this.add.text(GAME_W - 80, hY, '实收', { fontSize: '20px', color: '#888888' }).setOrigin(0, 0);
    this.add.line(GAME_W / 2, hY + 22, 0, 0, GAME_W - 40, 0, 0x334455);

    // Rows
    const rowH = 52;
    d.breakdown.forEach((b, i) => {
      const y = hY + 40 + i * rowH;
      const bg = this.add.rectangle(GAME_W / 2, y, GAME_W - 40, rowH - 4, COLORS.PANEL);
      this.add.text(40, y, b.name, { fontSize: '20px', color: '#ffffff' }).setOrigin(0, 0.5);
      this.add.text(GAME_W - 175, y, `¥${b.baseReward}`, { fontSize: '20px', color: '#aaaaaa' }).setOrigin(0, 0.5);
      this.add.text(GAME_W - 75, y, `¥${b.finalReward}`, { fontSize: '20px', color: '#f0c040' }).setOrigin(0, 0.5);
    });

    // Coins total
    const newCoins = PlayerProgress.getCoins();
    this.add.text(GAME_W / 2, GAME_H - 200, `总硬币: ¥${newCoins}`, {
      fontSize: '24px', color: '#f0c040',
    }).setOrigin(0.5);

    // Buttons
    this.makeButton(GAME_W / 2 - 100, GAME_H - 100, '下一局', () => {
      this.scene.start('MainGame', { vehicleId: 'basic_bike' });
    });
    this.makeButton(GAME_W / 2 + 100, GAME_H - 100, '主界面', () => {
      this.scene.start('Start');
    });
  }

  private makeButton(x: number, y: number, label: string, cb: () => void): void {
    const bg = this.add.rectangle(x, y, 180, 64, COLORS.ACCENT2)
      .setStrokeStyle(2, COLORS.ACCENT)
      .setInteractive({ useHandCursor: true });
    this.add.text(x, y, label, { fontSize: '26px', color: '#fff' }).setOrigin(0.5);
    bg.on('pointerup', () => cb());
  }
}
