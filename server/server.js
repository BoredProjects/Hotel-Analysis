const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

require('dotenv').config();

const app = express();
app.use(cors());

const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT,
  connectionTimeoutMillis: 5000,  // fail fast if DB unreachable
  idleTimeoutMillis: 30000,       // release idle connections after 30s
  max: 10,                        // max pool size
});

// pg reports a dropped idle connection (e.g. a database restart) as an 'error'
// event on the pool. Without a listener, Node would exit. The pool discards the
// connection and opens a new one when it's next needed.
pool.on('error', err => console.error('Idle database connection lost:', err.message));

// Health check — Railway and uptime monitors can ping this to keep the
// server warm and avoid cold-start delays on the main endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

const HOTEL_TYPES = ['City Hotel', 'Resort Hotel'];

// ---------- Summary endpoint ----------
// Everything the dashboard shows for one hotel, calculated in SQL: the headline
// figures plus per-day counts for the charts. Only totals leave the server;
// individual bookings never do.
// ADR is the industry definition: revenue divided by nights sold.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const SUMMARY_SQL = `
  SELECT
    COUNT(*)::int                                                AS total_bookings,
    COUNT(*) FILTER (WHERE is_canceled = 1)::int                 AS canceled_bookings,
    COUNT(*) FILTER (WHERE is_canceled = 0)::int                 AS completed_stays,
    COALESCE(SUM(adr::float8 * (stays_in_week_nights + stays_in_weekend_nights))
             FILTER (WHERE is_canceled = 0), 0)::float8          AS total_revenue,
    COALESCE(SUM(adr::float8 * (stays_in_week_nights + stays_in_weekend_nights))
               FILTER (WHERE is_canceled = 0)
             / NULLIF(SUM(stays_in_week_nights + stays_in_weekend_nights)
               FILTER (WHERE is_canceled = 0), 0), 0)::float8    AS avg_adr,
    COALESCE(AVG(lead_time), 0)::float8                          AS avg_lead_time,
    COUNT(*) FILTER (WHERE is_repeated_guest = 1)::int           AS repeat_guests,
    COUNT(*) FILTER (WHERE reserved_room_type IS DISTINCT FROM assigned_room_type)::int AS room_mismatches,
    COALESCE(AVG(total_of_special_requests), 0)::float8          AS avg_special_requests,
    COALESCE(AVG(required_car_parking_spaces), 0)::float8        AS avg_parking_spaces
  FROM "hotelData"
  WHERE hotel = $1
`;

const TOP_SQL = (column, limit) => `
  SELECT ${column} AS name, COUNT(*)::int AS count
  FROM "hotelData"
  WHERE hotel = $1
  GROUP BY ${column}
  ORDER BY count DESC, name
  LIMIT ${limit}
`;

const DAILY_SQL = `
  SELECT
    arrival_date_year         AS year,
    arrival_date_month        AS month,
    arrival_date_day_of_month AS day,
    COUNT(*)::int                                AS bookings,
    COUNT(*) FILTER (WHERE is_canceled = 1)::int AS cancellations,
    COUNT(*) FILTER (WHERE reserved_room_type IS DISTINCT FROM assigned_room_type)::int AS mismatches
  FROM "hotelData"
  WHERE hotel = $1
  GROUP BY arrival_date_year, arrival_date_month, arrival_date_day_of_month
`;

async function buildSummary(hotel) {
  const [summary, channels, countries, daily] = await Promise.all([
    pool.query(SUMMARY_SQL, [hotel]),
    pool.query(TOP_SQL('distribution_channel', 1), [hotel]),
    pool.query(TOP_SQL('country', 3), [hotel]),
    pool.query(DAILY_SQL, [hotel]),
  ]);

  const s = summary.rows[0];
  const pad = n => String(n).padStart(2, '0');

  return {
    hotel,
    totalBookings: s.total_bookings,
    canceledBookings: s.canceled_bookings,
    completedStays: s.completed_stays,
    totalRevenue: s.total_revenue,
    avgADR: s.avg_adr,
    avgLeadTime: s.avg_lead_time,
    repeatGuests: s.repeat_guests,
    roomMismatches: s.room_mismatches,
    avgSpecialRequests: s.avg_special_requests,
    avgParkingSpaces: s.avg_parking_spaces,
    topChannel: channels.rows[0] ?? null,
    topCountries: countries.rows,
    // One entry per arrival date that has bookings, as 'YYYY-MM-DD', sorted.
    daily: daily.rows
      .filter(r => MONTHS.includes(r.month))
      .map(r => ({
        date: `${Number(r.year)}-${pad(MONTHS.indexOf(r.month) + 1)}-${pad(Number(r.day))}`,
        bookings: r.bookings,
        cancellations: r.cancellations,
        mismatches: r.mismatches,
      }))
      .sort((a, b) => (a.date < b.date ? -1 : 1)),
  };
}

// The booking data doesn't change, so keep each summary in memory for an hour.
const CACHE_TTL_MS = 60 * 60 * 1000;
const summaryCache = new Map(); // hotel -> { expires, promise }

function getSummary(hotel) {
  const cached = summaryCache.get(hotel);
  if (cached && cached.expires > Date.now()) return cached.promise;

  const promise = buildSummary(hotel);
  summaryCache.set(hotel, { expires: Date.now() + CACHE_TTL_MS, promise });
  // Don't keep a failed query cached.
  promise.catch(() => summaryCache.delete(hotel));
  return promise;
}

app.get('/api/hotelSummary', async (req, res) => {
  const { hotel } = req.query;
  if (!HOTEL_TYPES.includes(hotel)) {
    return res.status(400).json({ error: `Unknown hotel. Expected one of: ${HOTEL_TYPES.join(', ')}` });
  }

  try {
    const summary = await getSummary(hotel);
    res.set('Cache-Control', 'public, max-age=3600');
    res.json(summary);
  } catch (err) {
    console.error('Database error:', err);
    res.status(500).json({ error: 'Database error' });
  }
});

// Listen only when run directly, so tests can import the app without starting it.
if (require.main === module) {
  const PORT = process.env.PORT || 3001;
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    // Warm the cache so the first visitor doesn't wait for the queries.
    for (const hotel of HOTEL_TYPES) {
      getSummary(hotel).catch(err => console.error(`Couldn't preload summary for ${hotel}:`, err.message));
    }
  });
}

module.exports = { app, pool, summaryCache };
