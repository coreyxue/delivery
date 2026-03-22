import Phaser from 'phaser';
import { GAME_W, GAME_H, COLORS } from '../config';
import { getVehicle } from '../data/VehicleRegistry';
import { generatePackages } from '../systems/PackageGenerator';
import { GridInventory } from '../systems/GridInventory';
import { MapGraph } from '../systems/MapGraph';
import { RotationHandler } from '../systems/RotationHandler';
import { PackageData } from '../types/PackageData';
import { PackageSelectData } from '../types/SceneData';
import { GridDisplay } from '../ui/GridDisplay';
import { ShapePreview } from '../ui/ShapePreview';
import { fadeIn } from '../utils/SceneTransition';

// Layout constants
const HEADER_H = 80;
const CARD_AREA_H = 420;
const DIVIDER_Y = HEADER_H + CARD_AREA_H;
const GRID_AREA_Y = DIVIDER_Y + 10;
const GRID_AREA_H = GAME_H - GRID_AREA_Y - 90;

const COLS = 2;
const CARD_W = (GAME_W - 30) / COLS;
const CARD_H = 100;
const CARD_GAP = 6;

interface CardState {
  pkg: PackageData;
  container: Phaser.GameObjects.Container;
  placed: boolean;
  presetRotation: number;
  rotBtn: Phaser.GameObjects.Text;
  preview: ShapePreview;
}

export class PackageSelectScene extends Phaser.Scene {
  private vehicleId = 'basic_bike';
  private packages: PackageData[] = [];
  private cards: CardState[] = [];
  private colorMap = new Map<string, number>();
  private graph!: MapGraph;

  private inventory!: GridInventory;
  private gridDisplay!: GridDisplay;

  // Drag state
  private dragging: CardState | null = null;
  private dragRotation = 0;
  private dragProxy: Phaser.GameObjects.Container | null = null;

  // UI refs
  private confirmBtn!: Phaser.GameObjects.Rectangle;
  private confirmTxt!: Phaser.GameObjects.Text;

  constructor() { super({ key: 'PackageSelect' }); }

  init(data: PackageSelectData): void {
    this.vehicleId = data?.vehicleId ?? 'basic_bike';
    this.cards = [];
    this.colorMap = new Map();
    this.dragging = null;
    this.dragProxy = null;
    this.dragRotation = 0;
  }

  create(): void {
    fadeIn(this);
    const activeMapKey: string = this.registry.get('activeMapKey') ?? 'mapGraph';
    this.graph = this.registry.get(activeMapKey) as MapGraph;
    const vehicle = getVehicle(this.vehicleId);
    this.packages = generatePackages(vehicle, this.graph);
    this.inventory = new GridInventory(vehicle.gridWidth, vehicle.gridHeight);

    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, COLORS.BG);

    // Header
    this.add.text(GAME_W / 2, 28, '选择并装载包裹', { fontSize: '30px', color: '#f0c040' }).setOrigin(0.5);
    this.add.text(GAME_W / 2, 60, `${vehicle.name}  ${vehicle.gridWidth}×${vehicle.gridHeight}`, {
      fontSize: '18px', color: '#666666',
    }).setOrigin(0.5);

    // Package cards (2 cols × 4 rows)
    this.packages.forEach((pkg, i) => {
      this.colorMap.set(pkg.id, pkg.color);
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const cx = 10 + col * (CARD_W + 10) + CARD_W / 2;
      const cy = HEADER_H + 6 + row * (CARD_H + CARD_GAP) + CARD_H / 2;
      const card = this.buildCard(pkg, cx, cy);
      this.cards.push(card);
    });

    // Divider
    this.add.line(GAME_W / 2, DIVIDER_Y + 4, 0, 0, GAME_W, 0, 0x334455).setLineWidth(1.5);

    // Grid area label
    this.add.text(16, GRID_AREA_Y + 2, '背包', { fontSize: '18px', color: '#556677' });

    // Cell size
    const maxCellW = Math.floor((GAME_W - 20) / vehicle.gridWidth);
    const maxCellH = Math.floor((GRID_AREA_H - 10) / vehicle.gridHeight);
    const cellSize = Math.min(maxCellW, maxCellH, 88);

    const gridW = vehicle.gridWidth * cellSize;
    const gridH = vehicle.gridHeight * cellSize;
    const gridX = (GAME_W - gridW) / 2;
    const gridY = GRID_AREA_Y + (GRID_AREA_H - gridH) / 2 + 10;

    this.gridDisplay = new GridDisplay(this, gridX, gridY, vehicle.gridWidth, vehicle.gridHeight, cellSize);
    this.add.existing(this.gridDisplay);

    // Confirm button
    const btnY = GAME_H - 44;
    this.confirmBtn = this.add.rectangle(GAME_W / 2, btnY, 300, 72, 0x1a2233)
      .setStrokeStyle(2, 0x334455)
      .setInteractive({ useHandCursor: true });
    this.confirmTxt = this.add.text(GAME_W / 2, btnY, '规划路线 →', { fontSize: '22px', color: '#445566' }).setOrigin(0.5);
    this.confirmBtn.on('pointerup', () => {
      const placed = this.inventory.getPlaced();
      if (placed.length === 0) return;
      this.scene.start('RoutePlan', { placedPackages: placed, vehicleId: this.vehicleId });
    });

    // Back button
    this.add.text(16, 16, '←', { fontSize: '28px', color: '#556677' })
      .setInteractive({ useHandCursor: true })
      .on('pointerup', () => this.scene.start('Start'));

    this.setupInput();
  }

  private buildCard(pkg: PackageData, x: number, y: number): CardState {
    const container = this.add.container(x, y);
    const alpha = pkg.selectable ? 1 : 0.3;
    const borderColor = pkg.selectable ? pkg.color : 0x2a2a2a;

    const bg = this.add.rectangle(0, 0, CARD_W, CARD_H, COLORS.PANEL)
      .setStrokeStyle(2, borderColor)
      .setAlpha(alpha);
    container.add(bg);

    // Shape preview
    const preview = new ShapePreview(this, -CARD_W / 2 + 30, 0);
    preview.drawShape(pkg.shape, 13, pkg.color, alpha);
    this.add.existing(preview);
    container.add(preview);
    // store reference for rotation update

    // Name + reward
    const textX = -CARD_W / 2 + 62;
    container.add(this.add.text(textX, -28, pkg.name, {
      fontSize: '19px', color: pkg.selectable ? '#dddddd' : '#444444',
    }));
    container.add(this.add.text(textX, -4, `¥${pkg.baseReward}`, {
      fontSize: '17px', color: pkg.selectable ? '#f0c040' : '#444444',
    }));

    // Destination label
    container.add(this.add.text(textX, 20, `→ ${pkg.destLabel}`, {
      fontSize: '15px', color: pkg.selectable ? '#88bbdd' : '#334455',
    }));

    // Tag badge — shift left to make room for rotate btn
    if (pkg.tags.length > 1) {
      const tagNames: Record<number, string> = { 1: '易碎', 2: '生鲜', 3: '宠物', 4: '危险' };
      const ts = pkg.tags.slice(1).map(t => tagNames[t] ?? '').join(' ');
      container.add(this.add.text(CARD_W / 2 - 46, -CARD_H / 2 + 6, ts, {
        fontSize: '13px', color: '#ffaa44',
      }).setOrigin(1, 0));
    }

    // Rotate button — top-right of card
    const rotBtn = this.add.text(CARD_W / 2 - 10, -CARD_H / 2 + 6, '↻', {
      fontSize: '22px',
      color: pkg.selectable ? '#557799' : '#2a3a4a',
      stroke: '#000000',
      strokeThickness: 2,
    }).setOrigin(1, 0);
    container.add(rotBtn);

    const state: CardState = { pkg, container, placed: false, presetRotation: 0, rotBtn, preview };

    if (pkg.selectable) {
      bg.setInteractive({ useHandCursor: true });
      bg.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
        if (!state.placed) this.startDrag(state, ptr);
      });

      rotBtn.setInteractive({ useHandCursor: true });
      rotBtn.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
        // Stop event bubbling to bg
        ptr.event.stopPropagation();
      });
      rotBtn.on('pointerup', (ptr: Phaser.Input.Pointer) => {
        ptr.event.stopPropagation();
        if (state.placed) return;
        if (this.dragging === state) {
          this.dragRotation = (this.dragRotation + 1) % 4;
          state.presetRotation = this.dragRotation;
          this.rebuildProxy();
        } else {
          state.presetRotation = (state.presetRotation + 1) % 4;
        }
        // Redraw card preview with new rotation
        const rotated = RotationHandler.rotateShape(pkg.shape, state.presetRotation);
        state.preview.drawShape(rotated, 13, pkg.color, alpha);
        rotBtn.setColor('#88ccff');
        this.time.delayedCall(200, () => rotBtn.setColor('#557799'));
      });
    }

    return state;
  }

  private pointerDownX = 0;
  private pointerDownY = 0;

  private setupInput(): void {
    this.input.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      this.pointerDownX = ptr.x;
      this.pointerDownY = ptr.y;
    });

    this.input.on('pointermove', (ptr: Phaser.Input.Pointer) => {
      if (!this.dragging || !this.dragProxy) return;
      this.dragProxy.x = ptr.x;
      this.dragProxy.y = ptr.y;
      this.updateGridPreview(ptr.x, ptr.y);
    });

    this.input.on('pointerup', (ptr: Phaser.Input.Pointer) => {
      if (this.dragging) {
        this.endDrag(ptr.x, ptr.y);
        return;
      }
      // Tap on grid cell = remove placed package
      const dx = Math.abs(ptr.x - this.pointerDownX);
      const dy = Math.abs(ptr.y - this.pointerDownY);
      if (dx < 10 && dy < 10) {
        this.tryRemoveAtCell(ptr.x, ptr.y);
      }
    });
  }

  private tryRemoveAtCell(px: number, py: number): void {
    const cell = this.gridDisplay.getCellAt(px, py);
    if (!cell) return;
    const cells = this.inventory.getCells();
    const pkgId = cells[cell.row][cell.col];
    if (!pkgId) return;

    this.inventory.remove(pkgId);
    this.gridDisplay.redraw(this.inventory, this.colorMap);

    // Restore the card for this package
    const card = this.cards.find(c => c.pkg.id === pkgId);
    if (card) {
      card.placed = false;
      card.container.setAlpha(1);
      (card.container.getAt(0) as Phaser.GameObjects.Rectangle)
        .setStrokeStyle(2, card.pkg.color);
    }

    this.updateConfirmButton();
  }

  private startDrag(state: CardState, ptr: Phaser.Input.Pointer): void {
    this.dragging = state;
    this.dragRotation = state.presetRotation;

    this.dragProxy = this.add.container(ptr.x, ptr.y).setDepth(200);
    this.rebuildProxy();
    state.container.setAlpha(0.25);
    state.rotBtn.setColor('#88ccff');
  }

  private rebuildProxy(): void {
    if (!this.dragProxy || !this.dragging) return;
    this.dragProxy.removeAll(true);
    const shape = RotationHandler.rotateShape(this.dragging.pkg.shape, this.dragRotation);
    const { h } = RotationHandler.getSize(shape);
    const cellSize = this.gridDisplay.cellSize;

    const preview = new ShapePreview(this, 0, 0);
    preview.drawShape(shape, cellSize * 0.9, this.dragging.pkg.color, 0.75);
    this.add.existing(preview);
    this.dragProxy.add(preview);

    // Label with destination
    const lbl = this.add.text(0, (h * cellSize) / 2 + 6, `${this.dragging.pkg.name}  → ${this.dragging.pkg.destLabel}`, {
      fontSize: '15px', color: '#ffffff', stroke: '#000000', strokeThickness: 3,
    }).setOrigin(0.5, 0);
    this.dragProxy.add(lbl);
  }

  private updateGridPreview(px: number, py: number): void {
    if (!this.dragging) return;
    const shape = RotationHandler.rotateShape(this.dragging.pkg.shape, this.dragRotation);
    this.gridDisplay.redraw(this.inventory, this.colorMap);
    const cell = this.gridDisplay.getCellAt(px, py);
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

    state.rotBtn.setColor('#557799');

    const cell = this.gridDisplay.getCellAt(px, py);
    if (cell) {
      const ok = this.inventory.place(state.pkg, cell.col, cell.row, this.dragRotation);
      if (ok) {
        state.placed = true;
        state.container.setAlpha(0.25);
        (state.container.getAt(0) as Phaser.GameObjects.Rectangle).setStrokeStyle(1, 0x333333);
        this.updateConfirmButton();
      } else {
        state.container.setAlpha(1);
      }
    } else {
      state.container.setAlpha(1);
    }

    this.gridDisplay.redraw(this.inventory, this.colorMap);
  }

  private updateConfirmButton(): void {
    const active = this.inventory.getPlaced().length > 0;
    this.confirmBtn.setFillStyle(active ? COLORS.ACCENT2 : 0x1a2233);
    this.confirmBtn.setStrokeStyle(2, active ? COLORS.ACCENT : 0x334455);
    this.confirmTxt.setColor(active ? '#ffffff' : '#445566');
  }
}
