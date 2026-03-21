import Phaser from 'phaser';
import { GAME_W, GAME_H } from './config';
import { BootScene } from './scenes/BootScene';
import { StartScene } from './scenes/StartScene';
import { VehicleSelectScene } from './scenes/VehicleSelectScene';
import { MainGameScene } from './scenes/MainGameScene';
import { DeliveryScene } from './scenes/DeliveryScene';
import { ResultScene } from './scenes/ResultScene';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  width: GAME_W,
  height: GAME_H,
  backgroundColor: '#000000',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [
    BootScene,
    StartScene,
    VehicleSelectScene,
    MainGameScene,
    DeliveryScene,
    ResultScene,
  ],
  input: {
    activePointers: 2,
  },
};

new Phaser.Game(config);
