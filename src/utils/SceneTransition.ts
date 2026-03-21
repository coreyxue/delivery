import { GAME_W, GAME_H } from '../config';

export function fadeOut(scene: Phaser.Scene, duration = 300): Promise<void> {
  return new Promise(resolve => {
    const overlay = scene.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x000000, 0)
      .setDepth(1000);
    scene.tweens.add({
      targets: overlay,
      alpha: 1,
      duration,
      onComplete: () => resolve(),
    });
  });
}

export function fadeIn(scene: Phaser.Scene, duration = 300): void {
  const overlay = scene.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x000000, 1)
    .setDepth(1000);
  scene.tweens.add({ targets: overlay, alpha: 0, duration, onComplete: () => overlay.destroy() });
}
