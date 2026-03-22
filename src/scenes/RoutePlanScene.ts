import Phaser from 'phaser';
import { GAME_W, GAME_H, COLORS } from '../config';
import { getVehicle } from '../data/VehicleRegistry';
import { MapGraph } from '../systems/MapGraph';
import { PlacedPackage } from '../types/PackageData';
import { RoutePlanData } from '../types/SceneData';
import { MapRenderer } from '../ui/MapRenderer';
import { fadeIn } from '../utils/SceneTransition';

const MAP_HEIGHT = GAME_H * 0.5;
const MAP_SCALE = 0.5;

export class RoutePlanScene extends Phaser.Scene {
  private vehicleId = 'basic_bike';
  private placedPackages: PlacedPackage[] = [];
  private graph!: MapGraph;
  private destIds: number[] = [];
  // map destNodeId -> packages going there
  private destPkgMap = new Map<number, PlacedPackage[]>();
  private mapRenderer!: MapRenderer;
  private rowsContainer!: Phaser.GameObjects.Container;
  private timeTxt!: Phaser.GameObjects.Text;

  constructor() { super({ key: 'RoutePlan' }); }

  init(data: RoutePlanData): void {
    this.vehicleId = data?.vehicleId ?? 'basic_bike';
    this.placedPackages = data?.placedPackages ?? [];
  }

  create(): void {
    fadeIn(this);
    const activeMapKey: string = this.registry.get('activeMapKey') ?? 'mapGraph';
    this.graph = this.registry.get(activeMapKey) as MapGraph;

    // Build dest -> packages map from placed packages
    this.destPkgMap = new Map();
    for (const pp of this.placedPackages) {
      const id = pp.pkg.destNodeId;
      if (!this.destPkgMap.has(id)) this.destPkgMap.set(id, []);
      this.destPkgMap.get(id)!.push(pp);
    }

    // Unique dest IDs, optimized order
    const uniqueDests = [...this.destPkgMap.keys()];
    this.destIds = this.graph.optimizeRoute(this.graph.getDepotId(), uniqueDests);

    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, COLORS.BG);
    this.add.text(GAME_W / 2, 36, '规划路线', { fontSize: '34px', color: '#f0c040' }).setOrigin(0.5);

    // Map
    this.mapRenderer = new MapRenderer(this, 0, 60, this.graph, MAP_SCALE);
    this.add.existing(this.mapRenderer);
    this.updateMap();

    // Divider
    this.add.line(GAME_W / 2, MAP_HEIGHT + 64, 0, 0, GAME_W, 0, 0x334455).setLineWidth(1.5);

    // Route list
    this.add.text(16, MAP_HEIGHT + 72, '配送顺序', { fontSize: '20px', color: '#aaaaaa' });

    this.rowsContainer = this.add.container(0, 0);
    this.buildRows();

    // Time estimate
    this.timeTxt = this.add.text(GAME_W / 2, GAME_H - 120, '', { fontSize: '18px', color: '#777777' }).setOrigin(0.5);
    this.updateTimeEstimate();

    // Optimize button
    const optBtn = this.add.rectangle(GAME_W / 2 - 90, GAME_H - 72, 190, 60, COLORS.ACCENT2)
      .setStrokeStyle(2, COLORS.ACCENT)
      .setInteractive({ useHandCursor: true });
    this.add.text(GAME_W / 2 - 90, GAME_H - 72, '最优路线', { fontSize: '22px', color: '#fff' }).setOrigin(0.5);
    optBtn.on('pointerup', () => {
      this.destIds = this.graph.optimizeRoute(this.graph.getDepotId(), [...this.destIds]);
      this.buildRows();
      this.updateMap();
      this.updateTimeEstimate();
    });

    // Confirm button
    const confBtn = this.add.rectangle(GAME_W / 2 + 100, GAME_H - 72, 170, 60, COLORS.ACCENT)
      .setInteractive({ useHandCursor: true });
    this.add.text(GAME_W / 2 + 100, GAME_H - 72, '出发！', { fontSize: '26px', color: '#fff' }).setOrigin(0.5);
    confBtn.on('pointerup', () => {
      const expanded = this.graph.expandRoute([this.graph.getDepotId(), ...this.destIds]);
      const cost = this.graph.pathCost(expanded);
      this.scene.start('Delivery', {
        orderedDestIds: this.destIds,
        placedPackages: this.placedPackages,
        vehicleId: this.vehicleId,
        totalPathCost: cost,
      });
    });

    // Back
    this.add.text(16, 16, '←', { fontSize: '28px', color: '#556677' })
      .setInteractive({ useHandCursor: true })
      .on('pointerup', () => this.scene.start('PackageSelect', { vehicleId: this.vehicleId }));
  }

  private buildRows(): void {
    this.rowsContainer.removeAll(true);
    const startY = MAP_HEIGHT + 100;
    const rowH = 58;

    this.destIds.forEach((destId, i) => {
      const node = this.graph.getNode(destId);
      const pkgs = this.destPkgMap.get(destId) ?? [];
      const y = startY + i * rowH;
      const row = this.add.container(0, y);

      const bg = this.add.rectangle(GAME_W / 2, 0, GAME_W - 24, rowH - 4, COLORS.PANEL)
        .setStrokeStyle(1, 0x334455);
      row.add(bg);

      // Order number
      row.add(this.add.text(22, 0, `${i + 1}`, {
        fontSize: '22px', color: '#ff8822',
      }).setOrigin(0, 0.5));

      // Destination name
      row.add(this.add.text(56, -10, node.label, {
        fontSize: '20px', color: '#ffffff',
      }).setOrigin(0, 0.5));

      // Package names for this stop
      const pkgStr = pkgs.map(p => p.pkg.name).join('、');
      row.add(this.add.text(56, 12, pkgStr, {
        fontSize: '14px', color: '#6699bb',
      }).setOrigin(0, 0.5));

      // Up/down buttons
      if (i > 0) {
        const up = this.add.text(GAME_W - 70, 0, '▲', { fontSize: '22px', color: '#aaaaaa' })
          .setOrigin(0.5).setInteractive({ useHandCursor: true });
        up.on('pointerup', () => this.swapDests(i, i - 1));
        row.add(up);
      }
      if (i < this.destIds.length - 1) {
        const dn = this.add.text(GAME_W - 28, 0, '▼', { fontSize: '22px', color: '#aaaaaa' })
          .setOrigin(0.5).setInteractive({ useHandCursor: true });
        dn.on('pointerup', () => this.swapDests(i, i + 1));
        row.add(dn);
      }

      this.rowsContainer.add(row);
    });

    this.add.existing(this.rowsContainer);
  }

  private swapDests(a: number, b: number): void {
    [this.destIds[a], this.destIds[b]] = [this.destIds[b], this.destIds[a]];
    this.buildRows();
    this.updateMap();
    this.updateTimeEstimate();
  }

  private updateMap(): void {
    const expanded = this.graph.expandRoute([this.graph.getDepotId(), ...this.destIds]);
    this.mapRenderer.updateRoute(expanded);
  }

  private updateTimeEstimate(): void {
    const vehicle = getVehicle(this.vehicleId);
    const expanded = this.graph.expandRoute([this.graph.getDepotId(), ...this.destIds]);
    const time = this.graph.totalTime(expanded, vehicle.speedMultiplier);
    this.timeTxt.setText(`预计用时: ${time.toFixed(1)} 分钟`);
  }
}
