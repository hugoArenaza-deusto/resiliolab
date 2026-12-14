import { useContext, useEffect, useRef } from 'react';
import { ThemeContext } from './theme';
import { init, use } from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

use([LineChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer]);
type Series = {name: string; metrics: {simulationTime: number; metrics: {throughput: number; p95Ms: number | null}}[]};

export function HistoryChart({runs, metric}: {runs: Series[]; metric: 'throughput' | 'p95Ms'}) {
  const theme = useContext(ThemeContext);
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!element.current) return;
    const chart = init(element.current, theme === 'dark' ? 'dark' : undefined);
    chart.setOption({
      backgroundColor: 'transparent',

      tooltip: {trigger: 'axis', renderMode: 'richText'}, legend: {top: 0, type: 'scroll'},
      grid: {top: 48, left: 68, bottom: 50, right: 24},
      xAxis: {type: 'value', name: 'Tiempo simulado (s)', nameLocation: 'middle', nameGap: 28},
      yAxis: {type: 'value', name: metric === 'throughput' ? 'Completadas/s' : 'p95 (ms)'},
      series: runs.map((run, i) => ({
        name: (runs.length > 1 ? (i + 1) + ' · ' : '') + run.name,
        type: 'line', showSymbol: false, data: run.metrics.map(s => [s.simulationTime, s.metrics[metric]])
      }))
    });
    const resize = new ResizeObserver(() => chart.resize());
    resize.observe(element.current);
    return () => { resize.disconnect(); chart.dispose(); };
  }, [runs, theme, metric]);
  return <div ref={element} role="img" aria-label={metric === 'throughput' ? 'Solicitudes completadas por segundo de tiempo simulado' : 'Latencia p95 en milisegundos'} style={{height: 260}} />;
}
