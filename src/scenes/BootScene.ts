import Phaser from 'phaser';
import { MapGraph } from '../systems/MapGraph';

export class BootScene extends Phaser.Scene {
  constructor() { super({ key: 'Boot' }); }

  preload(): void {
    this.load.json('mapData', 'data/map_city.json');
    this.load.json('mapData_sf', 'data/map_sf.json');
    this.load.image('road', 'assets/road.png');
  }

  create(): void {
    const rawCity = this.cache.json.get('mapData');
    const graphCity = new MapGraph();
    graphCity.loadFromData(rawCity);
    this.registry.set('mapGraph', graphCity);

    const rawSf = this.cache.json.get('mapData_sf');
    const graphSf = new MapGraph();
    graphSf.loadFromData(rawSf);
    this.registry.set('mapGraph_sf', graphSf);

    this.registry.set('activeMapKey', 'mapGraph');
    this.scene.start('Start');
  }
}
