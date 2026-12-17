'use client'

import './stylesheets/page.css'
import { useState, useRef } from 'react'
import { Hotel } from './types'
import HotelBreakdown from './comps/HotelBreakDown'
import { ClipLoader } from 'react-spinners'

const HOTEL_TYPES = ['City Hotel', 'Resort Hotel'];
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export default function Home() {
  const [selectedHotel, setSelectedHotel] = useState<string | null>(null);
  const [hotelData, setHotelData] = useState<Hotel[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cache each property's rows so switching back and forth doesn't refetch.
  const cache = useRef<Record<string, Hotel[]>>({});
  // Ignore responses for a property the user has already clicked away from.
  const latestRequest = useRef<string | null>(null);

  const loadHotel = async (hotelType: string) => {
    setSelectedHotel(hotelType);
    setError(null);
    latestRequest.current = hotelType;

    const cached = cache.current[hotelType];
    if (cached) {
      setHotelData(cached);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/getHotelData?hotel=${encodeURIComponent(hotelType)}`);
      if (!res.ok) {
        throw new Error(`Server responded with status ${res.status}`);
      }
      const data: Hotel[] = await res.json();
      cache.current[hotelType] = data;
      if (latestRequest.current === hotelType) setHotelData(data);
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
      </div>

      <div className='content-container'>
        <div className='list-row'>

          <div className='list-container'>
            <div className='panel-header'>Properties</div>
            <div className='list'>
              {HOTEL_TYPES.map(hotelType => (
                <button
                  key={hotelType}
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

          <div className='list-container'>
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
              ) : selectedHotel ? (
                <HotelBreakdown selected={hotelData} hotelName={selectedHotel} />
              ) : (
                <p className='placeholder-text'>Select a property to view its analytics</p>
              )}
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
