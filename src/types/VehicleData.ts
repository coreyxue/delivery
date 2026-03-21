import { PackageTag } from './PackageData';

export interface VehicleData {
  id: string;
  name: string;
  description: string;
  speedMultiplier: number;
  gridWidth: number;
  gridHeight: number;
  supportedTags: PackageTag[];
  unlockCost: number;
  color: number;
}
