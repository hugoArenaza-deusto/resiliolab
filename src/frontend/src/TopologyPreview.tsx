import { memo } from 'react';
import { Icon } from './Icons';
import { kinds, type Graph } from './editorStore';
import type { Metrics } from './liveModel';

type Props = { graph: Graph; metrics?: Metrics; playing?: boolean; numbered?: boolean };

export const TopologyPreview = memo(function TopologyPreview({ graph, metrics, playing, numbered }: Props) {
  const xs = graph.nodes.map(n => n.position.x);
  const ys = graph.nodes.map(n => n.position.y);
  const left = Math.min(...xs),
    top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  const scale = Math.min(290 / (width || 1), 100 / (height || 1), 0.53);
  const points = new Map(
    graph.nodes.map(n => [
      n.id,
      {
        x: 174 + (n.position.x - left - width / 2) * scale,
        y: 76 + (n.position.y - top - height / 2) * scale
      }
    ])
  );

  return (
    <svg
      className="topology-preview"
      viewBox="0 0 348 152"
      role="img"
      aria-label={
        'Topología de ' + graph.nodes.length + ' nodos. ' + graph.nodes.map(n => n.label).join(', ')
      }
    >
      {graph.edges.map(edge => {
        const a = points.get(edge.source),
          b = points.get(edge.target);
        if (!a || !b) return null;
        const mid = (a.x + b.x) / 2;
        const active = metrics?.traffic?.[edge.source]?.includes(edge.target);
        return (
          <path
            key={edge.id}
            className={'preview-link' + (active ? (playing ? ' flowing' : ' used') : '')}
            d={`M${a.x} ${a.y} C${mid} ${a.y} ${mid} ${b.y} ${b.x} ${b.y}`}
          />
        );
      })}
      {graph.nodes.map((n, i) => {
        const { x, y } = points.get(n.id)!;
        const state = metrics?.nodes[n.id];
        const status = state?.down
          ? 'Caído'
          : state?.degraded
            ? 'Degradado'
            : state
              ? state.queued + ' en cola'
              : kinds[n.kind];
        return (
          <g
            key={n.id}
            transform={`translate(${x} ${y})`}
            className={'preview-node ' + (state?.down || state?.degraded ? 'fault' : n.kind)}
          >
            <title>
              {n.label} · {status}
            </title>
            <rect x="-18" y="-18" width="36" height="36" rx="10" />
            <g transform="translate(-10 -10)">
              <Icon name={n.kind} />
            </g>
            {numbered && (
              <g transform="translate(-14 -14)">
                <circle r="9" />
                <text y="3">{i + 1}</text>
              </g>
            )}
            {state && (state.down || state.degraded || state.queued > 0) && (
              <g transform="translate(15 -15)">
                <circle r="10" />
                <text y="3">{state.down || state.degraded ? '!' : state.queued}</text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
});
