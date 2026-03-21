const KEY = 'delivery_rush_progress';

interface SaveData { coins: number; bestReward: number; unlockedVehicles: string[]; }

function load(): SaveData {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? { coins: 0, bestReward: 0, unlockedVehicles: ['basic_bike'] };
  } catch {
    return { coins: 0, bestReward: 0, unlockedVehicles: ['basic_bike'] };
  }
}

function save(data: SaveData): void {
  localStorage.setItem(KEY, JSON.stringify(data));
}

export const PlayerProgress = {
  getCoins(): number { return load().coins; },
  addCoins(amount: number): void { const d = load(); d.coins += amount; save(d); },
  spendCoins(amount: number): boolean {
    const d = load();
    if (d.coins < amount) return false;
    d.coins -= amount;
    save(d);
    return true;
  },
  getBestReward(): number { return load().bestReward; },
  updateBestReward(reward: number): void {
    const d = load();
    if (reward > d.bestReward) { d.bestReward = reward; save(d); }
  },
  isUnlocked(vehicleId: string): boolean { return load().unlockedVehicles.includes(vehicleId); },
  unlockVehicle(vehicleId: string): void {
    const d = load();
    if (!d.unlockedVehicles.includes(vehicleId)) { d.unlockedVehicles.push(vehicleId); save(d); }
  },
};
