import Phaser from 'phaser';
import { GAME_W, GAME_H, COLORS } from '../config';
import { getVehicle } from '../data/VehicleRegistry';
import { generatePackages } from '../systems/PackageGenerator';
import { GridInventory } from '../systems/GridInventory';
import { MapGraph } from '../systems/MapGraph';
import { RotationHandler } from '../systems/RotationHandler';
import { PackageData, PlacedPackage } from '../types/PackageData';
import { PackageSelectData } from '../types/SceneData';
import { GridDisplay } from '../ui/GridDisplay';
import { MapRenderer } from '../ui/MapRenderer';
import { ShapePreview } from '../ui/ShapePreview';
import { fadeIn } from '../utils/SceneTransition';

// ─── Layout ──────────────────────────────────────────────────
//  Header:      56px
//  Top panel:   440px  (left: card list 200px | right: grid 340px)
//  Bottom panel: remaining ~460px  (left: map | right: route list)
//  Depart btn:   64px
// ─────────────────────────────────────────────────────────────
const HEADER_H   = 56;
const TOP_H      = 440;
const BTN_H      = 64;
const BOTTOM_H   = GAME_H - HEADER_H - TOP_H - BTN_H; // ~400px

const TOP_Y      = HEADER_H;
const BOTTOM_Y   = HEADER_H + TOP_H;
const BTN_Y      = GAME_H - BTN_H / 2;

// Left column (card list)
const LIST_W     = 180;
const CARD_W     = LIST_W - 8;
const CARD_H     = 102;
const CARD_GAP   = 6;
const LIST_VISIBLE_H = TOP_H - 4;
const LIST_CARDS = 4;  // visible at once

// Right column (grid)
const GRID_COL_X = LIST_W;
const GRID_COL_W = GAME_W - LIST_W;

// Bottom split
const MAP_W      = 380;
const ROUTE_W    = GAME_W - MAP_W;

// ─── Types ───────────────────────────────────────────────────
interface CardState {
  pkg: PackageData;
  container: Phaser.GameObjects.Container;
  preview: ShapePreview;
  rotBtn: Phaser.GameObjects.Text;
  placed: boolean;
  presetRotation: number;
}

export class MainGameScene extends Phaser.Scene {
  private vehicleId = 'basic_bike';
  private packages: PackageData[] = [];
  private cards: CardState[] = [];
  private colorMap = new Map<string, number>();
  private graph!: MapGraph;
  private inventory!: GridInventory;
  private gridDisplay!: GridDisplay;

  // Drag
  private dragging: CardState | null = null;
  private dragRotation = 0;
  private dragProxy: Phaser.GameObjects.Container | null = null;

  // List scroll
  private listScrollY = 0;
  private listScrolling = false;
  private listScrollStartY = 0;
  private listScrollStartPtrY = 0;
  private listContainer!: Phaser.GameObjects.Container;
  // Scrollbar
  private scrollbarThumb!: Phaser.GameObjects.Rectangle;
  private thumbDragging = false;
  private thumbDragStartY = 0;
  private thumbDragStartScroll = 0;
  private thumbTrackH = 0;
  private thumbH = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;

  // Route
  private destIds: number[] = [];           // ordered destination node ids (derived from orderedPkgs)
  private orderedPkgs: PlacedPackage[] = []; // user-ordered package list
  private destPkgMap = new Map<number, PlacedPackage[]>();
  private mapRenderer!: MapRenderer;
  private routeRowsContainer!: Phaser.GameObjects.Container;
  private timeTxt!: Phaser.GameObjects.Text;
  private departBtn!: Phaser.GameObjects.Rectangle;
  private departTxt!: Phaser.GameObjects.Text;
  // Route row drag-sort
  private routeDraggingIdx = -1;
  private routeDragProxy: Phaser.GameObjects.Container | null = null;
  private routeDragStartY = 0;
  private routeRowH = 36;

  constructor() { super({ key: 'MainGame' }); }

  init(data: PackageSelectData): void {
    this.vehicleId = data?.vehicleId ?? 'basic_bike';
    this.cards = [];
    this.colorMap = new Map();
    this.dragging = null;
    this.dragProxy = null;
    this.listScrollY = 0;
    this.thumbDragging = false;
    this.destIds = [];
    this.orderedPkgs = [];
    this.destPkgMap = new Map();
    this.routeDraggingIdx = -1;
    this.routeDragProxy = null;
  }

  create(): void {
    fadeIn(this);
    this.graph = this.registry.get('mapGraph') as MapGraph;
    const vehicle = getVehicle(this.vehicleId);
    this.packages = generatePackages(vehicle, this.graph);
    this.inventory = new GridInventory(vehicle.gridWidth, vehicle.gridHeight);

    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, COLORS.BG);

    this.buildHeader(vehicle.name);
    this.buildTopPanel(vehicle);
    this.buildBottomPanel();
    this.buildDepartButton();
    this.setupInput();
    this.refreshRoute();
  }

  // ─── Header ──────────────────────────────────────────────
  private buildHeader(vehicleName: string): void {
    this.add.text(14, 14, '←', { fontSize: '26px', color: '#556677' })
      .setInteractive({ useHandCursor: true })
      .on('pointerup', () => this.scene.start('Start'));

    this.add.text(GAME_W / 2, 12, '装载包裹', { fontSize: '24px', color: '#f0c040' }).setOrigin(0.5, 0);
    this.add.text(GAME_W / 2, 36, vehicleName, { fontSize: '14px', color: '#556677' }).setOrigin(0.5, 0);
    this.add.line(GAME_W / 2, HEADER_H, 0, 0, GAME_W, 0, 0x223344).setLineWidth(1);
  }

  // ─── Top Panel: left=card list, right=grid ────────────────
  private buildTopPanel(vehicle: ReturnType<typeof getVehicle>): void {
    // Vertical divider
    this.add.line(LIST_W, TOP_Y + TOP_H / 2, 0, 0, 0, TOP_H, 0x223344).setLineWidth(1);

    // --- LEFT: scrollable card list ---
    this.add.rectangle(LIST_W / 2, TOP_Y + TOP_H / 2, LIST_W, TOP_H, 0x0d1520);

    const maskGfx = this.make.graphics();
    maskGfx.fillRect(0, TOP_Y, LIST_W, LIST_VISIBLE_H);
    const mask = new Phaser.Display.Masks.GeometryMask(this, maskGfx);

    this.listContainer = this.add.container(0, 0);
    this.listContainer.setMask(mask);

    this.packages.forEach((pkg, i) => {
      this.colorMap.set(pkg.id, pkg.color);
      const cx = LIST_W / 2;
      const cy = TOP_Y + 6 + i * (CARD_H + CARD_GAP) + CARD_H / 2;
      const card = this.buildCard(pkg, cx, cy);
      this.cards.push(card);
      this.listContainer.add(card.container);
    });

    // Scrollbar track + thumb
    const SB_W = 14;
    const SB_X = LIST_W - SB_W / 2 - 1;
    const trackH = LIST_VISIBLE_H - 8;
    this.add.rectangle(SB_X, TOP_Y + LIST_VISIBLE_H / 2, SB_W, trackH, 0x0a1018).setOrigin(0.5);
    const totalContentH = this.packages.length * (CARD_H + CARD_GAP);
    const thumbH = Math.max(40, Math.round(trackH * Math.min(1, LIST_VISIBLE_H / totalContentH)));
    this.thumbTrackH = trackH;
    this.thumbH = thumbH;
    this.scrollbarThumb = this.add.rectangle(SB_X, TOP_Y + 4 + thumbH / 2, SB_W - 2, thumbH, 0x2a4a66)
      .setOrigin(0.5);

    // Drag scrollbar thumb
    this.scrollbarThumb.setInteractive({ useHandCursor: true });
    this.scrollbarThumb.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      ptr.event.stopPropagation();
      this.thumbDragging = true;
      this.thumbDragStartY = ptr.y;
      this.thumbDragStartScroll = this.listScrollY;
    });

    // --- RIGHT: grid ---
    const maxCellW = Math.floor((GRID_COL_W - 16) / vehicle.gridWidth);
    const maxCellH = Math.floor((TOP_H - 28) / vehicle.gridHeight);
    const cellSize = Math.min(maxCellW, maxCellH, 82);

    const gridW = vehicle.gridWidth * cellSize;
    const gridH = vehicle.gridHeight * cellSize;
    const gridX = GRID_COL_X + (GRID_COL_W - gridW) / 2;
    const gridY = TOP_Y + (TOP_H - gridH) / 2;

    this.add.text(GRID_COL_X + 8, TOP_Y + 4, '背包', { fontSize: '13px', color: '#446677' });

    this.gridDisplay = new GridDisplay(this, gridX, gridY, vehicle.gridWidth, vehicle.gridHeight, cellSize);
    this.add.existing(this.gridDisplay);
  }

  private buildCard(pkg: PackageData, x: number, y: number): CardState {
    const container = this.add.container(x, y);
    const alpha = pkg.selectable ? 1 : 0.3;

    const bg = this.add.rectangle(0, 0, CARD_W, CARD_H, COLORS.PANEL)
      .setStrokeStyle(2, pkg.selectable ? pkg.color : 0x2a2a2a)
      .setAlpha(alpha);
    container.add(bg);

    // Shape preview — left side of card
    const preview = new ShapePreview(this, -CARD_W / 2 + 28, 0);
    preview.drawShape(pkg.shape, 12, pkg.color, alpha);
    this.add.existing(preview);
    container.add(preview);

    const tx = -CARD_W / 2 + 58;
    container.add(this.add.text(tx, -32, pkg.name, {
      fontSize: '15px', color: pkg.selectable ? '#cccccc' : '#444444',
    }).setOrigin(0, 0));
    container.add(this.add.text(tx, -10, `¥${pkg.baseReward}`, {
      fontSize: '14px', color: pkg.selectable ? '#f0c040' : '#444444',
    }).setOrigin(0, 0));
    container.add(this.add.text(tx, 10, pkg.destLabel, {
      fontSize: '13px', color: pkg.selectable ? '#6699aa' : '#334455',
    }).setOrigin(0, 0));

    // Rotate btn — top right
    const rotBtn = this.add.text(CARD_W / 2 - 4, -CARD_H / 2 + 4, '↻', {
      fontSize: '20px', color: pkg.selectable ? '#446688' : '#222222',
      stroke: '#000000', strokeThickness: 2,
    }).setOrigin(1, 0);
    container.add(rotBtn);

    const state: CardState = { pkg, container, preview, rotBtn, placed: false, presetRotation: 0 };

    if (pkg.selectable) {
      bg.setInteractive({ useHandCursor: true });
      bg.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
        if (!state.placed) this.startDrag(state, ptr);
      });

      rotBtn.setInteractive({ useHandCursor: true });
      rotBtn.on('pointerdown', (ptr: Phaser.Input.Pointer) => ptr.event.stopPropagation());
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
        const rotated = RotationHandler.rotateShape(pkg.shape, state.presetRotation);
        state.preview.drawShape(rotated, 12, pkg.color, alpha);
        rotBtn.setColor('#88ccff');
        this.time.delayedCall(180, () => rotBtn.setColor('#446688'));
      });
    }

    return state;
  }

  // ─── Bottom Panel: left=map, right=route ──────────────────
  private buildBottomPanel(): void {
    this.add.line(GAME_W / 2, BOTTOM_Y, 0, 0, GAME_W, 0, 0x223344).setLineWidth(1);

    const panelH = BOTTOM_H - 2;

    // Map background
    this.add.rectangle(MAP_W / 2, BOTTOM_Y + panelH / 2, MAP_W, panelH, 0x090f18);

    // Vertical divider
    this.add.line(MAP_W, BOTTOM_Y + panelH / 2, 0, 0, 0, panelH, 0x223344).setLineWidth(1);

    // Map scale
    const scaleX = (MAP_W - 8) / 430;
    const scaleY = (panelH - 8) / 650;
    const s = Math.min(scaleX, scaleY) * 0.95;
    const mapX = (MAP_W - 430 * s) / 2;
    const mapY = BOTTOM_Y + (panelH - 650 * s) / 2;

    this.mapRenderer = new MapRenderer(this, mapX, mapY, this.graph, s);
    this.add.existing(this.mapRenderer);

    // Route list area
    this.add.text(MAP_W + 8, BOTTOM_Y + 4, '路线', { fontSize: '13px', color: '#446677' });
    this.routeRowsContainer = this.add.container(0, 0);

    // Time estimate
    this.timeTxt = this.add.text(MAP_W + 8, BOTTOM_Y + panelH - 44, '', {
      fontSize: '12px', color: '#445566',
    });

    // Optimize button
    const optBtnY = BOTTOM_Y + panelH - 20;
    const optBtn = this.add.rectangle(MAP_W + ROUTE_W / 2, optBtnY, ROUTE_W - 12, 32, 0x0d1e2e)
      .setStrokeStyle(1, 0x1e4060)
      .setInteractive({ useHandCursor: true });
    this.add.text(MAP_W + ROUTE_W / 2, optBtnY, '最优路线', {
      fontSize: '15px', color: '#2a5577',
    }).setOrigin(0.5);
    optBtn.on('pointerup', () => {
      const optimized = this.graph.optimizeRoute(this.graph.getDepotId(), [...this.destIds]);
      this.destIds = optimized;
      // Re-sort orderedPkgs to match optimized dest order
      this.orderedPkgs.sort((a, b) => optimized.indexOf(a.pkg.destNodeId) - optimized.indexOf(b.pkg.destNodeId));
      this.buildRouteRows();
      this.updateMap();
      this.updateTimeEstimate();
    });
  }

  private buildDepartButton(): void {
    this.add.rectangle(GAME_W / 2, BTN_Y, GAME_W, BTN_H, 0x0d1520);
    this.add.line(GAME_W / 2, GAME_H - BTN_H, 0, 0, GAME_W, 0, 0x223344).setLineWidth(1);

    this.departBtn = this.add.rectangle(GAME_W / 2, BTN_Y, 280, BTN_H - 14, 0x1a2233)
      .setStrokeStyle(2, 0x334455)
      .setInteractive({ useHandCursor: true });
    this.departTxt = this.add.text(GAME_W / 2, BTN_Y, '出发！', {
      fontSize: '24px', color: '#445566',
    }).setOrigin(0.5);

    this.departBtn.on('pointerup', () => {
      if (this.orderedPkgs.length === 0 || this.destIds.length === 0) return;
      const expanded = this.graph.expandRoute([this.graph.getDepotId(), ...this.destIds]);
      const cost = this.graph.pathCost(expanded);
      this.scene.start('Delivery', {
        orderedDestIds: this.destIds,
        placedPackages: this.orderedPkgs,
        vehicleId: this.vehicleId,
        totalPathCost: cost,
      });
    });
  }

  // ─── Route ────────────────────────────────────────────────
  private refreshRoute(): void {
    const placed = this.inventory.getPlaced();

    // Sync orderedPkgs: remove gone, append new ones at end
    this.orderedPkgs = this.orderedPkgs.filter(op => placed.some(p => p.pkg.id === op.pkg.id));
    for (const pp of placed) {
      if (!this.orderedPkgs.some(op => op.pkg.id === pp.pkg.id)) {
        this.orderedPkgs.push(pp);
      }
    }

    // Derive destIds preserving user order (unique, ordered by first occurrence)
    const seen = new Set<number>();
    const newDestIds: number[] = [];
    for (const pp of this.orderedPkgs) {
      if (!seen.has(pp.pkg.destNodeId)) {
        seen.add(pp.pkg.destNodeId);
        newDestIds.push(pp.pkg.destNodeId);
      }
    }
    // If dest set changed vs previous, re-optimize; else keep user order
    const prevSet = new Set(this.destIds);
    const newSet = new Set(newDestIds);
    const changed = newDestIds.some(d => !prevSet.has(d)) || this.destIds.some(d => !newSet.has(d));
    if (changed) {
      this.destIds = newDestIds.length > 0
        ? this.graph.optimizeRoute(this.graph.getDepotId(), newDestIds)
        : [];
      // Re-sort orderedPkgs to match optimized dest order
      this.orderedPkgs.sort((a, b) => this.destIds.indexOf(a.pkg.destNodeId) - this.destIds.indexOf(b.pkg.destNodeId));
    } else {
      this.destIds = newDestIds;
    }

    // Rebuild destPkgMap for map rendering
    this.destPkgMap = new Map();
    for (const pp of this.orderedPkgs) {
      if (!this.destPkgMap.has(pp.pkg.destNodeId)) this.destPkgMap.set(pp.pkg.destNodeId, []);
      this.destPkgMap.get(pp.pkg.destNodeId)!.push(pp);
    }

    this.buildRouteRows();
    this.updateMap();
    this.updateTimeEstimate();
    this.updateDepartButton();
  }

  private buildRouteRows(): void {
    this.routeRowsContainer.removeAll(true);
    const rowH = this.routeRowH;
    const listX = MAP_W + 2;
    const listW = ROUTE_W - 4;
    const startY = BOTTOM_Y + 20;

    this.orderedPkgs.forEach((pp, i) => {
      const y = startY + i * rowH;
      const row = this.add.container(listX, y);

      const bg = this.add.rectangle(listW / 2, 0, listW, rowH - 2, COLORS.PANEL)
        .setStrokeStyle(1, 0x1e3048)
        .setOrigin(0.5);
      row.add(bg);

      // Index badge
      row.add(this.add.text(8, 0, `${i + 1}`, { fontSize: '12px', color: '#446677' }).setOrigin(0, 0.5));
      // Package name
      row.add(this.add.text(22, -6, pp.pkg.name, { fontSize: '13px', color: '#ccddee' }).setOrigin(0, 0.5));
      // Destination
      row.add(this.add.text(22, 7, pp.pkg.destLabel, { fontSize: '11px', color: '#4a7a99' }).setOrigin(0, 0.5));
      // Drag handle
      row.add(this.add.text(listW - 8, 0, '⠿', { fontSize: '16px', color: '#2a4a66' }).setOrigin(1, 0.5));

      // Make row draggable for reorder
      bg.setInteractive({ useHandCursor: true });
      bg.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
        ptr.event.stopPropagation();
        this.startRouteRowDrag(i, ptr, pp);
      });

      this.routeRowsContainer.add(row);
    });
    this.add.existing(this.routeRowsContainer);
  }

  private startRouteRowDrag(idx: number, ptr: Phaser.Input.Pointer, pp: PlacedPackage): void {
    this.routeDraggingIdx = idx;
    this.routeDragStartY = ptr.y;

    // Build proxy
    const listW = ROUTE_W - 4;
    const rowH = this.routeRowH;
    this.routeDragProxy?.destroy();
    this.routeDragProxy = this.add.container(MAP_W + 2 + listW / 2, ptr.y).setDepth(300);
    const bg = this.add.rectangle(0, 0, listW, rowH - 2, 0x1e3a58).setStrokeStyle(1, 0x4488bb);
    this.routeDragProxy.add(bg);
    this.routeDragProxy.add(this.add.text(-listW / 2 + 22, -6, pp.pkg.name, { fontSize: '13px', color: '#ffffff' }).setOrigin(0, 0.5));
    this.routeDragProxy.add(this.add.text(-listW / 2 + 22, 7, pp.pkg.destLabel, { fontSize: '11px', color: '#88ccff' }).setOrigin(0, 0.5));
  }

  private endRouteRowDrag(ptr: Phaser.Input.Pointer): void {
    if (this.routeDraggingIdx < 0) return;
    const fromIdx = this.routeDraggingIdx;
    this.routeDraggingIdx = -1;
    this.routeDragProxy?.destroy();
    this.routeDragProxy = null;

    const startY = BOTTOM_Y + 20;
    const toIdx = Phaser.Math.Clamp(
      Math.round((ptr.y - startY) / this.routeRowH),
      0, this.orderedPkgs.length - 1,
    );
    if (toIdx !== fromIdx) {
      const [moved] = this.orderedPkgs.splice(fromIdx, 1);
      this.orderedPkgs.splice(toIdx, 0, moved);
      // Re-derive destIds from new pkg order
      const seen = new Set<number>();
      this.destIds = [];
      for (const op of this.orderedPkgs) {
        if (!seen.has(op.pkg.destNodeId)) { seen.add(op.pkg.destNodeId); this.destIds.push(op.pkg.destNodeId); }
      }
    }
    this.buildRouteRows();
    this.updateMap();
    this.updateTimeEstimate();
    this.updateDepartButton();
  }

  private updateMap(): void {
    if (this.destIds.length === 0) { this.mapRenderer.updateRoute([]); return; }
    this.mapRenderer.updateRoute(this.graph.expandRoute([this.graph.getDepotId(), ...this.destIds]));
  }

  private updateTimeEstimate(): void {
    if (this.destIds.length === 0) { this.timeTxt.setText(''); return; }
    const vehicle = getVehicle(this.vehicleId);
    const t = this.graph.totalTime(
      this.graph.expandRoute([this.graph.getDepotId(), ...this.destIds]),
      vehicle.speedMultiplier,
    );
    this.timeTxt.setText(`约 ${t.toFixed(0)} 分`);
  }

  private updateDepartButton(): void {
    const active = this.inventory.getPlaced().length > 0 && this.destIds.length > 0;
    this.departBtn.setFillStyle(active ? COLORS.ACCENT2 : 0x1a2233);
    this.departBtn.setStrokeStyle(2, active ? COLORS.ACCENT : 0x334455);
    this.departTxt.setColor(active ? '#ffffff' : '#445566');
  }

  // ─── Input ────────────────────────────────────────────────
  private setupInput(): void {
    this.input.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      this.pointerDownX = ptr.x;
      this.pointerDownY = ptr.y;
    });

    this.input.on('pointermove', (ptr: Phaser.Input.Pointer) => {
      if (this.thumbDragging) {
        const totalH = this.packages.length * (CARD_H + CARD_GAP);
        const minY = Math.min(0, LIST_VISIBLE_H - totalH - 6);
        const scrollRange = -minY;
        const thumbRange = this.thumbTrackH - this.thumbH;
        if (thumbRange > 0) {
          const delta = ptr.y - this.thumbDragStartY;
          const scrollDelta = (delta / thumbRange) * scrollRange;
          this.applyListScroll(this.thumbDragStartScroll - scrollDelta);
        }
        return;
      }

      if (this.routeDraggingIdx >= 0 && this.routeDragProxy) {
        this.routeDragProxy.y = ptr.y;
        return;
      }

      if (this.dragging && this.dragProxy) {
        this.dragProxy.x = ptr.x;
        this.dragProxy.y = ptr.y;
        this.updateGridPreview(ptr.x, ptr.y);
      } else if (this.listScrolling) {
        const delta = ptr.y - this.listScrollStartPtrY;
        this.applyListScroll(this.listScrollStartY + delta);
      }
    });

    this.input.on('pointerup', (ptr: Phaser.Input.Pointer) => {
      this.thumbDragging = false;
      this.listScrolling = false;
      if (this.routeDraggingIdx >= 0) { this.endRouteRowDrag(ptr); return; }
      if (this.dragging) { this.endDrag(ptr.x, ptr.y); return; }
      const dx = Math.abs(ptr.x - this.pointerDownX);
      const dy = Math.abs(ptr.y - this.pointerDownY);
      if (dx < 10 && dy < 10) this.tryRemoveAtCell(ptr.x, ptr.y);
    });
  }

  private applyListScroll(newY: number): void {
    const totalH = this.packages.length * (CARD_H + CARD_GAP);
    const minY = Math.min(0, LIST_VISIBLE_H - totalH - 6);
    this.listScrollY = Phaser.Math.Clamp(newY, minY, 0);
    this.listContainer.y = this.listScrollY;
    this.updateScrollbarThumb();
  }

  private updateScrollbarThumb(): void {
    if (!this.scrollbarThumb) return;
    const totalH = this.packages.length * (CARD_H + CARD_GAP);
    const minY = Math.min(0, LIST_VISIBLE_H - totalH - 6);
    const scrollRange = -minY;
    if (scrollRange <= 0) return;
    const trackH = this.thumbTrackH;
    const thumbH = this.thumbH;
    const thumbRange = trackH - thumbH;
    const fraction = -this.listScrollY / scrollRange;
    const thumbY = TOP_Y + 4 + thumbH / 2 + fraction * thumbRange;
    this.scrollbarThumb.y = thumbY;
  }

  private startDrag(state: CardState, ptr: Phaser.Input.Pointer): void {
    this.dragging = state;
    this.dragRotation = state.presetRotation;
    this.listScrolling = false;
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
    const cs = this.gridDisplay.cellSize;
    const preview = new ShapePreview(this, 0, 0);
    preview.drawShape(shape, cs * 0.85, this.dragging.pkg.color, 0.75);
    this.add.existing(preview);
    this.dragProxy.add(preview);
    this.dragProxy.add(this.add.text(0, (h * cs) / 2 + 4,
      `${this.dragging.pkg.name} → ${this.dragging.pkg.destLabel}`, {
        fontSize: '13px', color: '#ffffff', stroke: '#000000', strokeThickness: 3,
      }).setOrigin(0.5, 0));
  }

  private updateGridPreview(px: number, py: number): void {
    if (!this.dragging) return;
    const shape = RotationHandler.rotateShape(this.dragging.pkg.shape, this.dragRotation);
    this.gridDisplay.redraw(this.inventory, this.colorMap);
    const cell = this.gridDisplay.getCellAt(px, py);
    if (cell) this.gridDisplay.drawPreview(cell.col, cell.row, shape, this.inventory.canPlace(shape, cell.col, cell.row));
  }

  private endDrag(px: number, py: number): void {
    const state = this.dragging!;
    this.dragging = null;
    this.dragProxy?.destroy();
    this.dragProxy = null;
    state.rotBtn.setColor('#446688');

    const cell = this.gridDisplay.getCellAt(px, py);
    if (cell && this.inventory.place(state.pkg, cell.col, cell.row, this.dragRotation)) {
      state.placed = true;
      state.container.setAlpha(0.25);
      (state.container.getAt(0) as Phaser.GameObjects.Rectangle).setStrokeStyle(1, 0x333333);
      this.refreshRoute();
    } else {
      state.container.setAlpha(1);
    }
    this.gridDisplay.redraw(this.inventory, this.colorMap);
  }

  private tryRemoveAtCell(px: number, py: number): void {
    const cell = this.gridDisplay.getCellAt(px, py);
    if (!cell) return;
    const pkgId = this.inventory.getCells()[cell.row][cell.col];
    if (!pkgId) return;
    this.inventory.remove(pkgId);
    this.gridDisplay.redraw(this.inventory, this.colorMap);
    const card = this.cards.find(c => c.pkg.id === pkgId);
    if (card) {
      card.placed = false;
      card.container.setAlpha(1);
      (card.container.getAt(0) as Phaser.GameObjects.Rectangle).setStrokeStyle(2, card.pkg.color);
    }
    this.refreshRoute();
  }
}
