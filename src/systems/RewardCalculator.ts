import { PlacedPackage } from '../types/PackageData';
import { RewardBreakdownEntry, ResultData } from '../types/SceneData';

export function calculateReward(placed: PlacedPackage[], totalPathCost: number): ResultData {
  const distanceFactor = 1.0 + totalPathCost * 0.005;
  const breakdown: RewardBreakdownEntry[] = placed.map(p => ({
    name: p.pkg.name,
    baseReward: p.pkg.baseReward,
    finalReward: Math.round(p.pkg.baseReward * distanceFactor),
  }));
  const total = breakdown.reduce((s, b) => s + b.finalReward, 0);
  return { total, totalPathCost, distanceFactor, breakdown };
}
