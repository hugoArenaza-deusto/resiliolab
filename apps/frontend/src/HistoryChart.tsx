import { useEffect, useRef } from 'react';
import { init, use } from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

use([LineChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer]);
type Series = {name: string; metrics: {simulationTime: number; metrics: {throughput: number}}[]};

export function HistoryChart({runs}: {runs: Series[]}) {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!element.current) return;
    const chart = init(element.current);
    chart.setOption({
      tooltip: {trigger: 'axis', renderMode: 'richText'}, legend: {top: 0},
      grid: {top: 48, left: 68, bottom: 50, right: 24},
      xAxis: {type: 'value', name: 'Tiempo simulado (s)', nameLocation: 'middle', nameGap: 28},
      yAxis: {type: 'value', name: 'Completadas/s'},
      series: runs.map((run, i) => ({
        name: (runs.length === 2 ? (i === 0 ? 'A · ' : 'B · ') : '') + run.name,
        type: 'line', showSymbol: false, data: run.metrics.map(s => [s.simulationTime, s.metrics.throughput])
      }))
    });
    const resize = new ResizeObserver(() => chart.resize());
    resize.observe(element.current);
    return () => { resize.disconnect(); chart.dispose(); };
  }, [runs]);
  return <div ref={element} role="img" aria-label="Solicitudes completadas por segundo de tiempo simulado" style={{height: 260}} />;
}
