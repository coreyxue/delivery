export enum NodeType { DEPOT = 'depot', DESTINATION = 'destination', JUNCTION = 'junction' }

export interface MapNode {
  id: number;
  pos: { x: number; y: number };
  type: NodeType;
  label: string;
}

export interface MapEdge {
  from: number;
  to: number;
  weight: number;
}

export interface MapData {
  nodes: MapNode[];
  edges: MapEdge[];
}
