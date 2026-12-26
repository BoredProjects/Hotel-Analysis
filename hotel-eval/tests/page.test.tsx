import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Home from '../app/page';
import { resort, summary } from './fixtures';

vi.mock('chart.js', async original => ({
  ...(await original<typeof import('chart.js')>()),
  Chart: class { static register() {} destroy() {} },
}));

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const bothHotels = async (url: string) => ok(url.includes('Resort') ? resort : summary());
const stubFetch = (impl: (url: string) => Promise<unknown>) => {
  const mock = vi.fn(impl);
  vi.stubGlobal('fetch', mock);
  return mock;
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('dashboard', () => {
  beforeEach(() => localStorage.setItem('hotel-dashboard-tour-seen', '1'));

  it('loads a hotel once and reuses it', async () => {
    const fetchMock = stubFetch(bothHotels);
    render(<Home />);
    press(/^City Hotel/);
    expect(await screen.findByText('400 (40.0%)')).toBeInTheDocument();
    press(/^Resort Hotel/);
    expect(await screen.findByText('50 (10.0%)')).toBeInTheDocument();
    press(/^City Hotel/);
    expect(screen.getByText('400 (40.0%)')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toContain('/api/hotelSummary?hotel=City%20Hotel');
  });

  it('compares both hotels', async () => {
    stubFetch(bothHotels);
    render(<Home />);
    press(/^Compare both/);
    expect(await screen.findByText('400 (40.0%)')).toBeInTheDocument();
    expect(screen.getByText('50 (10.0%)')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /City Hotel vs Resort Hotel/ })).toBeInTheDocument();
  });

  it('ignores a slow response for a hotel the user has left', async () => {
    let finishCity = () => {};
    stubFetch(url => url.includes('City')
      ? new Promise(resolve => { finishCity = () => resolve(ok(summary())); })
      : Promise.resolve(ok(resort)));
    render(<Home />);
    press(/^City Hotel/);
    press(/^Resort Hotel/);
    await screen.findByText('50 (10.0%)');
    await act(async () => finishCity());
    expect(screen.getByText('50 (10.0%)')).toBeInTheDocument();
    expect(screen.queryByText('400 (40.0%)')).not.toBeInTheDocument();
  });

  it('tries three times, then shows an error that Retry recovers from', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let up = false;
    const fetchMock = stubFetch(async () => (up ? ok(summary()) : { ok: false, status: 500 }));
    render(<Home />);
    press(/^City Hotel/);
    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load data for City Hotel");
    up = true;
    press('Retry');
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByText('400 (40.0%)')).toBeInTheDocument();
  });
});

describe('guided tour', () => {
  const start = async () => {
    render(<Home />);
    press('Take the tour');
    expect(screen.getByRole('button', { name: 'Start tour' })).toHaveFocus();
    press('Start tour');
    press('Next');
  };
  const next = async () => {
    await waitFor(() => expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled());
    press('Next');
  };
  const heading = (name: string) => screen.findByRole('heading', { name });
  const toChartStep = async () => {
    await start();
    await screen.findByText('400 (40.0%)');
    await next(); // breakdown
    await next(); // hover
    await next(); // opens the chart
    await heading('Reading the chart');
  };

  it('starts by itself on the first visit only', async () => {
    stubFetch(bothHotels);
    const { unmount } = render(<Home />);
    expect(await screen.findByRole('button', { name: 'Start tour' }, { timeout: 2000 })).toBeInTheDocument();
    press('Skip tour');
    unmount();
    render(<Home />);
    await new Promise(resolve => setTimeout(resolve, 800));
    expect(screen.queryByRole('button', { name: 'Start tour' })).not.toBeInTheDocument();
  });

  it('walks through every step to the end', async () => {
    stubFetch(bothHotels);
    await toChartStep();
    expect(screen.getByRole('button', { name: 'Close chart' })).toBeInTheDocument();
    await next();
    await heading('Days or months');
    await next();
    await heading('Compare the hotels');
    expect(screen.queryByRole('button', { name: 'Close chart' })).not.toBeInTheDocument();
    await next();
    press('Finish');
    expect(screen.queryByRole('heading', { name: 'You’re all set' })).not.toBeInTheDocument();
  });

  it('leaves focus on the tour when it opens the chart, so Enter keeps going', async () => {
    stubFetch(bothHotels);
    await toChartStep();
    expect(screen.getByRole('button', { name: 'Close chart' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus());
  });

  it('moves on when the visitor closes the chart', async () => {
    stubFetch(bothHotels);
    await toChartStep();
    press('Close chart');
    await heading('Compare the hotels');
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('offers Retry when the data fails to load, then continues', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let up = false;
    stubFetch(async () => (up ? ok(summary()) : { ok: false, status: 500 }));
    await start();
    await act(() => vi.advanceTimersByTimeAsync(6000)); // all three attempts
    await act(() => vi.advanceTimersByTimeAsync(200)); // the tour notices the error
    const tour = screen.getByRole('dialog');
    expect(tour).toHaveTextContent('The data didn’t load');
    up = true;
    fireEvent.click(tour.querySelector('.tour-btn-primary')!);
    await act(() => vi.advanceTimersByTimeAsync(0)); // the data arrives
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });
});
