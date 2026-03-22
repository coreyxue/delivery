import Phaser from 'phaser';
import { GAME_W, GAME_H, COLORS } from '../config';
import { PlayerProgress } from '../systems/PlayerProgress';
import { fadeIn } from '../utils/SceneTransition';

export class StartScene extends Phaser.Scene {
  constructor() { super({ key: 'Start' }); }

  private activeMapKey = 'mapGraph';

  create(): void {
    fadeIn(this);
    this.activeMapKey = this.registry.get('activeMapKey') ?? 'mapGraph';

    // Background gradient
    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, COLORS.BG);

    // Title
    this.add.text(GAME_W / 2, GAME_H * 0.16, '配送急递', {
      fontSize: '72px', color: '#f0c040',
      stroke: '#000000', strokeThickness: 6,
    }).setOrigin(0.5);

    this.add.text(GAME_W / 2, GAME_H * 0.26, 'Delivery Rush', {
      fontSize: '28px', color: '#aaaaaa',
    }).setOrigin(0.5);

    // Coins display
    const coins = PlayerProgress.getCoins();
    this.add.text(GAME_W / 2, GAME_H * 0.34, `硬币: ¥${coins}`, {
      fontSize: '28px', color: COLORS.GOLD.toString(16).padStart(6, '0').replace(/^/, '#'),
    }).setOrigin(0.5);

    // Best reward
    const best = PlayerProgress.getBestReward();
    if (best > 0) {
      this.add.text(GAME_W / 2, GAME_H * 0.40, `最高收益: ¥${best}`, {
        fontSize: '22px', color: '#888888',
      }).setOrigin(0.5);
    }

    // Map selection label
    this.add.text(GAME_W / 2, GAME_H * 0.48, '选择地图', {
      fontSize: '18px', color: '#7799bb',
    }).setOrigin(0.5);

    // Map selection buttons
    const mapBtnW = 160, mapBtnH = 52;
    const mapBtnY = GAME_H * 0.55;
    const cityBg = this.add.rectangle(GAME_W / 2 - mapBtnW / 2 - 8, mapBtnY, mapBtnW, mapBtnH, COLORS.ACCENT2)
      .setStrokeStyle(2, COLORS.ACCENT)
      .setInteractive({ useHandCursor: true });
    this.add.text(GAME_W / 2 - mapBtnW / 2 - 8, mapBtnY, '虚构城市', { fontSize: '22px', color: '#ffffff' }).setOrigin(0.5);
    const sfBg = this.add.rectangle(GAME_W / 2 + mapBtnW / 2 + 8, mapBtnY, mapBtnW, mapBtnH, COLORS.ACCENT2)
      .setStrokeStyle(2, COLORS.ACCENT)
      .setInteractive({ useHandCursor: true });
    this.add.text(GAME_W / 2 + mapBtnW / 2 + 8, mapBtnY, '旧金山', { fontSize: '22px', color: '#ffffff' }).setOrigin(0.5);

    const updateMapButtons = () => {
      cityBg.setFillStyle(this.activeMapKey === 'mapGraph' ? COLORS.ACCENT : COLORS.ACCENT2);
      sfBg.setFillStyle(this.activeMapKey === 'mapGraph_sf' ? COLORS.ACCENT : COLORS.ACCENT2);
    };
    updateMapButtons();

    cityBg.on('pointerdown', () => {
      this.activeMapKey = 'mapGraph';
      this.registry.set('activeMapKey', 'mapGraph');
      updateMapButtons();
    });
    sfBg.on('pointerdown', () => {
      this.activeMapKey = 'mapGraph_sf';
      this.registry.set('activeMapKey', 'mapGraph_sf');
      updateMapButtons();
    });

    // Start button
    this.makeButton(GAME_W / 2, GAME_H * 0.66, '开始游戏', () => {
      this.scene.start('MainGame', { vehicleId: 'basic_bike' });
    });

    // Vehicle select button
    this.makeButton(GAME_W / 2, GAME_H * 0.76, '选择载具', () => {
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
