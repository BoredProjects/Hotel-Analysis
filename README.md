# hotel-technical-analysis

Analytics dashboard for hotel booking data (City Hotel and Resort Hotel, 2015–2017).

- `server/`: Express API that reads bookings from PostgreSQL.
- `hotel-eval/`: Next.js dashboard that shows summary figures and charts for each property.

## Prerequisites

- Node.js 20+
- PostgreSQL with a `"hotelData"` table holding the hotel booking dataset (columns such as `hotel`, `is_canceled`, `adr`, `lead_time`, `arrival_date_year`, `arrival_date_month`, `arrival_date_day_of_month`, and so on).

## Running locally

1. Start the API:

   ```sh
   cd server
   cp .env.example .env   # then fill in your database credentials
   npm install
   npm run dev            # http://localhost:3001
   ```

2. Start the dashboard in a second terminal:

   ```sh
   cd hotel-eval
   npm install
   npm run dev            # http://localhost:3000
   ```

   The dashboard calls the API at `http://localhost:3001` by default. To use a different address, set `NEXT_PUBLIC_API_URL` (for example in `hotel-eval/.env.local`).

## API

- `GET /api/hotelSummary?hotel=<City Hotel|Resort Hotel>` is what the dashboard uses. It returns every figure for one property plus per-day counts for the charts, all calculated in SQL. The response is a few KB instead of every booking. The server keeps each summary in memory for an hour and loads both at startup, so the first visitor doesn't wait.
- `GET /api/getHotelData?hotel=<City Hotel|Resort Hotel>` returns the raw bookings for one property, or all bookings without `hotel`.

Neither endpoint ever returns guest personal data (name, email, phone number, card number).
