# hotel-technical-analysis

Analytics dashboard for hotel booking data (City Hotel and Resort Hotel, 2015–2017).

- `server/`: Express API that reads bookings from PostgreSQL.
- `hotel-eval/`: Next.js dashboard that shows summary figures and charts for each property.

## Prerequisites

- Node.js 20+
- PostgreSQL with a `"hotelData"` table holding the [hotel booking dataset](#data) (columns such as `hotel`, `is_canceled`, `adr`, `lead_time`, `arrival_date_year`, `arrival_date_month`, `arrival_date_day_of_month`, and so on).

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

## Tests

```sh
cd server && npm test       # API and SQL, run against an in-process Postgres (PGlite)
cd hotel-eval && npm test   # figures, charts, dashboard and guided tour
```

Neither suite needs a database or a running server.

## API

- `GET /api/hotelSummary?hotel=<City Hotel|Resort Hotel>` returns every figure for one property plus per-day counts for the charts, all calculated in SQL. The server keeps each summary in memory for an hour and loads both at startup, so the first visitor doesn't wait.
- `GET /api/health` returns `{"status":"ok"}` without touching the database.

Only totals are returned. Individual bookings never leave the server.

## Data

The bookings come from [Hotel Booking](https://www.kaggle.com/datasets/mojtaba142/hotel-booking) on Kaggle, shared by Mojtaba. The original source is Nuno Antonio, Ana de Almeida and Luis Nunes, [Hotel booking demand datasets](https://www.sciencedirect.com/science/article/pii/S2352340918315191), *Data in Brief*, volume 22, February 2019. The dashboard shows totals and averages calculated from it.

The data has no real guest details: they were removed before it was published. The Kaggle version adds name, email, phone and credit card columns that were artificially created. The API never returns them.

The dataset is not included in this repository.

## License

The code is available under the [MIT License](LICENSE), © 2026 BoredProjects / Dean Ramirez. The dataset belongs to its original authors and is not covered by this license.
