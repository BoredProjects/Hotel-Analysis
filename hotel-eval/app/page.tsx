'use client'

import './stylesheets/page.css'
import Tour from './comps/Tour'
import { useState, useRef, useEffect } from 'react'
import { HotelSummary } from './types'
import HotelBreakdown from './comps/HotelBreakDown'
import { ClipLoader } from 'react-spinners'

const HOTEL_TYPES = ['City Hotel', 'Resort Hotel'];
const COMPARE = 'compare';
const TOUR_SEEN_KEY = 'hotel-dashboard-tour-seen';
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
// The API can be slow on a cold start, so retry a few times before showing an error.
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 3000;

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function fetchHotel(hotelType: string): Promise<HotelSummary> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(`${API_URL}/api/hotelSummary?hotel=${encodeURIComponent(hotelType)}`);
      if (!res.ok) throw new Error(`Server responded with status ${res.status}`);
      return await res.json();
    } catch (err) {
      lastError = err;
      console.error(`Error fetching ${hotelType} (attempt ${attempt}/${MAX_ATTEMPTS}):`, err);
      if (attempt < MAX_ATTEMPTS) await wait(RETRY_DELAY_MS);
    }
  }
  throw lastError;
}

/** The hotels a selection shows: one hotel, or all of them when comparing. */
const hotelsFor = (selection: string) => (selection === COMPARE ? HOTEL_TYPES : [selection]);
const titleFor = (selection: string) => (selection === COMPARE ? HOTEL_TYPES.join(' vs ') : selection);

export default function Home() {
  const [selection, setSelection] = useState<string | null>(null);
  const [summaries, setSummaries] = useState<HotelSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cache each hotel's summary so switching back and forth doesn't refetch.
  const cache = useRef<Record<string, HotelSummary>>({});
  // Ignore responses for a selection the user has already clicked away from.
  const latestRequest = useRef<string | null>(null);

  const [tourOpen, setTourOpen] = useState(false);

  // Start the tour automatically on a visitor's first visit.
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        if (!localStorage.getItem(TOUR_SEEN_KEY)) setTourOpen(true);
      } catch {
        // localStorage unavailable (e.g. blocked cookies): skip auto-start.
      }
    }, 600);
    return () => clearTimeout(timer);
  }, []);

  const closeTour = () => {
    setTourOpen(false);
    try {
      localStorage.setItem(TOUR_SEEN_KEY, '1');
    } catch {
      // Ignore: the tour will just auto-start again next visit.
    }
  };

  const select = async (next: string) => {
    setSelection(next);
    setError(null);
    latestRequest.current = next;

    const hotels = hotelsFor(next);
    const missing = hotels.filter(h => !cache.current[h]);
    if (missing.length === 0) {
      setSummaries(hotels.map(h => cache.current[h]));
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      await Promise.all(missing.map(async h => {
        cache.current[h] = await fetchHotel(h);
      }));
      if (latestRequest.current === next) setSummaries(hotels.map(h => cache.current[h]));
    } catch {
      if (latestRequest.current === next) {
        setError(`Couldn't load data for ${titleFor(next)}. The server may be starting up. Please try again.`);
      }
    } finally {
      if (latestRequest.current === next) setLoading(false);
    }
  };

  const showing = selection !== null
    && summaries.map(s => s.hotel).join('|') === hotelsFor(selection).join('|');

  const options = [
    ...HOTEL_TYPES.map(hotel => ({ id: hotel, name: hotel, sub: 'Click to view analytics' })),
    { id: COMPARE, name: 'Compare both', sub: 'Side by side' },
  ];

  return (
    <div className='page-container'>

      <header className='dashboard-header'>
        <div>
          <h1 className='dashboard-title'>Hotel Analytics Dashboard</h1>
          <div className='dashboard-subtitle'>Performance overview · 2015–2017</div>
        </div>
        <button className='tour-launch' data-tour='tour-button' onClick={() => setTourOpen(true)}>
          Take the tour
        </button>
      </header>

      <main className='content-container'>
        <div className='list-row'>

          <section className='list-container' data-tour='properties' aria-labelledby='properties-heading'>
            <h2 id='properties-heading' className='panel-header'>Properties</h2>
            <div className='list'>
              {options.map(option => (
                <button
                  key={option.id}
                  data-tour={option.id === HOTEL_TYPES[0] ? 'first-hotel' : option.id === COMPARE ? 'compare-button' : undefined}
                  className={`list-item-button ${selection === option.id ? 'selected' : ''}`}
                  aria-pressed={selection === option.id}
                  onClick={() => select(option.id)}
                >
                  <div className='hotel-btn-label'>
                    <span className='hotel-btn-name'>{option.name}</span>
                    <span className='hotel-btn-sub'>{option.sub}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section className='list-container' data-tour='breakdown' aria-labelledby='breakdown-heading'>
            <h2 id='breakdown-heading' className='panel-header'>
              {selection ? `${titleFor(selection)} — Breakdown` : 'Hotel Breakdown'}
            </h2>
            <div className='list' aria-live='polite' aria-busy={loading}>
              {loading ? (
                <div className='loader-container' role='status'>
                  <ClipLoader color='#3b82f6' size={40} />
                  <span className='sr-only'>Loading data…</span>
                </div>
              ) : error ? (
                <div className='error-container' role='alert'>
                  <p className='error-text'>{error}</p>
                  <button className='retry-button' data-tour='retry-button' onClick={() => selection && select(selection)}>
                    Retry
                  </button>
                </div>
              ) : showing ? (
                <HotelBreakdown summaries={summaries} />
              ) : (
                <p className='placeholder-text'>Select a property to view its analytics</p>
              )}
            </div>
          </section>

        </div>
      </main>

      {tourOpen && <Tour onClose={closeTour} />}
    </div>
  );
}
