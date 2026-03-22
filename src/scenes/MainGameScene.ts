import Phaser from 'phaser';
import { GAME_W, GAME_H, COLORS } from '../config';
import { getVehicle, VEHICLES } from '../data/VehicleRegistry';
import { PlayerProgress } from '../systems/PlayerProgress';
import { generatePackages } from '../systems/PackageGenerator';
import { VehiclePreview3D } from '../ui/VehiclePreview3D';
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
  private rewardTxt!: Phaser.GameObjects.Text;
  // Route row drag-sort
  private routeDraggingIdx = -1;
  private routeDragProxy: Phaser.GameObjects.Container | null = null;
  private routeDragStartY = 0;
  private routeRowH = 36;

  // Map pan/zoom
  private mapBaseX = 0;
  private mapBaseY = 0;
  private mapBaseScale = 1;
  private mapPanOffsetX = 0;
  private mapPanOffsetY = 0;
  private mapZoom = 1;
  private mapPanning = false;
  private mapPanStartX = 0;
  private mapPanStartY = 0;
  private mapPanOriginOffsetX = 0;
  private mapPanOriginOffsetY = 0;
  // Pinch zoom
  private pinchActive = false;
  private pinchStartDist = 0;
  private pinchStartZoom = 1;
  private pinchMidX = 0;
  private pinchMidY = 0;
  private pinchStartOffsetX = 0;
  private pinchStartOffsetY = 0;
  private mapAreaX = 0;
  private mapAreaY = 0;
  private mapAreaW = 0;
  private mapAreaH = 0;

  private vehiclePreview: VehiclePreview3D | null = null;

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
    this.mapPanOffsetX = 0;
    this.mapPanOffsetY = 0;
    this.mapZoom = 1;
    this.mapPanning = false;
    this.pinchActive = false;
  }

  create(): void {
    fadeIn(this);
    const activeMapKey: string = this.registry.get('activeMapKey') ?? 'mapGraph';
    this.graph = this.registry.get(activeMapKey) as MapGraph;
    const vehicle = getVehicle(this.vehicleId);
    this.packages = generatePackages(vehicle, this.graph);
    this.inventory = new GridInventory(vehicle.gridWidth, vehicle.gridHeight);

    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, COLORS.BG);

    this.buildHeader(vehicle.name);
    this.buildVehicleSelector();
    this.buildTopPanel(vehicle);
    this.buildBottomPanel();
    this.buildDepartButton();
    this.setupInput();
    this.refreshRoute();

    // Destroy 3D preview when this scene is stopped for any reason
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.vehiclePreview?.destroy();
      this.vehiclePreview = null;
    });
  }

  update(): void {
    const p1 = this.input.pointer1;
    const p2 = this.input.pointer2;
    const bothDown = p1.isDown && p2.isDown;

    if (bothDown) {
      // Both pointers must be in the map area
      const inMap = (p: Phaser.Input.Pointer) =>
        p.x >= this.mapAreaX && p.x <= this.mapAreaX + this.mapAreaW &&
        p.y >= this.mapAreaY && p.y <= this.mapAreaY + this.mapAreaH;
      if (!inMap(p1) && !inMap(p2)) return;

      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (!this.pinchActive) {
        this.pinchActive = true;
        this.mapPanning = false;
        this.pinchStartDist = dist || 1;
        this.pinchStartZoom = this.mapZoom;
        this.pinchMidX = (p1.x + p2.x) / 2;
        this.pinchMidY = (p1.y + p2.y) / 2;
        this.pinchStartOffsetX = this.mapPanOffsetX;
        this.pinchStartOffsetY = this.mapPanOffsetY;
      } else {
        const newZoom = Phaser.Math.Clamp(this.pinchStartZoom * (dist / this.pinchStartDist), 0.5, 4);
        const contentPtX = (this.pinchMidX - this.mapBaseX - this.pinchStartOffsetX) / this.pinchStartZoom;
        const contentPtY = (this.pinchMidY - this.mapBaseY - this.pinchStartOffsetY) / this.pinchStartZoom;
        this.mapZoom = newZoom;
        this.mapPanOffsetX = this.pinchMidX - this.mapBaseX - contentPtX * newZoom;
        this.mapPanOffsetY = this.pinchMidY - this.mapBaseY - contentPtY * newZoom;
        this.applyMapTransform();
      }
    } else {
      this.pinchActive = false;
    }
  }

  // ─── Header ──────────────────────────────────────────────
  private buildHeader(vehicleName: string): void {
    // Header background
    this.add.rectangle(GAME_W / 2, HEADER_H / 2, GAME_W, HEADER_H, 0x0d1520);

    // Back button
    const backBg = this.add.rectangle(28, HEADER_H / 2, 44, 36, 0x1a2a3a)
      .setStrokeStyle(1, 0x2a4a6a)
      .setInteractive({ useHandCursor: true });
    this.add.text(28, HEADER_H / 2, '←', { fontSize: '22px', color: '#7799bb' }).setOrigin(0.5);
    backBg.on('pointerup', () => this.scene.start('Start'));
    backBg.on('pointerover', () => backBg.setFillStyle(0x243444));
    backBg.on('pointerout', () => backBg.setFillStyle(0x1a2a3a));

    this.add.text(GAME_W / 2, 10, '装载包裹', { fontSize: '22px', color: '#f0c040', stroke: '#000000', strokeThickness: 2 }).setOrigin(0.5, 0);
    this.add.text(GAME_W / 2, 33, vehicleName, { fontSize: '13px', color: '#4a6a88' }).setOrigin(0.5, 0);

    // Bottom border gradient line
    const gfx = this.add.graphics();
    gfx.lineStyle(1, 0x2a4a6a, 1);
    gfx.lineBetween(0, HEADER_H, GAME_W, HEADER_H);
  }

  // ─── Vehicle Selector knob + 3D preview ──────────────────
  private buildVehicleSelector(): void {
    // All vehicles ordered; filter to those that exist
    const allIdx   = VEHICLES.findIndex(v => v.id === this.vehicleId);
    const curIdx   = allIdx >= 0 ? allIdx : 0;

    // ── Knob strip (left part of right column, above grid) ──
    // x: GRID_COL_X+6 … GAME_W-146  |  y: TOP_Y+6 … TOP_Y+54
    const kX = GRID_COL_X + 6;
    const kY = TOP_Y + 6;
    const kW = GAME_W - 146 - GRID_COL_X;
    const kH = 48;
    const kCX = kX + kW / 2;
    const kCY = kY + kH / 2;

    const bg = this.add.rectangle(kCX, kCY, kW, kH, 0x0d1e30)
      .setStrokeStyle(1, 0x2a5577);

    // Left arrow
    const lBtn = this.add.text(kX + 18, kCY, '◄', { fontSize: '18px', color: '#4a8aaa' })
      .setOrigin(0.5).setInteractive({ useHandCursor: true });

    // Right arrow
    const rBtn = this.add.text(kX + kW - 18, kCY, '►', { fontSize: '18px', color: '#4a8aaa' })
      .setOrigin(0.5).setInteractive({ useHandCursor: true });

    // Vehicle name
    const cur  = VEHICLES[curIdx];
    const unlocked = PlayerProgress.isUnlocked(cur.id);
    const nameColor = unlocked ? '#e0e8f0' : '#555566';
    const nameTxt = this.add.text(kCX, kCY - 8, cur.name, {
      fontSize: '14px', color: nameColor, fontStyle: 'bold',
    }).setOrigin(0.5);
    const infoTxt = this.add.text(kCX, kCY + 8,
      unlocked ? `${cur.gridWidth}×${cur.gridHeight}  速度×${cur.speedMultiplier}` : '🔒 未解锁',
      { fontSize: '11px', color: '#4a6a88' }
    ).setOrigin(0.5);

    // Color bar at bottom of knob
    const barCol = cur.color ?? 0x336688;
    this.add.rectangle(kCX, kY + kH - 2, kW - 4, 3, barCol).setOrigin(0.5, 1);

    // Position dots
    VEHICLES.forEach((_, i) => {
      const dotX = kCX - (VEHICLES.length - 1) * 5 + i * 10;
      this.add.circle(dotX, kY + kH + 7, i === curIdx ? 4 : 2.5,
        i === curIdx ? 0x88ccff : 0x334455);
    });

    // Navigation handlers
    const go = (delta: number) => {
      let next = (curIdx + delta + VEHICLES.length) % VEHICLES.length;
      // wrap until we find one (all exist, just pick next)
      this.vehicleId = VEHICLES[next].id;
      this.vehiclePreview?.destroy();
      this.vehiclePreview = null;
      this.scene.restart({ vehicleId: this.vehicleId });
    };
    lBtn.on('pointerup', () => go(-1));
    rBtn.on('pointerup', () => go(+1));
    lBtn.on('pointerover', () => lBtn.setColor('#88ccff'));
    lBtn.on('pointerout',  () => lBtn.setColor('#4a8aaa'));
    rBtn.on('pointerover', () => rBtn.setColor('#88ccff'));
    rBtn.on('pointerout',  () => rBtn.setColor('#4a8aaa'));

    void bg; void nameTxt; void infoTxt; // used for layout reference

    // ── 3D Preview (Three.js overlay) ────────────────────────
    // Convert game coords (GAME_W-140, TOP_Y+4) to CSS pixels
    const phaserCanvas = this.sys.game.canvas;
    const rect  = phaserCanvas.getBoundingClientRect();
    const scaleX = rect.width  / GAME_W;
    const scaleY = rect.height / GAME_H;
    const previewGameX = GAME_W - 138;
    const previewGameY = TOP_Y + 4;
    const previewSize  = Math.round(130 * Math.min(scaleX, scaleY));

    this.vehiclePreview = new VehiclePreview3D(
      rect.left + previewGameX * scaleX,
      rect.top  + previewGameY * scaleY,
      previewSize,
    );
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
    // Reserve top space for vehicle selector knob + 3D preview (142px from TOP_Y)
    const GRID_TOP_RESERVE = 142;
    // Fixed grid display area — same size regardless of vehicle capacity
    const FIXED_GRID_W = GRID_COL_W - 20;          // ~320 px
    const FIXED_GRID_H = TOP_H - GRID_TOP_RESERVE - 48; // ~250 px
    const cellSize = Math.floor(
      Math.min(FIXED_GRID_W / vehicle.gridWidth, FIXED_GRID_H / vehicle.gridHeight)
    );

    const gridW = vehicle.gridWidth * cellSize;
    const gridH = vehicle.gridHeight * cellSize;
    const gridX = GRID_COL_X + (GRID_COL_W - gridW) / 2;
    const gridY = TOP_Y + GRID_TOP_RESERVE + (FIXED_GRID_H - gridH) / 2;

    // Total reward display (just above the grid)
    this.rewardTxt = this.add.text(GAME_W - 8, gridY - 12, '¥0', {
      fontSize: '14px', color: '#f0c040', stroke: '#000000', strokeThickness: 2,
    }).setOrigin(1, 0.5);

    this.gridDisplay = new GridDisplay(this, gridX, gridY, vehicle.gridWidth, vehicle.gridHeight, cellSize);
    this.add.existing(this.gridDisplay);

    // Auto-fill button below grid
    const autoBtnY = gridY + gridH + 18;
    const autoBtnW = Math.min(gridW, 200);
    const autoBtnX = gridX + gridW / 2;
    const autoBtn = this.add.rectangle(autoBtnX, autoBtnY, autoBtnW, 30, 0x0d1e2e)
      .setStrokeStyle(1, 0x2a5577)
      .setInteractive({ useHandCursor: true });
    this.add.text(autoBtnX, autoBtnY, '⚡ 自动装载', { fontSize: '14px', color: '#3a88aa' }).setOrigin(0.5);
    autoBtn.on('pointerover', () => autoBtn.setFillStyle(0x112233));
    autoBtn.on('pointerout', () => autoBtn.setFillStyle(0x0d1e2e));
    autoBtn.on('pointerup', () => this.autoFillInventory());
  }

  private autoFillInventory(): void {
    // Clear current inventory and restore all cards
    const prevPlaced = this.inventory.getPlaced().map(p => p.pkg.id);
    this.inventory.clear();
    for (const card of this.cards) {
      if (card.placed) {
        card.placed = false;
        card.container.setAlpha(1);
        (card.container.getAt(0) as Phaser.GameObjects.Rectangle).setStrokeStyle(1, 0x1e3a54);
        const last = card.container.last as Phaser.GameObjects.Text;
        if (last?.text === '✓') last.destroy();
      }
    }

    // Auto-fill with all selectable unplaced packages
    const candidates = this.cards.filter(c => c.pkg.selectable).map(c => c.pkg);
    const placedIds = new Set(this.inventory.autoFill(candidates));

    // Update card states for newly placed packages
    for (const pp of this.inventory.getPlaced()) {
      const card = this.cards.find(c => c.pkg.id === pp.pkg.id);
      if (card) {
        card.placed = true;
        card.presetRotation = pp.rotation;
        card.container.setAlpha(0.3);
        (card.container.getAt(0) as Phaser.GameObjects.Rectangle).setStrokeStyle(1, 0x1a3a1a);
        const check = this.add.text(0, 0, '✓', { fontSize: '28px', color: '#44cc88', stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5);
        card.container.add(check);
        // Update shape preview to reflect placed rotation
        const rotated = RotationHandler.rotateShape(card.pkg.shape, pp.rotation);
        card.preview.drawShape(rotated, 11, card.pkg.color, 1);
      }
    }

    this.gridDisplay.redraw(this.inventory, this.colorMap);
    this.refreshRoute();
  }

  private buildCard(pkg: PackageData, x: number, y: number): CardState {
    const container = this.add.container(x, y);
    const alpha = pkg.selectable ? 1 : 0.35;
    const accentColor = pkg.selectable ? pkg.color : 0x2a2a2a;

    // Card background
    const bg = this.add.rectangle(0, 0, CARD_W, CARD_H, 0x111e2e)
      .setStrokeStyle(1, pkg.selectable ? 0x1e3a54 : 0x1a1a1a)
      .setAlpha(alpha);
    container.add(bg);

    // Left color bar
    const bar = this.add.rectangle(-CARD_W / 2 + 3, 0, 5, CARD_H - 4, accentColor)
      .setOrigin(0.5).setAlpha(alpha * 0.85);
    container.add(bar);

    // Shape preview
    const preview = new ShapePreview(this, -CARD_W / 2 + 30, 0);
    preview.drawShape(pkg.shape, 11, pkg.color, alpha);
    this.add.existing(preview);
    container.add(preview);

    const tx = -CARD_W / 2 + 58;
    container.add(this.add.text(tx, -28, pkg.name, {
      fontSize: '14px', color: pkg.selectable ? '#ddeeff' : '#444444', fontStyle: 'bold',
    }).setOrigin(0, 0).setAlpha(alpha));
    container.add(this.add.text(tx, -10, `¥${pkg.baseReward}`, {
      fontSize: '14px', color: pkg.selectable ? '#f0c040' : '#444444',
    }).setOrigin(0, 0).setAlpha(alpha));
    container.add(this.add.text(tx, 10, `→ ${pkg.destLabel}`, {
      fontSize: '12px', color: pkg.selectable ? '#5588aa' : '#2a3a4a',
    }).setOrigin(0, 0).setAlpha(alpha));

    // Rotate btn — top right
    const rotBtn = this.add.text(CARD_W / 2 - 5, -CARD_H / 2 + 5, '↻', {
      fontSize: '18px', color: pkg.selectable ? '#3a6688' : '#1a2a2a',
      backgroundColor: '#0d1824', padding: { x: 3, y: 1 },
    }).setOrigin(1, 0).setAlpha(alpha);
    container.add(rotBtn);

    // Drag hint (only selectable, unplaced)
    if (pkg.selectable) {
      container.add(this.add.text(CARD_W / 2 - 5, CARD_H / 2 - 5, '拖入', {
        fontSize: '10px', color: '#2a4a66',
      }).setOrigin(1, 1));
    }

    const state: CardState = { pkg, container, preview, rotBtn, placed: false, presetRotation: 0 };

    if (pkg.selectable) {
      bg.setInteractive({ useHandCursor: true });
      bg.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
        if (!state.placed) this.startDrag(state, ptr);
      });
      bg.on('pointerover', () => { if (!state.placed) bg.setFillStyle(0x1a2e44); });
      bg.on('pointerout', () => bg.setFillStyle(0x111e2e));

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
        state.preview.drawShape(rotated, 11, pkg.color, alpha);
        rotBtn.setColor('#88ccff');
        this.time.delayedCall(200, () => rotBtn.setColor('#3a6688'));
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

    // Map scale — fit map content into panel
    const scaleX = (MAP_W - 8) / 430;
    const scaleY = (panelH - 8) / 650;
    const s = Math.min(scaleX, scaleY) * 0.95;
    const mapX = (MAP_W - 430 * s) / 2;
    const mapY = BOTTOM_Y + (panelH - 650 * s) / 2;

    this.mapBaseX = mapX;
    this.mapBaseY = mapY;
    this.mapBaseScale = s;
    this.mapAreaX = 0;
    this.mapAreaY = BOTTOM_Y;
    this.mapAreaW = MAP_W;
    this.mapAreaH = panelH;

    this.mapRenderer = new MapRenderer(this, mapX, mapY, this.graph, s);
    this.add.existing(this.mapRenderer);

    // Mask to clip map to its panel area
    const mapMaskGfx = this.make.graphics();
    mapMaskGfx.fillRect(this.mapAreaX, this.mapAreaY, this.mapAreaW, this.mapAreaH);
    this.mapRenderer.setMask(new Phaser.Display.Masks.GeometryMask(this, mapMaskGfx));

    // Invisible interactive zone for pan/zoom gestures
    const mapZone = this.add.rectangle(MAP_W / 2, BOTTOM_Y + panelH / 2, MAP_W, panelH, 0x000000, 0)
      .setInteractive({ useHandCursor: false });
    mapZone.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      ptr.event.stopPropagation();
      if (this.input.pointer2.isDown) return; // handled by pinch
      this.mapPanning = true;
      this.mapPanStartX = ptr.x;
      this.mapPanStartY = ptr.y;
      this.mapPanOriginOffsetX = this.mapPanOffsetX;
      this.mapPanOriginOffsetY = this.mapPanOffsetY;
    });
    mapZone.on('pointerup', () => { this.mapPanning = false; });
    mapZone.on('pointerout', () => { this.mapPanning = false; });

    // Route panel label
    this.add.rectangle(MAP_W + ROUTE_W / 2, BOTTOM_Y + 12, ROUTE_W - 4, 22, 0x0a1520).setOrigin(0.5);
    this.add.text(MAP_W + ROUTE_W / 2, BOTTOM_Y + 12, '路线顺序', { fontSize: '12px', color: '#4a7a99' }).setOrigin(0.5);

    this.routeRowsContainer = this.add.container(0, 0);

    // Time estimate
    this.timeTxt = this.add.text(MAP_W + ROUTE_W / 2, BOTTOM_Y + panelH - 44, '', {
      fontSize: '12px', color: '#3a6688',
    }).setOrigin(0.5, 0);

    // Optimize button
    const optBtnY = BOTTOM_Y + panelH - 22;
    const optBtn = this.add.rectangle(MAP_W + ROUTE_W / 2, optBtnY, ROUTE_W - 12, 30, 0x0d1e2e)
      .setStrokeStyle(1, 0x1e4060)
      .setInteractive({ useHandCursor: true });
    this.add.text(MAP_W + ROUTE_W / 2, optBtnY, '最优路线', {
      fontSize: '13px', color: '#2a6688',
    }).setOrigin(0.5);
    optBtn.on('pointerover', () => optBtn.setFillStyle(0x112233));
    optBtn.on('pointerout', () => optBtn.setFillStyle(0x0d1e2e));
    optBtn.on('pointerup', () => {
      const optimized = this.graph.optimizeRoute(this.graph.getDepotId(), [...this.destIds]);
      this.destIds = optimized;
      this.orderedPkgs.sort((a, b) => optimized.indexOf(a.pkg.destNodeId) - optimized.indexOf(b.pkg.destNodeId));
      this.buildRouteRows();
      this.updateMap();
      this.updateTimeEstimate();
    });
  }

  private buildDepartButton(): void {
    this.add.rectangle(GAME_W / 2, BTN_Y, GAME_W, BTN_H, 0x0a1220);
    const gfx = this.add.graphics();
    gfx.lineStyle(1, 0x2a4a6a, 0.6);
    gfx.lineBetween(0, GAME_H - BTN_H, GAME_W, GAME_H - BTN_H);

    this.departBtn = this.add.rectangle(GAME_W / 2, BTN_Y, 300, BTN_H - 12, 0x1a2233)
      .setStrokeStyle(2, 0x2a3a55)
      .setInteractive({ useHandCursor: true });
    this.departTxt = this.add.text(GAME_W / 2, BTN_Y, '出发  →', {
      fontSize: '22px', color: '#445566', fontStyle: 'bold',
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
    this.updateRewardDisplay();
  }

  private updateRewardDisplay(): void {
    const total = this.orderedPkgs.reduce((sum, pp) => sum + pp.pkg.baseReward, 0);
    this.rewardTxt.setText(total > 0 ? `¥${total}` : '');
  }

  private buildRouteRows(): void {
    this.routeRowsContainer.removeAll(true);
    const rowH = this.routeRowH;
    const listX = MAP_W + 2;
    const listW = ROUTE_W - 4;
    const startY = BOTTOM_Y + 24;
    const badgeColors = [0x1a4a7a, 0x1a5a4a, 0x5a3a1a, 0x4a1a5a, 0x5a1a2a, 0x1a3a5a];

    this.orderedPkgs.forEach((pp, i) => {
      const y = startY + i * rowH;
      const row = this.add.container(listX, y);

      const bg = this.add.rectangle(listW / 2, 0, listW, rowH - 2, 0x0e1c2c)
        .setStrokeStyle(1, 0x1a3048)
        .setOrigin(0.5);
      row.add(bg);

      // Colored left accent matching package color
      row.add(this.add.rectangle(2, 0, 3, rowH - 4, pp.pkg.color).setOrigin(0, 0.5).setAlpha(0.7));

      // Index badge circle
      const badgeColor = badgeColors[i % badgeColors.length];
      row.add(this.add.circle(16, 0, 10, badgeColor));
      row.add(this.add.text(16, 0, `${i + 1}`, { fontSize: '11px', color: '#aaccee' }).setOrigin(0.5));

      // Package name + dest
      row.add(this.add.text(30, -6, pp.pkg.name, { fontSize: '12px', color: '#cce0f0', fontStyle: 'bold' }).setOrigin(0, 0.5));
      row.add(this.add.text(30, 7, `⟶ ${pp.pkg.destLabel}`, { fontSize: '10px', color: '#3a7a99' }).setOrigin(0, 0.5));

      // Drag handle
      row.add(this.add.text(listW - 4, 0, '≡', { fontSize: '14px', color: '#1e3a54' }).setOrigin(1, 0.5));

      bg.setInteractive({ useHandCursor: true });
      bg.on('pointerover', () => bg.setFillStyle(0x142030));
      bg.on('pointerout', () => bg.setFillStyle(0x0e1c2c));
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
    this.updateRewardDisplay();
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
    this.departBtn.setFillStyle(active ? 0x0f3460 : 0x1a2233);
    this.departBtn.setStrokeStyle(2, active ? 0xe94560 : 0x2a3a55);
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
      } else if (this.mapPanning) {
        this.mapPanOffsetX = this.mapPanOriginOffsetX + (ptr.x - this.mapPanStartX);
        this.mapPanOffsetY = this.mapPanOriginOffsetY + (ptr.y - this.mapPanStartY);
        this.applyMapTransform();
      } else if (this.listScrolling) {
        const delta = ptr.y - this.listScrollStartPtrY;
        this.applyListScroll(this.listScrollStartY + delta);
      }
    });

    this.input.on('pointerup', (ptr: Phaser.Input.Pointer) => {
      this.thumbDragging = false;
      this.listScrolling = false;
      this.pinchActive = false;
      this.mapPanning = false;
      if (this.routeDraggingIdx >= 0) { this.endRouteRowDrag(ptr); return; }
      if (this.dragging) { this.endDrag(ptr.x, ptr.y); return; }
      const dx = Math.abs(ptr.x - this.pointerDownX);
      const dy = Math.abs(ptr.y - this.pointerDownY);
      if (dx < 10 && dy < 10) this.tryRemoveAtCell(ptr.x, ptr.y);
    });
  }

  private applyMapTransform(): void {
    this.mapRenderer.x = this.mapBaseX + this.mapPanOffsetX;
    this.mapRenderer.y = this.mapBaseY + this.mapPanOffsetY;
    this.mapRenderer.setScale(this.mapZoom);
    this.mapRenderer.setZoom(this.mapZoom);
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
      state.container.setAlpha(0.3);
      (state.container.getAt(0) as Phaser.GameObjects.Rectangle).setStrokeStyle(1, 0x1a3a1a);
      // Add ✓ overlay
      const check = this.add.text(0, 0, '✓', { fontSize: '28px', color: '#44cc88', stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5);
      state.container.add(check);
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
      (card.container.getAt(0) as Phaser.GameObjects.Rectangle).setStrokeStyle(1, 0x1e3a54);
      // Remove ✓ overlay (last child if it's a Text with ✓)
      const last = card.container.last as Phaser.GameObjects.Text;
      if (last?.text === '✓') last.destroy();
    }
    this.refreshRoute();
  }
}
