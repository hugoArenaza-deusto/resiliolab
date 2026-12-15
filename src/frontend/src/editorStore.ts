import { create } from 'zustand';
import {
  applyNodeChanges,
  applyEdgeChanges,
  type Node,
  type Edge,
  type NodeChange,
  type EdgeChange
} from '@xyflow/react';
export const kinds = {
  generator: 'Generador',
  gateway: 'Gateway',
  service: 'Microservicio',
  database: 'Base de datos',
  cache: 'Caché',
  external: 'API externa'
} as const;
export type Kind = keyof typeof kinds;
export type GraphNode = {
  id: string;
  kind: Kind;
  label: string;
  position: {
    x: number;
    y: number;
  };
  capacity: number;
  queueLimit: number;
  serviceMs: number;
  requestsPerSecond: number;
  pattern?: 'RANDOM' | 'PERIODIC';
  intervalSeconds?: number;
  apiMode?: 'SIMULATED' | 'OPEN_METEO';
  city?: 'bilbao' | 'madrid' | 'vitoria';
  queuePolicy?: 'FIFO' | 'PRIORITY';
  balancePolicy?: 'ROUND_ROBIN' | 'LEAST_CONNECTIONS' | 'WEIGHTED' | 'BY_KEY';
  replicas?: number;
  requestPriority?: number;
  cachePolicy?: 'LRU' | 'FIFO';
  cacheCapacity?: number;
  requestKeys?: string[];
};
type LinkKind = 'route' | 'dependency' | 'lookup';
type LinkSettings = {
  kind: LinkKind;
  latencyMs?: number;
  failurePct?: number;
  weight?: number;
  routeKey?: string | null;
};
export type Graph = {
  nodes: GraphNode[];
  edges: (LinkSettings & {
    id: string;
    source: string;
    target: string;
  })[];
};
export type Scenario = {
  id?: string;
  name: string;
  topology: Graph;
  config: {
    spikeWindow?: { start: number; end: number } | null;
    seed: number;
    maxSimulationSeconds: number;
  };
  sourceScenarioId?: string | null;
};
export type FlowNode = Node<Omit<GraphNode, 'id' | 'position'>>;
type FlowEdge = Edge<LinkSettings>;
export function edgeKind(source: Kind, target: Kind): LinkKind | undefined {
  if (
    (source === 'generator' && ['gateway', 'service', 'external'].includes(target)) ||
    (source === 'gateway' && ['gateway', 'service', 'cache', 'external'].includes(target))
  )
    return 'route';
  if (source === 'service' && target === 'cache') return 'lookup';
  if (
    (source === 'service' && ['database', 'external', 'service'].includes(target)) ||
    (source === 'cache' && ['database', 'external', 'service'].includes(target))
  )
    return 'dependency';
}
export function checkConnection(
  nodes: FlowNode[],
  edges: FlowEdge[],
  source: string,
  target: string
): { kind: LinkKind } | { error: string } {
  const a = nodes.find(n => n.id === source),
    b = nodes.find(n => n.id === target);
  if (!a || !b || source === target) return { error: 'Selecciona dos nodos distintos' };
  const kind = edgeKind(a.data.kind, b.data.kind);
  if (!kind) return { error: 'Estos tipos de nodo no admiten esa conexión' };
  if (edges.length >= 40 || edges.some(e => e.source === source && e.target === target))
    return { error: 'Conexión duplicada o límite de 40 conexiones' };
  const pending = [target],
    visited = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (id === source) return { error: 'La conexión formaría un ciclo' };
    if (!visited.has(id)) {
      visited.add(id);
      pending.push(...edges.filter(e => e.source === id).map(e => e.target));
    }
  }
  return { kind };
}

interface EditorState {
  nodes: FlowNode[];
  edges: FlowEdge[];
  load: (graph: Graph) => void;
  graph: () => Graph;
  changeNodes: (changes: NodeChange<FlowNode>[]) => void;
  updateLink: (id: string, patch: Partial<LinkSettings>) => void;
  changeEdges: (changes: EdgeChange<FlowEdge>[]) => void;
  add: (kind: Kind, position?: GraphNode['position']) => void;
  update: (id: string, patch: Partial<FlowNode['data']>) => void;
  connect: (source: string, target: string) => string | undefined;
}
export const useEditor = create<EditorState>((set, get) => ({
  nodes: [],
  edges: [],
  load: graph =>
    set({
      nodes: graph.nodes.map(({ id, position, ...data }) => ({
        id,
        position,
        data
      })),
      edges: graph.edges.map(({ id, source, target, ...data }) => ({ id, source, target, data }))
    }),
  graph: () => ({
    nodes: get().nodes.map(({ id, position, data }) => ({
      id,
      position,
      ...data
    })),
    edges: get().edges.map(({ id, source, target, data }) => ({
      id,
      source,
      target,
      ...data!
    }))
  }),
  changeNodes: changes =>
    set(state => {
      const nodes = applyNodeChanges(changes, state.nodes);
      const ids = new Set(nodes.map(n => n.id));
      return {
        nodes,
        edges: state.edges.filter(e => ids.has(e.source) && ids.has(e.target))
      };
    }),
  updateLink: (id, patch) =>
    set(state => ({
      edges: state.edges.map(e => (e.id === id ? { ...e, data: { ...e.data!, ...patch } } : e))
    })),
  changeEdges: changes =>
    set(state => ({
      edges: applyEdgeChanges(changes, state.edges)
    })),
  add: (kind, position) =>
    set(state =>
      state.nodes.length >= 20
        ? state
        : {
            nodes: [
              ...state.nodes,
              {
                id: crypto.randomUUID(),
                position: position ?? {
                  x: 40 + (state.nodes.length % 4) * 180,
                  y: 180 + Math.floor(state.nodes.length / 4) * 100
                },
                data: {
                  kind,
                  label: kinds[kind],
                  capacity: 1,
                  queueLimit: 12,
                  serviceMs: 80,
                  requestsPerSecond: 8
                }
              }
            ]
          }
    ),
  update: (id, patch) =>
    set(state => ({
      nodes: state.nodes.map(n =>
        n.id === id
          ? {
              ...n,
              data: {
                ...n.data,
                ...patch
              }
            }
          : n
      )
    })),
  connect: (source, target) => {
    const { nodes, edges } = get();
    const result = checkConnection(nodes, edges, source, target);
    if ('error' in result) return result.error;
    const { kind } = result;
    set({
      edges: [
        ...edges,
        {
          id: crypto.randomUUID(),
          source,
          target,
          data: {
            kind
          },
          label: kind
        }
      ]
    });
  }
}));
