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
const MONO_FONT = "'DM Mono', monospace";

export type ChartType = 'bookings' | 'cancellations' | 'mismatch';
type View = 'days' | 'months';

/** One line on the chart: a hotel's daily counts. */
export interface ChartSeries {
  name: string;
  daily: DailyCount[];
}

interface ChartModalProps {
  series: ChartSeries[];
  chartType: ChartType;
  onClose: () => void;
}

const CHART_META: Record<ChartType, { label: string; color: string; field: keyof Omit<DailyCount, 'date'> }> = {
  bookings: { label: 'Total Bookings', color: '#3b82f6', field: 'bookings' },
  cancellations: { label: 'Cancellations', color: '#f87171', field: 'cancellations' },
  mismatch: { label: 'Room Mismatches', color: '#fb923c', field: 'mismatches' },
};

/** Line colours per hotel when comparing, so each hotel keeps one colour across charts. */
export const HOTEL_COLORS: Record<string, string> = {
  'City Hotel': '#3b82f6',
  'Resort Hotel': '#2dd4bf',
};
const FALLBACK_COLORS = ['#3b82f6', '#2dd4bf', '#a78bfa', '#fbbf24'];

const dateTime = (date: string) => Date.parse(`${date}T00:00:00Z`);

// Keys are 'YYYY-MM-DD' (days) or 'YYYY-MM' (months). All dates are handled in UTC.
const toKey = (time: number, view: View) => new Date(time).toISOString().slice(0, view === 'days' ? 10 : 7);

export function formatKey(key: string, view: View): string {
  const date = new Date(view === 'days' ? `${key}T00:00:00Z` : `${key}-01T00:00:00Z`);
  return date.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    year: 'numeric',
    ...(view === 'days' ? { day: 'numeric' } : {}),
  });
}

/**
 * Totals each series per day or per calendar month over one shared date range:
 * from the first to the last arrival in any series. Periods with no bookings
 * are included as 0, so the x-axis is evenly spaced in time.
 */
export function buildSeries(series: ChartSeries[], chartType: ChartType, view: View) {
  const { field } = CHART_META[chartType];
  let min = Infinity;
  let max = -Infinity;

  const counts = series.map(s => {
    const totals: Record<string, number> = {};
    for (const day of s.daily) {
      const time = dateTime(day.date);
      if (Number.isNaN(time)) continue;
      min = Math.min(min, time);
      max = Math.max(max, time);
      const key = toKey(time, view);
      totals[key] = (totals[key] || 0) + day[field];
    }
    return totals;
  });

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

  return { keys, values: counts.map(totals => keys.map(k => totals[k] || 0)) };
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
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.restore();
  },
};

// On narrow charts, label only Jan, Apr, Jul and Oct so the labels don't overlap.
const QUARTER_MONTHS = ['01', '04', '07', '10'];
const aspectRatioFor = (width: number) => (width < NARROW_WIDTH ? 1.1 : 2);

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export default function ChartModal({ series, chartType, onClose }: ChartModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [view, setView] = useState<View>('days');

  const comparing = series.length > 1;
  const { label, color } = CHART_META[chartType];
  const title = `${label} by ${view === 'days' ? 'Day' : 'Month'}`;
  const description = comparing
    ? `Line chart of ${label.toLowerCase()} by ${view === 'days' ? 'day' : 'month'}, comparing ${series.map(s => s.name).join(' and ')}.`
    : `Line chart of ${label.toLowerCase()} by ${view === 'days' ? 'day' : 'month'} for ${series[0]?.name ?? 'the selected hotel'}.`;

  const { keys, values } = useMemo(() => buildSeries(series, chartType, view), [series, chartType, view]);

  // Keyboard behaviour of a dialog: focus moves in on open and back on close,
  // Esc closes, and Tab stays inside. While the guided tour is open it keeps
  // the focus and handles Esc, so pressing Enter moves the tour along instead
  // of closing the chart.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    if (!document.querySelector('.tour-card')) closeRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.tour-card')) return;
      if (e.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !contentRef.current) return;
      const focusable = Array.from(contentRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previouslyFocused?.focus?.();
    };
  }, []);

  useEffect(() => {
    if (!canvasRef.current) return;

    const initialWidth = canvasRef.current.parentElement?.clientWidth ?? 800;

    const chart = new Chart(canvasRef.current, {
      type: 'line',
      data: {
        labels: keys,
        datasets: series.map((s, i) => {
          const lineColor = comparing ? (HOTEL_COLORS[s.name] ?? FALLBACK_COLORS[i % FALLBACK_COLORS.length]) : color;
          return {
            label: comparing ? s.name : label,
            data: values[i],
            borderColor: lineColor,
            backgroundColor: lineColor + (comparing ? '22' : '33'),
            pointRadius: view === 'days' ? 0 : 4,
            pointHoverRadius: 4,
            borderWidth: view === 'days' ? 1 : 2,
            tension: 0,
            // One shaded area reads well; two overlapping ones turn muddy.
            fill: !comparing,
          };
        }),
      },
      options: {
        responsive: true,
        // Taller on phones so the line isn't squashed flat.
        aspectRatio: aspectRatioFor(initialWidth),
        onResize: (c, size) => {
          const ratio = aspectRatioFor(size.width);
          if (c.options.aspectRatio !== ratio) {
            c.options.aspectRatio = ratio;
            c.resize();
          }
        },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            display: comparing,
            labels: { color: '#cbd5e1', boxWidth: 12, boxHeight: 12, font: { family: MONO_FONT } },
          },
          title: { display: true, text: title, font: { size: initialWidth < NARROW_WIDTH ? 14 : 16 } },
          tooltip: {
            displayColors: comparing,
            backgroundColor: '#0f172a',
            borderColor: '#334155',
            borderWidth: 1,
            titleColor: '#e2e8f0',
            bodyColor: '#e2e8f0',
            titleFont: { family: MONO_FONT, size: 13, weight: 'normal' },
            bodyFont: { family: MONO_FONT, size: 13 },
            padding: { x: 12, y: 8 },
            cornerRadius: 8,
            bodySpacing: 6,
            titleMarginBottom: 6,
            caretSize: 0,
            callbacks: {
              title: items => formatKey(keys[items[0].dataIndex], view),
              label: item => `${item.dataset.label}: ${(item.parsed.y ?? 0).toLocaleString()}`,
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
  }, [keys, values, series, comparing, label, color, title, view]);

  return (
    <div className='modal-overlay' onClick={onClose}>
      <div
        ref={contentRef}
        className='modal-content'
        role='dialog'
        aria-modal='true'
        aria-label={title}
        onClick={e => e.stopPropagation()}
        style={{ position: 'relative' }}
      >
        <button ref={closeRef} className='modal-close' onClick={onClose} aria-label='Close chart' data-tour='chart-close'>✕</button>
        <div className='toggle-container' data-tour='chart-toggle' role='group' aria-label='Chart period'>
          <button
            className={`toggle-btn ${view === 'days' ? 'toggle-active' : ''}`}
            aria-pressed={view === 'days'}
            onClick={() => setView('days')}
          >
            Days
          </button>
          <button
            className={`toggle-btn ${view === 'months' ? 'toggle-active' : ''}`}
            aria-pressed={view === 'months'}
            onClick={() => setView('months')}
          >
            Months
          </button>
        </div>
        <canvas ref={canvasRef} data-tour='chart' role='img' aria-label={description} />
      </div>
    </div>
  );
}
