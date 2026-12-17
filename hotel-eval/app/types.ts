// Response of GET /api/hotelSummary?hotel=<name>: every figure the dashboard
// shows for one hotel, calculated on the server.

export interface NameCount {
  name: string;
  count: number;
}

/** Bookings arriving on one date (YYYY-MM-DD). Dates with no bookings are omitted. */
export interface DailyCount {
  date: string;
  bookings: number;
  cancellations: number;
  mismatches: number;
}

export interface HotelSummary {
  hotel: string;
  totalBookings: number;
  canceledBookings: number;
  /** Bookings that weren't canceled. Revenue and ADR are based on these. */
  completedStays: number;
  totalRevenue: number;
  avgADR: number;
  avgLeadTime: number;
  repeatGuests: number;
  roomMismatches: number;
  avgSpecialRequests: number;
  avgParkingSpaces: number;
  topChannel: NameCount | null;
  topCountries: NameCount[];
  daily: DailyCount[];
}
