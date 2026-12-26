import type { HotelSummary } from '../app/types';

export const summary = (overrides: Partial<HotelSummary> = {}): HotelSummary => ({
  hotel: 'City Hotel',
  totalBookings: 1000,
  canceledBookings: 400,
  completedStays: 600,
  totalRevenue: 1234567.891,
  avgADR: 105.746,
  avgLeadTime: 109.7,
  repeatGuests: 25,
  roomMismatches: 90,
  avgSpecialRequests: 0.55,
  avgParkingSpaces: 0.024,
  topChannel: { name: 'TA/TO', count: 800 },
  topCountries: [{ name: 'PRT', count: 500 }, { name: 'FRA', count: 100 }],
  daily: [
    { date: '2016-01-30', bookings: 5, cancellations: 2, mismatches: 1 },
    { date: '2016-02-02', bookings: 7, cancellations: 0, mismatches: 0 },
  ],
  ...overrides,
});

export const resort = summary({ hotel: 'Resort Hotel', totalBookings: 500, canceledBookings: 50 });
