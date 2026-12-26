// Runs the real Express app and the real SQL against PGlite, an in-process
// Postgres. Only the network connection to the database is replaced.
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { PGlite } = require('@electric-sql/pglite');

const db = new PGlite();
let queryCount = 0;
let failQueries = false;

Pool.prototype.query = async (sql, params) => {
  queryCount++;
  if (failQueries) throw new Error('simulated database failure');
  return db.query(sql, params);
};

const { app, pool, summaryCache } = require('../server');

let server;
let base;

const booking = {
  hotel: 'City Hotel', is_canceled: 0, adr: 100, week: 2, weekend: 0, lead: 10, repeat: 0,
  reserved: 'A', assigned: 'A', channel: 'Direct', country: 'PRT', requests: 0, parking: 0,
  year: 2016, month: 'July', day: 1,
};

async function insert(overrides) {
  const b = { ...booking, ...overrides };
  await db.query(
    `INSERT INTO "hotelData" VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,
      'Private Person','private@example.com','555-0100','4111-secret')`,
    [b.hotel, b.is_canceled, b.adr, b.week, b.weekend, b.lead, b.repeat, b.reserved, b.assigned,
      b.channel, b.country, b.requests, b.parking, b.year, b.month, b.day],
  );
}

const getSummary = async (hotel = 'City Hotel') => {
  const res = await fetch(`${base}/api/hotelSummary?hotel=${encodeURIComponent(hotel)}`);
  return { res, body: await res.json() };
};

before(async () => {
  await db.exec(`CREATE TABLE "hotelData" (
    hotel text, is_canceled int, adr numeric, stays_in_week_nights int, stays_in_weekend_nights int,
    lead_time int, is_repeated_guest int, reserved_room_type text, assigned_room_type text,
    distribution_channel text, country text, total_of_special_requests int,
    required_car_parking_spaces int, arrival_date_year int, arrival_date_month text,
    arrival_date_day_of_month int, name text, email text, "phone-number" text, credit_card text)`);
  await new Promise(resolve => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(async () => {
  await db.exec('DELETE FROM "hotelData"');
  summaryCache.clear();
  queryCount = 0;
  failQueries = false;
});

after(async () => {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await db.close();
});

test('counts bookings, cancellations, repeat guests and room mismatches for one hotel only', async () => {
  await insert({});
  await insert({ is_canceled: 1 });
  await insert({ repeat: 1, assigned: 'B' });
  await insert({ hotel: 'Resort Hotel' });

  const { body } = await getSummary();
  assert.equal(body.hotel, 'City Hotel');
  assert.equal(body.totalBookings, 3);
  assert.equal(body.canceledBookings, 1);
  assert.equal(body.completedStays, 2);
  assert.equal(body.repeatGuests, 1);
  assert.equal(body.roomMismatches, 1);
});

test('revenue is rate times nights and leaves out canceled bookings', async () => {
  await insert({ adr: 100, week: 2, weekend: 1 });
  await insert({ adr: 50, week: 1 });
  await insert({ adr: 999, week: 9, is_canceled: 1 });

  assert.equal((await getSummary()).body.totalRevenue, 350);
});

test('average daily rate is revenue divided by nights sold', async () => {
  await insert({ adr: 200, week: 1 });
  await insert({ adr: 100, week: 9 });
  await insert({ adr: 999, week: 5, is_canceled: 1 });

  assert.equal((await getSummary()).body.avgADR, 110); // 1100 over 10 nights
});

test('averages cover every booking', async () => {
  await insert({ lead: 10, requests: 1, parking: 1 });
  await insert({ lead: 30, requests: 2, parking: 0, is_canceled: 1 });

  const { body } = await getSummary();
  assert.equal(body.avgLeadTime, 20);
  assert.equal(body.avgSpecialRequests, 1.5);
  assert.equal(body.avgParkingSpaces, 0.5);
});

test('returns the top channel and the top three countries, breaking ties by name', async () => {
  for (const country of ['PRT', 'PRT', 'PRT', 'GBR', 'GBR', 'FRA', 'DEU']) {
    await insert({ country, channel: country === 'PRT' ? 'Direct' : 'TA/TO' });
  }
  const { body } = await getSummary();
  assert.deepEqual(body.topChannel, { name: 'TA/TO', count: 4 });
  assert.deepEqual(body.topCountries, [
    { name: 'PRT', count: 3 }, { name: 'GBR', count: 2 }, { name: 'DEU', count: 1 },
  ]);
});

test('daily counts are grouped by date, zero-padded and in calendar order', async () => {
  await insert({ year: 2016, month: 'October', day: 12 });
  await insert({ year: 2016, month: 'February', day: 3, is_canceled: 1 });
  await insert({ year: 2016, month: 'February', day: 3, assigned: 'C' });
  await insert({ year: 2015, month: 'December', day: 31 });

  assert.deepEqual((await getSummary()).body.daily, [
    { date: '2015-12-31', bookings: 1, cancellations: 0, mismatches: 0 },
    { date: '2016-02-03', bookings: 2, cancellations: 1, mismatches: 1 },
    { date: '2016-10-12', bookings: 1, cancellations: 0, mismatches: 0 },
  ]);
});

test('a hotel with no bookings returns zeros, not nulls', async () => {
  const { res, body } = await getSummary();
  assert.equal(res.status, 200);
  for (const key of ['totalBookings', 'totalRevenue', 'avgADR', 'avgLeadTime']) assert.equal(body[key], 0, key);
  assert.equal(body.topChannel, null);
  assert.deepEqual(body.topCountries, []);
  assert.deepEqual(body.daily, []);
});

test('a hotel with only zero-night stays has a rate of 0', async () => {
  await insert({ week: 0, weekend: 0, adr: 0 });
  assert.equal((await getSummary()).body.avgADR, 0);
});

test('never returns guest personal data', async () => {
  await insert({});
  const { body } = await getSummary();
  assert.doesNotMatch(JSON.stringify(body), /Private Person|private@example|555-0100|4111-secret/);
});

test('rejects unknown, missing and repeated hotel names without querying', async () => {
  for (const query of ['?hotel=Nope', '', '?hotel=City%20Hotel&hotel=Resort%20Hotel', "?hotel='%20OR%201=1"]) {
    const res = await fetch(`${base}/api/hotelSummary${query}`);
    assert.equal(res.status, 400, query);
  }
  assert.equal(queryCount, 0);
});

test('serves repeat requests from memory and lets browsers cache them', async () => {
  await insert({});
  const first = await getSummary();
  const queries = queryCount;
  const second = await getSummary();
  assert.equal(queryCount, queries);
  assert.deepEqual(second.body, first.body);
  assert.equal(first.res.headers.get('cache-control'), 'public, max-age=3600');
});

test('a database failure returns 500 without details, and the next request recovers', async t => {
  t.mock.method(console, 'error', () => {});
  await insert({});
  failQueries = true;
  const failed = await getSummary();
  assert.equal(failed.res.status, 500);
  assert.deepEqual(failed.body, { error: 'Database error' });
  assert.equal(failed.res.headers.get('cache-control'), null);

  failQueries = false;
  assert.equal((await getSummary()).body.totalBookings, 1);
});

test('a dropped idle database connection does not crash the server', t => {
  t.mock.method(console, 'error', () => {});
  assert.doesNotThrow(() => pool.emit('error', new Error('terminating connection')));
});

test('the health check answers without touching the database', async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });
  assert.equal(queryCount, 0);
});

test('the raw bookings endpoint is gone', async () => {
  assert.equal((await fetch(`${base}/api/getHotelData`)).status, 404);
});
