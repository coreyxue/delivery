import Phaser from 'phaser';
import { GAME_W, GAME_H, COLORS } from '../config';
import { getVehicle } from '../data/VehicleRegistry';
import { MapGraph } from '../systems/MapGraph';
import { calculateReward } from '../systems/RewardCalculator';
import { PlacedPackage } from '../types/PackageData';
import { DeliveryData } from '../types/SceneData';
import { MapRenderer } from '../ui/MapRenderer';
import { NodeType } from '../types/MapTypes';

const MAP_SCALE = 0.9;
const BASE_SPEED = 80; // pixels per second in logical space

export class DeliveryScene extends Phaser.Scene {
  private vehicleId = 'basic_bike';
  private orderedDestIds: number[] = [];
  private placedPackages: PlacedPackage[] = [];
  private totalPathCost = 0;
  private graph!: MapGraph;

  private delivered = 0;
  private total = 0;
  private counterTxt!: Phaser.GameObjects.Text;
  private courier!: Phaser.GameObjects.Container;
  private pins = new Map<number, Phaser.GameObjects.Container>();

  constructor() { super({ key: 'Delivery' }); }

  init(data: DeliveryData): void {
    this.vehicleId = data?.vehicleId ?? 'basic_bike';
    this.orderedDestIds = data?.orderedDestIds ?? [];
    this.placedPackages = data?.placedPackages ?? [];
    this.totalPathCost = data?.totalPathCost ?? 0;
    this.delivered = 0;
    this.total = this.orderedDestIds.length;
    this.pins = new Map();
  }

  create(): void {
    this.graph = this.registry.get('mapGraph') as MapGraph;

    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x0d1520);

    // Map
    const mapRenderer = new MapRenderer(this, 0, 0, this.graph, MAP_SCALE);
    this.add.existing(mapRenderer);

    const route = [this.graph.getDepotId(), ...this.orderedDestIds];
    const expanded = this.graph.expandRoute(route);
    mapRenderer.updateRoute(expanded);

    // Destination pins
    for (const destId of this.orderedDestIds) {
      const pos = this.graph.getNodePosition(destId);
      const pin = this.buildPin(pos.x * MAP_SCALE, pos.y * MAP_SCALE);
      this.pins.set(destId, pin);
      this.add.existing(pin);
    }

    // Courier
    const depotPos = this.graph.getNodePosition(this.graph.getDepotId());
    this.courier = this.buildCourier(depotPos.x * MAP_SCALE, depotPos.y * MAP_SCALE);
    this.add.existing(this.courier);

    // HUD
    this.counterTxt = this.add.text(GAME_W / 2, 40, `配送: 0/${this.total}`, {
      fontSize: '28px', color: '#ffffff', stroke: '#000000', strokeThickness: 4,
    }).setOrigin(0.5).setDepth(10);

    // Start movement
    this.time.delayedCall(500, () => this.followPath(expanded));
  }

  private buildCourier(x: number, y: number): Phaser.GameObjects.Container {
    const c = this.add.container(x, y);
    const circle = this.add.circle(0, 0, 14, COLORS.COURIER);
    const txt = this.add.text(0, 0, '🚴', { fontSize: '20px' }).setOrigin(0.5);
    c.add([circle, txt]);
    c.setDepth(50);
    return c;
  }

  private buildPin(x: number, y: number): Phaser.GameObjects.Container {
    const c = this.add.container(x, y);
    const circle = this.add.circle(0, 0, 16, COLORS.DESTINATION).setAlpha(0.9);
    c.add(circle);
    // Pulsing tween
    this.tweens.add({
      targets: circle,
      scaleX: 1.4, scaleY: 1.4,
      alpha: 0.5,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    return c;
  }

  private async followPath(path: number[]): Promise<void> {
    const vehicle = getVehicle(this.vehicleId);

    for (let i = 1; i < path.length; i++) {
      const target = this.graph.getNodePosition(path[i]);
      const tx = target.x * MAP_SCALE;
      const ty = target.y * MAP_SCALE;
      const dist = Phaser.Math.Distance.Between(this.courier.x, this.courier.y, tx, ty);
      const duration = (dist / (BASE_SPEED * vehicle.speedMultiplier)) * 1000;

      await new Promise<void>(resolve => {
        this.tweens.add({
          targets: this.courier,
          x: tx,
          y: ty,
          duration,
          ease: 'Linear',
          onComplete: () => resolve(),
        });
      });

      if (this.graph.isDestination(path[i])) {
        this.delivered++;
        this.counterTxt.setText(`配送: ${this.delivered}/${this.total}`);
        const pin = this.pins.get(path[i]);
        if (pin) {
          this.tweens.killTweensOf(pin.getAt(0));
          (pin.getAt(0) as Phaser.GameObjects.Arc).setFillStyle(COLORS.GREEN).setScale(1).setAlpha(1);
        }
        await new Promise(r => this.time.delayedCall(400, r));
      }
    }

    // Done
    await new Promise(r => this.time.delayedCall(600, r));
    const result = calculateReward(this.placedPackages, this.totalPathCost);
    this.scene.start('Result', result);
  }
}
