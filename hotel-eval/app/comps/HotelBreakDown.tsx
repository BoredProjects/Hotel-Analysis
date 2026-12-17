'use client'

import { Hotel } from '../types'
import { useState } from 'react'
import ChartModal, { type ChartType } from './ChartModal'

interface HotelBreakdownProps {
  selected: Hotel[];
  hotelName: string;
}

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
    setTooltipPos({
      x: rect.left + rect.width / 2,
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

export default function HotelBreakdown({ selected, hotelName }: HotelBreakdownProps) {
  const [activeChart, setActiveChart] = useState<ChartType | null>(null);

  if (!selected || selected.length === 0) return <p className='placeholder-text'>No data available</p>;

  const totalBookings = selected.length;
  const canceledBookings = selected.filter(h => h.is_canceled === 1).length;
  const cancellationRate = ((canceledBookings / totalBookings) * 100).toFixed(1);

  // Revenue and ADR both cover only stays that actually happened.
  const completedStays = selected.filter(h => h.is_canceled === 0);
  const avgADR = completedStays.length > 0
    ? (completedStays.reduce((sum, h) => sum + h.adr, 0) / completedStays.length).toFixed(2)
    : '0.00';

  const totalRevenue = completedStays
    .reduce((sum, h) => {
      const nights = h.stays_in_week_nights + h.stays_in_weekend_nights;
      return sum + h.adr * nights;
    }, 0).toFixed(2);

  const avgLeadTime = (selected.reduce((sum, h) => sum + h.lead_time, 0) / totalBookings).toFixed(0);
  const repeatGuests = selected.filter(h => h.is_repeated_guest === 1).length;
  const repeatGuestRate = ((repeatGuests / totalBookings) * 100).toFixed(1);
  const roomMismatches = selected.filter(h => h.reserved_room_type !== h.assigned_room_type).length;
  const roomUpgradeRate = ((roomMismatches / totalBookings) * 100).toFixed(1);

  const channelCounts = selected.reduce((acc, h) => {
    acc[h.distribution_channel] = (acc[h.distribution_channel] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);
  const topChannel = Object.entries(channelCounts).sort((a, b) => b[1] - a[1])[0];

  const countryCounts = selected.reduce((acc, h) => {
    acc[h.country] = (acc[h.country] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);
  const topCountries = Object.entries(countryCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([country, count]) => `${country} (${count})`)
    .join(', ');

  const avgSpecialRequests = (selected.reduce((sum, h) => sum + h.total_of_special_requests, 0) / totalBookings).toFixed(1);
  const avgParkingSpaces = (selected.reduce((sum, h) => sum + h.required_car_parking_spaces, 0) / totalBookings).toFixed(2);

  const cancellationNum = parseFloat(cancellationRate);
  const cancellationColor = cancellationNum > 35 ? 'highlight-red' : cancellationNum > 20 ? '' : 'highlight-green';

  const mismatchNum = parseFloat(roomUpgradeRate);
  const mismatchColor = mismatchNum > 25 ? 'highlight-red' : '';

  return (
    <>
      <div className='breakdown-grid'>
        <BreakdownItem label='Hotel' value={hotelName} />
        <BreakdownItem label='Total Bookings' value={totalBookings.toLocaleString()} valueClass='highlight-blue' onClick={() => setActiveChart('bookings')} tourId='metric-bookings' />
        <BreakdownItem label='Cancellations' value={`${canceledBookings.toLocaleString()} (${cancellationRate}%)`} valueClass={cancellationColor} onClick={() => setActiveChart('cancellations')} />
        <BreakdownItem label='Total Revenue' value={`$${Number(totalRevenue).toLocaleString()}`} valueClass='highlight-green' tourId='metric-revenue' />
        <BreakdownItem label='Avg Daily Rate' value={`$${avgADR}`} />
        <BreakdownItem label='Avg Lead Time' value={`${avgLeadTime} days`} />
        <BreakdownItem label='Repeat Guest Rate' value={`${repeatGuestRate}%`} />
        <BreakdownItem label='Room Mismatch Rate' value={`${roomUpgradeRate}%`} valueClass={mismatchColor} onClick={() => setActiveChart('mismatch')} />
        <BreakdownItem label='Top Channel' value={`${topChannel[0]} (${topChannel[1]})`} />
        <BreakdownItem label='Top Countries' value={topCountries} />
        <BreakdownItem label='Avg Special Requests' value={avgSpecialRequests} />
        <BreakdownItem label='Avg Parking Spaces' value={avgParkingSpaces} />
      </div>

      {activeChart && (
        <ChartModal
          selected={selected}
          chartType={activeChart}
          onClose={() => setActiveChart(null)}
        />
      )}
    </>
  );
}