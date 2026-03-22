import Phaser from 'phaser';
import { MapGraph } from '../systems/MapGraph';
import { DeliveryData } from '../types/SceneData';
import { Delivery3DRunner } from './Delivery3DRunner';

/**
 * Thin Phaser wrapper.
 * Delegates all rendering to Delivery3DRunner (pure Three.js 3D scene).
 * Re-enters Phaser only when delivery is complete → Result scene.
 */
export class DeliveryScene extends Phaser.Scene {
  private vehicleId      = 'basic_bike';
  private orderedDestIds: number[] = [];
  private placedPackages: import('../types/PackageData').PlacedPackage[] = [];
  private totalPathCost  = 0;
  private runner: Delivery3DRunner | null = null;

  constructor() { super({ key: 'Delivery' }); }

  init(data: DeliveryData): void {
    this.vehicleId      = data?.vehicleId      ?? 'basic_bike';
    this.orderedDestIds = data?.orderedDestIds  ?? [];
    this.placedPackages = data?.placedPackages  ?? [];
    this.totalPathCost  = data?.totalPathCost   ?? 0;
  }

  create(): void {
    const activeMapKey: string = this.registry.get('activeMapKey') ?? 'mapGraph';
    const graph = this.registry.get(activeMapKey) as MapGraph;

    const isSf = activeMapKey === 'mapGraph_sf';

    const groundTex  = isSf ? 'assets/sf_ground.jpg' : undefined;
    const groundImgW = isSf ? 800 : 0;
    const groundImgH = isSf ? 800 : 0;

    this.runner = new Delivery3DRunner();
    this.runner.run(
      graph,
      this.vehicleId,
      this.orderedDestIds,
      this.placedPackages,
      this.totalPathCost,
      (result) => {
        this.runner?.destroy();
        this.runner = null;
        this.scene.start('Result', result);
      },
      groundTex,
      groundImgW,
      groundImgH,
    );
  }

  // Clean up if the scene is shut down externally (e.g. back button)
  shutdown(): void {
    this.runner?.destroy();
    this.runner = null;
  }
}
