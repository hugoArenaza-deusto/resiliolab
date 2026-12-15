import { useContext, useEffect, useRef } from 'react';
import { ThemeContext } from './theme';
import { init, use } from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { GridComponent, MarkLineComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

use([LineChart, GridComponent, MarkLineComponent, LegendComponent, TooltipComponent, CanvasRenderer]);
type Series = {
  name: string;
  metrics: { simulationTime: number; metrics: { throughput: number; p95Ms: number | null } }[];
};

export function HistoryChart({
  runs,
  metric,
  time
}: {
  time?: number;
  runs: Series[];
  metric: 'throughput' | 'p95Ms';
}) {
  const theme = useContext(ThemeContext);
  const element = useRef<HTMLDivElement>(null);
  const instance = useRef<ReturnType<typeof init> | null>(null);
  useEffect(() => {
    if (!element.current) return;
    const chart = init(element.current, theme === 'dark' ? 'dark' : undefined);
    instance.current = chart;
    chart.setOption({
      animation: false,
      backgroundColor: 'transparent',

      tooltip: { trigger: 'axis', renderMode: 'richText' },
      legend: { top: 0, type: 'scroll', show: runs.length > 1 },
      grid: { top: 48, left: 68, bottom: 50, right: 24 },
      xAxis: { type: 'value', name: 'Tiempo simulado (s)', nameLocation: 'middle', nameGap: 28 },
      yAxis: { type: 'value', name: metric === 'throughput' ? 'Completadas/s' : 'p95 (ms)' },
      series: runs.map((run, i) => ({
        name: (runs.length > 1 ? 'AB'[i] + ' · ' : '') + run.name,
        type: 'line',
        color:
          runs.length === 2
            ? (theme === 'dark' ? ['#abc0ff', '#85c7bc'] : ['#3556c7', '#32776f'])[i]
            : undefined,
        showSymbol: metric === 'p95Ms' || run.metrics.length === 1,
        symbolSize: 4,
        data: run.metrics.map(s => [s.simulationTime, s.metrics[metric]])
      }))
    });
    const resize = new ResizeObserver(() => chart.resize());
    resize.observe(element.current);
    return () => {
      resize.disconnect();
      chart.dispose();
    };
  }, [runs, theme, metric]);
  useEffect(() => {
    if (time === undefined) return;
    instance.current?.setOption({
      series: [
        {
          markLine: {
            silent: true,
            symbol: 'none',
            label: { show: false },
            lineStyle: { width: 2, color: theme === 'dark' ? '#ffd493' : '#aa4b13' },
            data: [{ xAxis: time }]
          }
        }
      ]
    });
  }, [time, runs, theme, metric]);
  return (
    <div
      ref={element}
      role="img"
      aria-label={
        metric === 'throughput'
          ? 'Solicitudes completadas por segundo de tiempo simulado'
          : 'Latencia p95 en milisegundos'
      }
      style={{ height: 260, minWidth: 0, overflow: 'hidden' }}
    />
  );
}
