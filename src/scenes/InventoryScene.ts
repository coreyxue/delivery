import Phaser from 'phaser';
import { GAME_W, GAME_H, COLORS } from '../config';
import { getVehicle } from '../data/VehicleRegistry';
import { GridInventory } from '../systems/GridInventory';
import { RotationHandler } from '../systems/RotationHandler';
import { PackageData, PlacedPackage } from '../types/PackageData';
import { InventoryData } from '../types/SceneData';
import { GridDisplay } from '../ui/GridDisplay';
import { ShapePreview } from '../ui/ShapePreview';
import { fadeIn } from '../utils/SceneTransition';

const CELL_SIZE = 80;
const SIDEBAR_X = 420;
const SIDEBAR_CARD_H = 80;

interface SideCard {
  pkg: PackageData;
  container: Phaser.GameObjects.Container;
  placed: boolean;
}

export class InventoryScene extends Phaser.Scene {
  private vehicleId = 'basic_bike';
  private packages: PackageData[] = [];
  private inventory!: GridInventory;
  private gridDisplay!: GridDisplay;
  private sideCards: SideCard[] = [];
  private colorMap = new Map<string, number>();

  // Drag state
  private dragging: SideCard | null = null;
  private dragRotation = 0;
  private dragProxy: Phaser.GameObjects.Container | null = null;
  private dragOffX = 0;
  private dragOffY = 0;

  constructor() { super({ key: 'Inventory' }); }

  init(data: InventoryData): void {
    this.vehicleId = data?.vehicleId ?? 'basic_bike';
    this.packages = data?.selectedPackages ?? [];
    this.dragging = null;
    this.dragProxy = null;
    this.sideCards = [];
    this.colorMap = new Map();
  }

  create(): void {
    fadeIn(this);
    const vehicle = getVehicle(this.vehicleId);
    this.inventory = new GridInventory(vehicle.gridWidth, vehicle.gridHeight);

    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, COLORS.BG);
    this.add.text(GAME_W / 2, 40, '装载货物', { fontSize: '34px', color: '#f0c040' }).setOrigin(0.5);

    // Grid centered left side
    const gridW = vehicle.gridWidth * CELL_SIZE;
    const gridH = vehicle.gridHeight * CELL_SIZE;
    const gridX = (SIDEBAR_X - gridW) / 2;
    const gridY = (GAME_H - gridH) / 2;
    this.gridDisplay = new GridDisplay(this, gridX, gridY, vehicle.gridWidth, vehicle.gridHeight, CELL_SIZE);
    this.add.existing(this.gridDisplay);

    // Grid label
    this.add.text(SIDEBAR_X / 2, gridY - 30, `${vehicle.name}  ${vehicle.gridWidth}×${vehicle.gridHeight}`, {
      fontSize: '18px', color: '#888888',
    }).setOrigin(0.5);

    // Sidebar divider
    this.add.line(SIDEBAR_X, GAME_H / 2, 0, 0, 0, GAME_H, 0x334455);

    // Sidebar packages
    this.packages.forEach((pkg, i) => {
      this.colorMap.set(pkg.id, pkg.color);
      const card = this.buildSideCard(pkg, i);
      this.sideCards.push(card);
    });

    // Rotate button
    const rotBtn = this.add.rectangle(GAME_W - 60, GAME_H - 80, 100, 60, COLORS.ACCENT2)
      .setStrokeStyle(2, COLORS.ACCENT)
      .setInteractive({ useHandCursor: true });
    this.add.text(GAME_W - 60, GAME_H - 80, '旋转', { fontSize: '22px', color: '#fff' }).setOrigin(0.5);
    rotBtn.on('pointerup', () => this.rotateDrag());

    // Confirm button
    const confBtn = this.add.rectangle(GAME_W - 60, GAME_H - 160, 100, 60, 0x224433)
      .setStrokeStyle(2, 0x446655)
      .setInteractive({ useHandCursor: true })
      .setName('confirmBtn');
    const confTxt = this.add.text(GAME_W - 60, GAME_H - 160, '确认', { fontSize: '22px', color: '#888' })
      .setOrigin(0.5).setName('confirmTxt');
    confBtn.on('pointerup', () => {
      const placed = this.inventory.getPlaced();
      if (placed.length === 0) return;
      this.scene.start('RoutePlan', { placedPackages: placed, vehicleId: this.vehicleId });
    });

    // Back button
    this.add.text(40, 40, '← 返回', { fontSize: '22px', color: '#888888' })
      .setInteractive({ useHandCursor: true })
      .on('pointerup', () => this.scene.start('PackageSelect', { vehicleId: this.vehicleId }));

    this.setupInput();
  }

  private buildSideCard(pkg: PackageData, index: number): SideCard {
    const y = 100 + index * (SIDEBAR_CARD_H + 8);
    const container = this.add.container(SIDEBAR_X + (GAME_W - SIDEBAR_X) / 2, y);

    const cw = GAME_W - SIDEBAR_X - 20;
    const bg = this.add.rectangle(0, 0, cw, SIDEBAR_CARD_H, COLORS.PANEL)
      .setStrokeStyle(2, pkg.color)
      .setInteractive({ useHandCursor: true });
    container.add(bg);

    const preview = new ShapePreview(this, -cw / 2 + 30, 0);
    preview.drawShape(pkg.shape, 16, pkg.color);
    this.add.existing(preview);
    container.add(preview);

    const txt = this.add.text(-cw / 2 + 62, -10, pkg.name, { fontSize: '18px', color: '#fff' });
    const rtxt = this.add.text(-cw / 2 + 62, 12, `¥${pkg.baseReward}`, { fontSize: '16px', color: '#f0c040' });
    container.add([txt, rtxt]);

    const state: SideCard = { pkg, container, placed: false };

    bg.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      if (state.placed) return;
      this.startDrag(state, ptr);
    });

    return state;
  }

  private setupInput(): void {
    this.input.on('pointermove', (ptr: Phaser.Input.Pointer) => {
      if (!this.dragging || !this.dragProxy) return;
      this.dragProxy.x = ptr.x - this.dragOffX;
      this.dragProxy.y = ptr.y - this.dragOffY;
      this.updatePreview(ptr.x, ptr.y);
    });

    this.input.on('pointerup', (ptr: Phaser.Input.Pointer) => {
      if (!this.dragging) return;
      this.endDrag(ptr.x, ptr.y);
    });
  }

  private startDrag(state: SideCard, ptr: Phaser.Input.Pointer): void {
    this.dragging = state;
    this.dragRotation = 0;
    this.dragOffX = 0;
    this.dragOffY = 0;

    this.dragProxy = this.add.container(ptr.x, ptr.y).setDepth(200);
    this.rebuildProxy();
    state.container.setAlpha(0.3);
  }

  private rebuildProxy(): void {
    if (!this.dragProxy || !this.dragging) return;
    this.dragProxy.removeAll(true);
    const shape = RotationHandler.rotateShape(this.dragging.pkg.shape, this.dragRotation);
    const preview = new ShapePreview(this, 0, 0);
    preview.drawShape(shape, CELL_SIZE * 0.85, this.dragging.pkg.color, 0.8);
    this.add.existing(preview);
    this.dragProxy.add(preview);
  }

  private updatePreview(px: number, py: number): void {
    if (!this.dragging) return;
    const cell = this.gridDisplay.getCellAt(px, py);
    const shape = RotationHandler.rotateShape(this.dragging.pkg.shape, this.dragRotation);
    // Redraw grid with current inventory + preview
    this.gridDisplay.redraw(this.inventory, this.colorMap);
    if (cell) {
      const canPlace = this.inventory.canPlace(shape, cell.col, cell.row);
      this.gridDisplay.drawPreview(cell.col, cell.row, shape, canPlace);
    }
  }

  private endDrag(px: number, py: number): void {
    const state = this.dragging!;
    this.dragging = null;
    this.dragProxy?.destroy();
    this.dragProxy = null;

    const cell = this.gridDisplay.getCellAt(px, py);
    if (cell) {
      const shape = RotationHandler.rotateShape(state.pkg.shape, this.dragRotation);
      const placed = this.inventory.place(state.pkg, cell.col, cell.row, this.dragRotation);
      if (placed) {
        state.placed = true;
        state.container.setAlpha(0.3);
        (state.container.getAt(0) as Phaser.GameObjects.Rectangle).setStrokeStyle(2, 0x444444);
        this.updateConfirmButton();
      } else {
        state.container.setAlpha(1);
      }
    } else {
      state.container.setAlpha(1);
    }

    this.gridDisplay.redraw(this.inventory, this.colorMap);
  }

  private rotateDrag(): void {
    if (!this.dragging) return;
    this.dragRotation = (this.dragRotation + 1) % 4;
    this.rebuildProxy();
  }

  private updateConfirmButton(): void {
    const placed = this.inventory.getPlaced();
    const active = placed.length > 0;
    const btn = this.children.getByName('confirmBtn') as Phaser.GameObjects.Rectangle;
    const txt = this.children.getByName('confirmTxt') as Phaser.GameObjects.Text;
    if (btn) btn.setFillStyle(active ? COLORS.ACCENT2 : 0x224433).setStrokeStyle(2, active ? COLORS.ACCENT : 0x446655);
    if (txt) txt.setColor(active ? '#ffffff' : '#888888');
  }
}
