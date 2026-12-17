'use client'

import './stylesheets/page.css'
import Tour from './comps/Tour'
import { useState, useRef, useEffect } from 'react'
import { HotelSummary } from './types'
import HotelBreakdown from './comps/HotelBreakDown'
import { ClipLoader } from 'react-spinners'

const HOTEL_TYPES = ['City Hotel', 'Resort Hotel'];
const TOUR_SEEN_KEY = 'hotel-dashboard-tour-seen';
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export default function Home() {
  const [selectedHotel, setSelectedHotel] = useState<string | null>(null);
  const [summary, setSummary] = useState<HotelSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cache each property's rows so switching back and forth doesn't refetch.
  const cache = useRef<Record<string, HotelSummary>>({});
  // Ignore responses for a property the user has already clicked away from.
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

  const loadHotel = async (hotelType: string) => {
    setSelectedHotel(hotelType);
    setError(null);
    latestRequest.current = hotelType;

    const cached = cache.current[hotelType];
    if (cached) {
      setSummary(cached);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/hotelSummary?hotel=${encodeURIComponent(hotelType)}`);
      if (!res.ok) {
        throw new Error(`Server responded with status ${res.status}`);
      }
      const data: HotelSummary = await res.json();
      cache.current[hotelType] = data;
      if (latestRequest.current === hotelType) setSummary(data);
    } catch (err) {
      console.error('Error fetching hotel data:', err);
      if (latestRequest.current === hotelType) {
        setError(`Couldn't load data for ${hotelType}. Check that the API server is running at ${API_URL}.`);
      }
    } finally {
      if (latestRequest.current === hotelType) setLoading(false);
    }
  };

  return (
    <div className='page-container'>

      <div className='dashboard-header'>
        <div>
          <div className='dashboard-title'>Hotel Analytics Dashboard</div>
          <div className='dashboard-subtitle'>Performance overview · 2015–2017</div>
        </div>
        <button className='tour-launch' data-tour='tour-button' onClick={() => setTourOpen(true)}>
          Take the tour
        </button>
      </div>

      <div className='content-container'>
        <div className='list-row'>

          <div className='list-container' data-tour='properties'>
            <div className='panel-header'>Properties</div>
            <div className='list'>
              {HOTEL_TYPES.map(hotelType => (
                <button
                  key={hotelType}
                  data-tour={hotelType === HOTEL_TYPES[0] ? 'first-hotel' : undefined}
                  className={`list-item-button ${selectedHotel === hotelType ? 'selected' : ''}`}
                  onClick={() => loadHotel(hotelType)}
                >
                  <div className='hotel-btn-label'>
                    <span className='hotel-btn-name'>{hotelType}</span>
                    <span className='hotel-btn-sub'>Click to view analytics</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className='list-container' data-tour='breakdown'>
            <div className='panel-header'>
              {selectedHotel ? `${selectedHotel} — Breakdown` : 'Hotel Breakdown'}
            </div>
            <div className='list'>
              {loading ? (
                <div className='loader-container'>
                  <ClipLoader color='#3b82f6' size={40} />
                </div>
              ) : error ? (
                <div className='error-container'>
                  <p className='error-text'>{error}</p>
                  <button className='retry-button' onClick={() => selectedHotel && loadHotel(selectedHotel)}>
                    Retry
                  </button>
                </div>
              ) : summary && summary.hotel === selectedHotel ? (
                <HotelBreakdown summary={summary} />
              ) : (
                <p className='placeholder-text'>Select a property to view its analytics</p>
              )}
            </div>
          </div>

        </div>
      </div>

      {tourOpen && <Tour onClose={closeTour} />}
    </div>
  );
}
