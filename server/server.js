const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT,
});

const HOTEL_TYPES = ['City Hotel', 'Resort Hotel'];

// Only the columns the dashboard uses. Guest personal data (name, email,
// phone-number, credit_card) is deliberately never sent to the client.
// adr is cast to float8 so pg returns a JS number even if the column is NUMERIC.
const COLUMNS = `
  hotel,
  is_canceled,
  adr::float8 AS adr,
  stays_in_week_nights,
  stays_in_weekend_nights,
  lead_time,
  is_repeated_guest,
  reserved_room_type,
  assigned_room_type,
  distribution_channel,
  country,
  total_of_special_requests,
  required_car_parking_spaces,
  arrival_date_year,
  arrival_date_month,
  arrival_date_day_of_month
`;

app.get('/api/getHotelData', async (req, res) => {
  const { hotel } = req.query;

  if (hotel !== undefined && !HOTEL_TYPES.includes(hotel)) {
    return res.status(400).json({ error: `Unknown hotel. Expected one of: ${HOTEL_TYPES.join(', ')}` });
  }

  try {
    const result = hotel
      ? await pool.query(`SELECT ${COLUMNS} FROM "hotelData" WHERE hotel = $1`, [hotel])
      : await pool.query(`SELECT ${COLUMNS} FROM "hotelData"`);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error' });
  }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
