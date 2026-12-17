// Shape of a booking row as returned by GET /api/getHotelData.
// Only the columns the dashboard uses; guest personal data is never sent.
export interface Hotel {
  hotel: string;
  is_canceled: number;
  adr: number;
  stays_in_week_nights: number;
  stays_in_weekend_nights: number;
  lead_time: number;
  is_repeated_guest: number;
  reserved_room_type: string;
  assigned_room_type: string;
  distribution_channel: string;
  country: string;
  total_of_special_requests: number;
  required_car_parking_spaces: number;
  arrival_date_year: number;
  arrival_date_month: string;
  arrival_date_day_of_month: number;
}
