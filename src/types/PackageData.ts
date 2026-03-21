export enum PackageSize { SMALL, MEDIUM, LARGE }
export enum PackageTag { NORMAL = 0, FRAGILE = 1, FRESH = 2, PET = 3, EXPLOSIVE = 4 }

export interface PackageData {
  id: string;
  name: string;
  size: PackageSize;
  tags: PackageTag[];
  shape: number[][];
  baseReward: number;
  color: number;
  selectable: boolean;
  destNodeId: number;   // which map destination node this package goes to
  destLabel: string;    // display name of destination
}

export interface PlacedPackage {
  pkg: PackageData;
  col: number;
  row: number;
  rotation: number;
  rotatedShape: number[][];
}
