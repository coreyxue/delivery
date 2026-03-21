import { MapData, MapNode, MapEdge, NodeType } from '../types/MapTypes';

export class MapGraph {
  private nodes: Map<number, MapNode> = new Map();
  private adj: Map<number, Array<{ id: number; weight: number }>> = new Map();
  public edges: MapEdge[] = [];

  loadFromData(raw: { nodes: any[]; edges: any[] }): void {
    for (const n of raw.nodes) {
      this.nodes.set(n.id, {
        id: n.id,
        pos: { x: n.pos[0] / 2, y: n.pos[1] / 2 },
        type: n.type as NodeType,
        label: n.label,
      });
      this.adj.set(n.id, []);
    }
    for (const e of raw.edges) {
      this.edges.push(e);
      this.adj.get(e.from)!.push({ id: e.to, weight: e.weight });
      this.adj.get(e.to)!.push({ id: e.from, weight: e.weight });
    }
  }

  getNode(id: number): MapNode { return this.nodes.get(id)!; }
  getNodePosition(id: number): { x: number; y: number } { return this.nodes.get(id)!.pos; }
  getDepotId(): number { return [...this.nodes.values()].find(n => n.type === NodeType.DEPOT)!.id; }
  getDestinationIds(): number[] { return [...this.nodes.values()].filter(n => n.type === NodeType.DESTINATION).map(n => n.id); }
  isDestination(id: number): boolean { return this.nodes.get(id)?.type === NodeType.DESTINATION; }
  getAllNodes(): MapNode[] { return [...this.nodes.values()]; }

  shortestPath(start: number, end: number): number[] {
    const dist = new Map<number, number>();
    const prev = new Map<number, number>();
    const queue = new Set<number>();
    for (const id of this.nodes.keys()) { dist.set(id, Infinity); queue.add(id); }
    dist.set(start, 0);
    while (queue.size > 0) {
      let u = -1;
      let best = Infinity;
      for (const id of queue) {
        const d = dist.get(id)!;
        if (d < best) { best = d; u = id; }
      }
      if (u === -1 || u === end) break;
      queue.delete(u);
      for (const nb of (this.adj.get(u) ?? [])) {
        if (!queue.has(nb.id)) continue;
        const alt = dist.get(u)! + nb.weight;
        if (alt < dist.get(nb.id)!) {
          dist.set(nb.id, alt);
          prev.set(nb.id, u);
        }
      }
    }
    const path: number[] = [];
    let cur = end;
    while (cur !== undefined) { path.unshift(cur); cur = prev.get(cur)!; }
    return path[0] === start ? path : [];
  }

  pathCost(path: number[]): number {
    let cost = 0;
    for (let i = 1; i < path.length; i++) {
      const nbrs = this.adj.get(path[i - 1]) ?? [];
      const e = nbrs.find(nb => nb.id === path[i]);
      cost += e ? e.weight : 0;
    }
    return cost;
  }

  expandRoute(route: number[]): number[] {
    const full: number[] = [route[0]];
    for (let i = 1; i < route.length; i++) {
      const seg = this.shortestPath(route[i - 1], route[i]);
      full.push(...seg.slice(1));
    }
    return full;
  }

  optimizeRoute(depotId: number, destIds: number[]): number[] {
    const remaining = [...destIds];
    const ordered: number[] = [];
    let current = depotId;
    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestCost = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const path = this.shortestPath(current, remaining[i]);
        const cost = this.pathCost(path);
        if (cost < bestCost) { bestCost = cost; bestIdx = i; }
      }
      ordered.push(remaining[bestIdx]);
      current = remaining[bestIdx];
      remaining.splice(bestIdx, 1);
    }
    return ordered;
  }

  totalTime(path: number[], speedMultiplier: number): number {
    return this.pathCost(path) / speedMultiplier;
  }
}
