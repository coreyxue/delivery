import { PackageData, PackageSize, PackageTag } from '../types/PackageData';

export const PACKAGE_POOL: Omit<PackageData, 'selectable' | 'destNodeId' | 'destLabel'>[] = [
  { id: 'box_s1',    name: '小纸箱',   size: PackageSize.SMALL,  tags: [PackageTag.NORMAL],                          shape: [[1]],               baseReward: 8,  color: 0xddaa55 },
  { id: 'box_s2',    name: '信封',     size: PackageSize.SMALL,  tags: [PackageTag.NORMAL],                          shape: [[1, 1]],            baseReward: 12, color: 0xeedd88 },
  { id: 'box_s3',    name: '小包裹',   size: PackageSize.SMALL,  tags: [PackageTag.NORMAL],                          shape: [[1], [1]],          baseReward: 12, color: 0xaabbdd },
  { id: 'box_m1',    name: '中型箱',   size: PackageSize.MEDIUM, tags: [PackageTag.NORMAL],                          shape: [[1, 1], [1, 0]],    baseReward: 20, color: 0x66bb66 },
  { id: 'box_m2',    name: 'L形包裹',  size: PackageSize.MEDIUM, tags: [PackageTag.NORMAL],                          shape: [[1, 0], [1, 1]],    baseReward: 22, color: 0x7788cc },
  { id: 'box_m3',    name: '横条箱',   size: PackageSize.MEDIUM, tags: [PackageTag.NORMAL],                          shape: [[1, 1, 1]],         baseReward: 18, color: 0xcc7766 },
  { id: 'box_m4',    name: 'T形包裹',  size: PackageSize.MEDIUM, tags: [PackageTag.NORMAL],                          shape: [[1, 1, 1], [0, 1, 0]], baseReward: 28, color: 0x9966bb },
  { id: 'box_l1',    name: '大件',     size: PackageSize.LARGE,  tags: [PackageTag.NORMAL],                          shape: [[1, 1], [1, 1]],    baseReward: 35, color: 0xee7744 },
  { id: 'box_l2',    name: '超长箱',   size: PackageSize.LARGE,  tags: [PackageTag.NORMAL],                          shape: [[1, 1, 1], [1, 0, 0]], baseReward: 30, color: 0x55aa88 },
  { id: 'frag_1',    name: '易碎品',   size: PackageSize.SMALL,  tags: [PackageTag.NORMAL, PackageTag.FRAGILE],      shape: [[1]],               baseReward: 15, color: 0xbbddff },
  { id: 'frag_2',    name: '玻璃器皿', size: PackageSize.MEDIUM, tags: [PackageTag.NORMAL, PackageTag.FRAGILE],      shape: [[1, 1]],            baseReward: 25, color: 0x99dddd },
  { id: 'fresh_1',   name: '生鲜食品', size: PackageSize.SMALL,  tags: [PackageTag.NORMAL, PackageTag.FRESH],        shape: [[1]],               baseReward: 20, color: 0x44cc55 },
  { id: 'fresh_2',   name: '冷链货',   size: PackageSize.MEDIUM, tags: [PackageTag.NORMAL, PackageTag.FRESH],        shape: [[1, 1], [0, 1]],    baseReward: 32, color: 0x22bbaa },
  { id: 'box_s_shape', name: 'S形包',  size: PackageSize.MEDIUM, tags: [PackageTag.NORMAL],                          shape: [[0, 1, 1], [1, 1, 0]], baseReward: 26, color: 0xccaa55 },
];
