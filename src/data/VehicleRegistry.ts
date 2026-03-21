import { VehicleData } from '../types/VehicleData';
import { PackageTag } from '../types/PackageData';

export const VEHICLES: VehicleData[] = [
  {
    id: 'basic_bike',
    name: '普通自行车',
    description: '基础载具，适合普通包裹',
    speedMultiplier: 1.0,
    gridWidth: 4,
    gridHeight: 3,
    supportedTags: [PackageTag.NORMAL],
    unlockCost: 0,
    color: 0x88cc88,
  },
  {
    id: 'cargo_bike',
    name: '货运自行车',
    description: '更大的背包空间，但速度略慢',
    speedMultiplier: 0.8,
    gridWidth: 5,
    gridHeight: 4,
    supportedTags: [PackageTag.NORMAL],
    unlockCost: 500,
    color: 0x7799dd,
  },
  {
    id: 'refrigerated_van',
    name: '冷藏面包车',
    description: '可配送生鲜，速度较快',
    speedMultiplier: 1.2,
    gridWidth: 4,
    gridHeight: 4,
    supportedTags: [PackageTag.NORMAL, PackageTag.FRESH],
    unlockCost: 1000,
    color: 0x44ccdd,
  },
  {
    id: 'shockproof_van',
    name: '防震货车',
    description: '专业处理易碎和危险品',
    speedMultiplier: 1.0,
    gridWidth: 4,
    gridHeight: 4,
    supportedTags: [PackageTag.NORMAL, PackageTag.FRAGILE, PackageTag.EXPLOSIVE],
    unlockCost: 1500,
    color: 0xdd9944,
  },
  {
    id: 'pet_cab',
    name: '宠物专车',
    description: '专业宠物运输，空间较小',
    speedMultiplier: 1.1,
    gridWidth: 3,
    gridHeight: 4,
    supportedTags: [PackageTag.NORMAL, PackageTag.PET],
    unlockCost: 800,
    color: 0xddaacc,
  },
];

export function getVehicle(id: string): VehicleData {
  return VEHICLES.find(v => v.id === id) ?? VEHICLES[0];
}
