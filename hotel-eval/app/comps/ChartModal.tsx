'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Chart, CategoryScale, LinearScale, PointElement, LineElement, LineController,
  Title, Tooltip, Legend, Filler, type Plugin,
} from 'chart.js'
import { DailyCount } from '../types'

Chart.register(CategoryScale, LinearScale, PointElement, LineElement, LineController, Title, Tooltip, Legend, Filler)

const DAY_MS = 24 * 60 * 60 * 1000;
const NARROW_WIDTH = 600; // below this chart width, use a taller shape and fewer axis labels

export type ChartType = 'bookings' | 'cancellations' | 'mismatch';
type View = 'days' | 'months';

interface ChartModalProps {
  daily: DailyCount[];
  chartType: ChartType;
  onClose: () => void;
}

const CHART_META: Record<ChartType, { label: string; color: string; field: keyof Omit<DailyCount, 'date'> }> = {
  bookings: { label: 'Total Bookings', color: '#3b82f6', field: 'bookings' },
  cancellations: { label: 'Cancellations', color: '#f87171', field: 'cancellations' },
  mismatch: { label: 'Room Mismatches', color: '#fb923c', field: 'mismatches' },
};

const dateTime = (date: string) => Date.parse(`${date}T00:00:00Z`);

// Keys are 'YYYY-MM-DD' (days) or 'YYYY-MM' (months). All dates are handled in UTC.
const toKey = (time: number, view: View) => new Date(time).toISOString().slice(0, view === 'days' ? 10 : 7);

function formatKey(key: string, view: View): string {
  const date = new Date(view === 'days' ? `${key}T00:00:00Z` : `${key}-01T00:00:00Z`);
  return date.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    year: 'numeric',
    ...(view === 'days' ? { day: 'numeric' } : {}),
  });
}

/**
 * Counts matching bookings per day or per calendar month, covering every period
 * from the first to the last arrival in the data. Periods with no matching
 * bookings are included as 0, so the x-axis is evenly spaced in time.
 */
function buildSeries(daily: DailyCount[], chartType: ChartType, view: View) {
  const { field } = CHART_META[chartType];
  const counts: Record<string, number> = {};
  let min = Infinity;
  let max = -Infinity;

  for (const day of daily) {
    const time = dateTime(day.date);
    if (Number.isNaN(time)) continue;
    min = Math.min(min, time);
    max = Math.max(max, time);
    const key = toKey(time, view);
    counts[key] = (counts[key] || 0) + day[field];
  }

  const keys: string[] = [];
  if (min <= max) {
    if (view === 'days') {
      for (let t = min; t <= max; t += DAY_MS) keys.push(toKey(t, view));
    } else {
      const cursor = new Date(min);
      cursor.setUTCDate(1);
      while (cursor.getTime() <= max) {
        keys.push(toKey(cursor.getTime(), view));
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      }
    }
  }

  return { keys, values: keys.map(k => counts[k] || 0) };
}

// Draws a dashed vertical line at the point the tooltip is showing.
const crosshairPlugin: Plugin<'line'> = {
  id: 'crosshair',
  afterDatasetsDraw(chart) {
    const active = chart.tooltip?.getActiveElements();
    if (!active || active.length === 0) return;

    const x = active[0].element.x;
    const { ctx, chartArea } = chart;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.restore();
  },
};

// On narrow charts, label only Jan, Apr, Jul and Oct so the labels don't overlap.
const QUARTER_MONTHS = ['01', '04', '07', '10'];
const aspectRatioFor = (width: number) => (width < NARROW_WIDTH ? 1.1 : 2);

export default function ChartModal({ daily, chartType, onClose }: ChartModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<View>('days');

  const { keys, values } = useMemo(() => buildSeries(daily, chartType, view), [daily, chartType, view]);

  useEffect(() => {
    if (!canvasRef.current) return;

    const { label, color } = CHART_META[chartType];
    const title = `${label} by ${view === 'days' ? 'Day' : 'Month'}`;
    const initialWidth = canvasRef.current.parentElement?.clientWidth ?? 800;

    const chart = new Chart(canvasRef.current, {
      type: 'line',
      data: {
        labels: keys,
        datasets: [{
          label,
          data: values,
          borderColor: color,
          backgroundColor: color + '33',
          pointRadius: view === 'days' ? 0 : 4,
          pointHoverRadius: 4,
          borderWidth: view === 'days' ? 1 : 2,
          tension: 0,
          fill: true,
        }],
      },
      options: {
        responsive: true,
        // Taller on phones so the line isn't squashed flat.
        aspectRatio: aspectRatioFor(initialWidth),
        onResize: (chart, size) => {
          const ratio = aspectRatioFor(size.width);
          if (chart.options.aspectRatio !== ratio) {
            chart.options.aspectRatio = ratio;
            chart.resize();
          }
        },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          title: { display: true, text: title, font: { size: initialWidth < NARROW_WIDTH ? 14 : 16 } },
          tooltip: {
            displayColors: false,
            callbacks: {
              title: items => formatKey(keys[items[0].dataIndex], view),
              label: item => `${label}: ${(item.parsed.y ?? 0).toLocaleString()}`,
            },
          },
        },
        scales: {
          x: {
            ticks: {
              autoSkip: false,
              maxRotation: 45,
              // Days: label only the 1st of each month. Months: label each month.
              // On narrow charts, only every third month.
              callback: function (_value, index) {
                const key = keys[index];
                if (!key) return '';
                if (view === 'days' && !key.endsWith('-01')) return '';
                if (this.chart.width < NARROW_WIDTH && !QUARTER_MONTHS.includes(key.slice(5, 7))) return '';
                return formatKey(key.slice(0, 7), 'months');
              },
            },
          },
          y: {
            beginAtZero: true,
            ticks: { color: 'grey', precision: 0 },
          },
        },
      },
      plugins: [crosshairPlugin],
    });

    return () => chart.destroy();
  }, [keys, values, chartType, view]);

  return (
    <div className='modal-overlay' onClick={onClose}>
      <div className='modal-content' onClick={e => e.stopPropagation()} style={{ position: 'relative' }}>
        <button className='modal-close' onClick={onClose} aria-label='Close chart' data-tour='chart-close'>✕</button>
        <div className='toggle-container' data-tour='chart-toggle'>
          <button
            className={`toggle-btn ${view === 'days' ? 'toggle-active' : ''}`}
            onClick={() => setView('days')}
          >
            Days
          </button>
          <button
            className={`toggle-btn ${view === 'months' ? 'toggle-active' : ''}`}
            onClick={() => setView('months')}
          >
            Months
          </button>
        </div>
        <canvas ref={canvasRef} data-tour='chart' />
      </div>
    </div>
  );
}
