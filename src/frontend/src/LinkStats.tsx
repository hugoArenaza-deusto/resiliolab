import type { Graph } from './editorStore';
import type { Metrics } from './liveModel';

export function LinkStats({ graph, metrics }: { graph: Graph; metrics: Metrics }) {
  const links = metrics.links;
  if (!links) return <p>Esta grabación no incluye métricas por enlace.</p>;
  const labels = new Map(graph.nodes.map(n => [n.id, n.label]));
  const totals = new Map<string, number>();
  for (const e of graph.edges)
    totals.set(e.source, (totals.get(e.source) ?? 0) + (links[e.id]?.attempts ?? 0));
  return (
    <div className="link-stats">
      <small>
        Intentos acumulados y porcentaje de los envíos de cada origen. La latencia corresponde a un trayecto
        de ida.
      </small>
      {graph.edges.map(e => {
        const stats = links[e.id];
        if (!stats) return null;
        const total = totals.get(e.source)!;
        const ratio = total ? stats.attempts / total : 0;
        return (
          <div key={e.id}>
            <strong>
              {labels.get(e.source)} → {labels.get(e.target)}
            </strong>
            <span>
              {stats.attempts} envíos ·{' '}
              {total ? ratio.toLocaleString('es-ES', { style: 'percent', maximumFractionDigits: 1 }) : '—'}
            </span>
            <span>
              {e.latencyMs ?? 0} ms · {e.failurePct ?? 0} % de fallo
            </span>
            <span className={stats.failed || stats.timeouts ? 'link-loss' : ''}>
              {stats.failed} fallos · {stats.timeouts} fuera de plazo
            </span>
            <div className="lane-meter">
              <span style={{ width: ratio * 100 + '%' }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
