import Phaser from 'phaser';
import { MapGraph } from '../systems/MapGraph';

export class BootScene extends Phaser.Scene {
  constructor() { super({ key: 'Boot' }); }

  preload(): void {
    this.load.json('mapData', 'data/map_city.json');
  }

  create(): void {
    const raw = this.cache.json.get('mapData');
    const graph = new MapGraph();
    graph.loadFromData(raw);
    this.registry.set('mapGraph', graph);
    this.scene.start('Start');
  }
}
