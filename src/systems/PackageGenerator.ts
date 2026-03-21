import { PACKAGE_POOL } from '../data/PackageRegistry';
import { PackageData } from '../types/PackageData';
import { VehicleData } from '../types/VehicleData';
import { MapGraph } from './MapGraph';

export function generatePackages(vehicle: VehicleData, graph: MapGraph): PackageData[] {
  const pool = [...PACKAGE_POOL];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const selected = pool.slice(0, Math.min(8, pool.length));

  const destIds = graph.getDestinationIds();

  return selected.map(p => {
    const destNodeId = destIds[Math.floor(Math.random() * destIds.length)];
    const destLabel = graph.getNode(destNodeId).label;
    return {
      ...p,
      selectable: p.tags.every(tag => vehicle.supportedTags.includes(tag)),
      destNodeId,
      destLabel,
    };
  });
}
