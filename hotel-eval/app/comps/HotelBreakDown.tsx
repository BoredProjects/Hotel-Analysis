'use client'

import { HotelSummary } from '../types'
import { useState } from 'react'
import ChartModal, { type ChartType } from './ChartModal'

interface HotelBreakdownProps {
  summary: HotelSummary;
}

const TOOLTIP_HALF_WIDTH = 100; // .tooltip is 200px wide
const percent = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

const descriptions: Record<string, string> = {
  'Hotel': 'The name of the hotel property.',
  'Total Bookings': 'The total number of booking records for this hotel, including both canceled and completed stays.',
  'Cancellations': 'The number of bookings that were canceled, along with the cancellation rate as a percentage of total bookings.',
  'Total Revenue': 'Estimated total revenue calculated by multiplying each booking\'s average daily rate by the number of nights stayed. Excludes canceled bookings.',
  'Avg Daily Rate': 'The average amount charged per night across non-canceled bookings (the same bookings counted in Total Revenue). Known in the dataset as ADR.',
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

interface BreakdownItemProps {
  label: string;
  value: string | number;
  valueClass?: string;
  onClick?: () => void;
  /** Marker the guided tour uses to find this card. */
  tourId?: string;
}

function BreakdownItem({ label, value, valueClass, onClick, tourId }: BreakdownItemProps) {
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);
  const hasChart = !!chartMap[label];

  const handleMouseEnter = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    // Keep the description on screen when the card is near a window edge (e.g. on phones).
    const centerX = rect.left + rect.width / 2;
    const minX = TOOLTIP_HALF_WIDTH + 8;
    const maxX = window.innerWidth - TOOLTIP_HALF_WIDTH - 8;
    setTooltipPos({
      x: Math.min(Math.max(centerX, minX), Math.max(minX, maxX)),
      y: rect.top - 8,
    });
  };

  return (
    <div
      className={`breakdown-item ${hasChart ? 'breakdown-item-clickable' : ''}`}
      data-tour={tourId}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={() => setTooltipPos(null)}
      onClick={hasChart ? onClick : undefined}
    >
      <span className='breakdown-label'>
        {label} {hasChart && <span className='chart-indicator'>📊</span>}
      </span>
      <span className={`breakdown-value ${valueClass || ''}`}>{value}</span>
      {tooltipPos && descriptions[label] && (
        <div
          className='tooltip'
          style={{
            left: tooltipPos.x,
            top: tooltipPos.y,
            transform: 'translate(-50%, -100%)',
          }}
        >
          {descriptions[label]}
        </div>
      )}
    </div>
  );
}

export default function HotelBreakdown({ summary }: HotelBreakdownProps) {
  const [activeChart, setActiveChart] = useState<ChartType | null>(null);

  if (summary.totalBookings === 0) return <p className='placeholder-text'>No data available</p>;

  // All figures are calculated on the server; this component only formats them.
  const cancellationNum = percent(summary.canceledBookings, summary.totalBookings);
  const cancellationRate = cancellationNum.toFixed(1);
  const repeatGuestRate = percent(summary.repeatGuests, summary.totalBookings).toFixed(1);
  const mismatchNum = percent(summary.roomMismatches, summary.totalBookings);
  const roomUpgradeRate = mismatchNum.toFixed(1);

  const totalRevenue = Number(summary.totalRevenue.toFixed(2)).toLocaleString();
  const avgADR = summary.avgADR.toFixed(2);
  const avgLeadTime = summary.avgLeadTime.toFixed(0);
  const avgSpecialRequests = summary.avgSpecialRequests.toFixed(1);
  const avgParkingSpaces = summary.avgParkingSpaces.toFixed(2);

  const topChannel = summary.topChannel ? `${summary.topChannel.name} (${summary.topChannel.count})` : '—';
  const topCountries = summary.topCountries.map(c => `${c.name} (${c.count})`).join(', ') || '—';

  const cancellationColor = cancellationNum > 35 ? 'highlight-red' : cancellationNum > 20 ? '' : 'highlight-green';
  const mismatchColor = mismatchNum > 25 ? 'highlight-red' : '';

  return (
    <>
      <div className='breakdown-grid'>
        <BreakdownItem label='Hotel' value={summary.hotel} />
        <BreakdownItem label='Total Bookings' value={summary.totalBookings.toLocaleString()} valueClass='highlight-blue' onClick={() => setActiveChart('bookings')} tourId='metric-bookings' />
        <BreakdownItem label='Cancellations' value={`${summary.canceledBookings.toLocaleString()} (${cancellationRate}%)`} valueClass={cancellationColor} onClick={() => setActiveChart('cancellations')} />
        <BreakdownItem label='Total Revenue' value={`$${totalRevenue}`} valueClass='highlight-green' tourId='metric-revenue' />
        <BreakdownItem label='Avg Daily Rate' value={`$${avgADR}`} />
        <BreakdownItem label='Avg Lead Time' value={`${avgLeadTime} days`} />
        <BreakdownItem label='Repeat Guest Rate' value={`${repeatGuestRate}%`} />
        <BreakdownItem label='Room Mismatch Rate' value={`${roomUpgradeRate}%`} valueClass={mismatchColor} onClick={() => setActiveChart('mismatch')} />
        <BreakdownItem label='Top Channel' value={topChannel} />
        <BreakdownItem label='Top Countries' value={topCountries} />
        <BreakdownItem label='Avg Special Requests' value={avgSpecialRequests} />
        <BreakdownItem label='Avg Parking Spaces' value={avgParkingSpaces} />
      </div>

      {activeChart && (
        <ChartModal
          daily={summary.daily}
          chartType={activeChart}
          onClose={() => setActiveChart(null)}
        />
      )}
    </>
  );
}