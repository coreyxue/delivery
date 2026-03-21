import { PackageData, PlacedPackage } from './PackageData';

export interface PackageSelectData {
  vehicleId: string;
}

export interface InventoryData {
  selectedPackages: PackageData[];
  vehicleId: string;
}

export interface RoutePlanData {
  placedPackages: PlacedPackage[];
  vehicleId: string;
}

export interface DeliveryData {
  orderedDestIds: number[];
  placedPackages: PlacedPackage[];
  vehicleId: string;
  totalPathCost: number;
}

export interface RewardBreakdownEntry {
  name: string;
  baseReward: number;
  finalReward: number;
}

export interface ResultData {
  total: number;
  totalPathCost: number;
  distanceFactor: number;
  breakdown: RewardBreakdownEntry[];
}
