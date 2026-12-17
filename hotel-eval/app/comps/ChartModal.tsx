'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Chart, CategoryScale, LinearScale, PointElement, LineElement, LineController,
  Title, Tooltip, Legend, Filler, type Plugin,
} from 'chart.js'
import { Hotel } from '../types'

Chart.register(CategoryScale, LinearScale, PointElement, LineElement, LineController, Title, Tooltip, Legend, Filler)

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY_MS = 24 * 60 * 60 * 1000;

export type ChartType = 'bookings' | 'cancellations' | 'mismatch';
type View = 'days' | 'months';

interface ChartModalProps {
  selected: Hotel[];
  chartType: ChartType;
  onClose: () => void;
}

const CHART_META: Record<ChartType, { label: string; color: string; matches: (h: Hotel) => boolean }> = {
  bookings: { label: 'Total Bookings', color: '#3b82f6', matches: () => true },
  cancellations: { label: 'Cancellations', color: '#f87171', matches: h => h.is_canceled === 1 },
  mismatch: { label: 'Room Mismatches', color: '#fb923c', matches: h => h.reserved_room_type !== h.assigned_room_type },
};

function arrivalTime(h: Hotel): number | null {
  const month = MONTHS.indexOf(h.arrival_date_month);
  if (month < 0) return null;
  return Date.UTC(h.arrival_date_year, month, h.arrival_date_day_of_month);
}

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
function buildSeries(selected: Hotel[], chartType: ChartType, view: View) {
  const counts: Record<string, number> = {};
  let min = Infinity;
  let max = -Infinity;

  for (const h of selected) {
    const time = arrivalTime(h);
    if (time === null) continue;
    min = Math.min(min, time);
    max = Math.max(max, time);
    if (CHART_META[chartType].matches(h)) {
      const key = toKey(time, view);
      counts[key] = (counts[key] || 0) + 1;
    }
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

export default function ChartModal({ selected, chartType, onClose }: ChartModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<View>('days');

  const { keys, values } = useMemo(() => buildSeries(selected, chartType, view), [selected, chartType, view]);

  useEffect(() => {
    if (!canvasRef.current) return;

    const { label, color } = CHART_META[chartType];
    const title = `${label} by ${view === 'days' ? 'Day' : 'Month'}`;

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
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          title: { display: true, text: title, font: { size: 16 } },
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
              callback: (_value, index) => {
                const key = keys[index];
                if (!key) return '';
                if (view === 'months') return formatKey(key, view);
                return key.endsWith('-01') ? formatKey(key.slice(0, 7), 'months') : '';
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
