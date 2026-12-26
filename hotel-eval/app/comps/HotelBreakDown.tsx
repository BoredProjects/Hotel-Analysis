'use client'

import { HotelSummary } from '../types'
import { useId, useMemo, useState, type ReactNode } from 'react'
import ChartModal, { HOTEL_COLORS, type ChartType } from './ChartModal'

interface HotelBreakdownProps {
  /** One summary shows that hotel; two or more show them side by side. */
  summaries: HotelSummary[];
}

const TOOLTIP_HALF_WIDTH = 100; // .tooltip is 200px wide
const percent = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

const descriptions: Record<string, string> = {
  'Hotel': 'The name of the hotel property.',
  'Total Bookings': 'The total number of booking records for this hotel, including both canceled and completed stays.',
  'Cancellations': 'The number of bookings that were canceled, along with the cancellation rate as a percentage of total bookings.',
  'Total Revenue': 'Estimated total revenue calculated by multiplying each booking\'s average daily rate by the number of nights stayed. Excludes canceled bookings.',
  'Avg Daily Rate': 'The average amount earned per night sold: Total Revenue divided by the number of nights stayed. Excludes canceled bookings.',
  'Avg Lead Time': 'The average number of days between when a booking was made and the actual arrival date. Higher values suggest guests plan further in advance.',
  'Repeat Guest Rate': 'The percentage of bookings made by guests who have stayed at this hotel before. A higher rate indicates stronger customer loyalty.',
  'Room Mismatch Rate': 'The percentage of bookings where the assigned room type differed from the reserved room type. Can indicate overbooking or upgrades.',
  'Top Channel': 'The most commonly used distribution channel through which bookings were made, such as direct, travel agent, or corporate.',
  'Top Countries': 'The top 3 countries of origin for guests, along with the number of bookings from each.',
  'Avg Special Requests': 'The average number of special requests made per booking, such as room preferences or dietary needs.',
  'Avg Parking Spaces': 'The average number of car parking spaces requested per booking.',
};

const chartMap: Record<string, ChartType> = {
  'Total Bookings': 'bookings',
  'Cancellations': 'cancellations',
  'Room Mismatch Rate': 'mismatch',
};

const tourIds: Record<string, string> = {
  'Total Bookings': 'metric-bookings',
  'Total Revenue': 'metric-revenue',
};

interface Figure {
  label: string;
  value: string;
  valueClass?: string;
}

/** Formats a hotel's summary into the figures shown on the cards, in display order. */
export function figuresFor(s: HotelSummary): Figure[] {
  const cancellationRate = percent(s.canceledBookings, s.totalBookings);
  const mismatchRate = percent(s.roomMismatches, s.totalBookings);

  return [
    { label: 'Hotel', value: s.hotel },
    { label: 'Total Bookings', value: s.totalBookings.toLocaleString(), valueClass: 'highlight-blue' },
    {
      label: 'Cancellations',
      value: `${s.canceledBookings.toLocaleString()} (${cancellationRate.toFixed(1)}%)`,
      valueClass: cancellationRate > 35 ? 'highlight-red' : cancellationRate > 20 ? '' : 'highlight-green',
    },
    { label: 'Total Revenue', value: `$${Number(s.totalRevenue.toFixed(2)).toLocaleString()}`, valueClass: 'highlight-green' },
    { label: 'Avg Daily Rate', value: `$${s.avgADR.toFixed(2)}` },
    { label: 'Avg Lead Time', value: `${s.avgLeadTime.toFixed(0)} days` },
    { label: 'Repeat Guest Rate', value: `${percent(s.repeatGuests, s.totalBookings).toFixed(1)}%` },
    {
      label: 'Room Mismatch Rate',
      value: `${mismatchRate.toFixed(1)}%`,
      valueClass: mismatchRate > 25 ? 'highlight-red' : '',
    },
    { label: 'Top Channel', value: s.topChannel ? `${s.topChannel.name} (${s.topChannel.count})` : '—' },
    { label: 'Top Countries', value: s.topCountries.map(c => `${c.name} (${c.count})`).join(', ') || '—' },
    { label: 'Avg Special Requests', value: s.avgSpecialRequests.toFixed(1) },
    { label: 'Avg Parking Spaces', value: s.avgParkingSpaces.toFixed(2) },
  ];
}

interface BreakdownItemProps {
  label: string;
  /** Opens this figure's chart. Cards with one are keyboard-focusable buttons. */
  onOpenChart?: () => void;
  /** Marker the guided tour uses to find this card. */
  tourId?: string;
  children: ReactNode;
}

function BreakdownItem({ label, onOpenChart, tourId, children }: BreakdownItemProps) {
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);
  const descriptionId = useId();
  const description = descriptions[label];
  const hasChart = !!onOpenChart;

  // Shown on hover, and on focus for keyboard users.
  const showTooltip = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    // Keep the description on screen when the card is near a window edge (e.g. on phones).
    const centerX = rect.left + rect.width / 2;
    const minX = TOOLTIP_HALF_WIDTH + 8;
    const maxX = window.innerWidth - TOOLTIP_HALF_WIDTH - 8;
    setTooltipPos({
      x: Math.min(Math.max(centerX, minX), Math.max(minX, maxX)),
      y: rect.top - 8,
    });
  };

  const buttonProps = hasChart
    ? {
        role: 'button',
        tabIndex: 0,
        'aria-describedby': description ? descriptionId : undefined,
        onClick: onOpenChart,
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenChart();
          }
        },
        onFocus: (e: React.FocusEvent<HTMLDivElement>) => {
          // Closing a chart returns focus here. For mouse users that shouldn't
          // bring the description back, as nothing would then hide it.
          if (e.currentTarget.matches(':focus-visible')) showTooltip(e.currentTarget);
        },
        onBlur: () => setTooltipPos(null),
      }
    : {};

  return (
    <div
      className={`breakdown-item ${hasChart ? 'breakdown-item-clickable' : ''}`}
      data-tour={tourId}
      onMouseEnter={e => showTooltip(e.currentTarget)}
      onMouseLeave={() => setTooltipPos(null)}
      {...buttonProps}
    >
      <span className='breakdown-label'>
        {label}
        {hasChart && (
          <>
            <span className='chart-indicator' aria-hidden='true'>📊</span>
            <span className='sr-only'>, opens a chart</span>
          </>
        )}
      </span>
      {children}

      {/* Screen readers get the description from here; the visual tooltip is hidden from them.
          On buttons it is linked with aria-describedby and kept out of the button's name. */}
      {description && (
        <span id={descriptionId} className='sr-only' aria-hidden={hasChart ? 'true' : undefined}>
          {description}
        </span>
      )}

      {tooltipPos && description && (
        <div
          className='tooltip'
          aria-hidden='true'
          style={{
            left: tooltipPos.x,
            top: tooltipPos.y,
            transform: 'translate(-50%, -100%)',
          }}
        >
          {description}
        </div>
      )}
    </div>
  );
}

export default function HotelBreakdown({ summaries }: HotelBreakdownProps) {
  const [activeChart, setActiveChart] = useState<ChartType | null>(null);
  const series = useMemo(() => summaries.map(s => ({ name: s.hotel, daily: s.daily })), [summaries]);

  if (summaries.length === 0 || summaries.every(s => s.totalBookings === 0)) {
    return <p className='placeholder-text'>No data available</p>;
  }

  const comparing = summaries.length > 1;
  const figureSets = summaries.map(figuresFor);
  // The Hotel card is redundant when each value is already labelled with its hotel.
  const figures = figureSets[0].filter(f => !(comparing && f.label === 'Hotel'));

  return (
    <>
      <div className='breakdown-grid'>
        {figures.map(figure => {
          const chart = chartMap[figure.label];
          return (
            <BreakdownItem
              key={figure.label}
              label={figure.label}
              onOpenChart={chart ? () => setActiveChart(chart) : undefined}
              tourId={tourIds[figure.label]}
            >
              {comparing ? (
                <div className='compare-values'>
                  {summaries.map((s, i) => {
                    const f = figureSets[i].find(x => x.label === figure.label)!;
                    return (
                      <div key={s.hotel} className='compare-row'>
                        <span className='compare-name'>
                          <span className='compare-swatch' style={{ background: HOTEL_COLORS[s.hotel] }} aria-hidden='true' />
                          {s.hotel}
                        </span>
                        <span className={`breakdown-value ${f.valueClass || ''}`}>{f.value}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <span className={`breakdown-value ${figure.valueClass || ''}`}>{figure.value}</span>
              )}
            </BreakdownItem>
          );
        })}
      </div>

      {activeChart && (
        <ChartModal
          series={series}
          chartType={activeChart}
          onClose={() => setActiveChart(null)}
        />
      )}
    </>
  );
}
