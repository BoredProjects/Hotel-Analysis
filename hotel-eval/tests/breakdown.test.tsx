import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import HotelBreakdown, { figuresFor } from '../app/comps/HotelBreakDown';
import { resort, summary } from './fixtures';

const charts = vi.hoisted(() => [] as { data: { labels: string[]; datasets: { label: string }[] } }[]);
vi.mock('chart.js', async original => ({
  ...(await original<typeof import('chart.js')>()),
  Chart: class {
    static register() {}
    constructor(_canvas: unknown, config: (typeof charts)[number]) { charts.push(config); }
    destroy() {}
  },
}));

const figure = (label: string, overrides = {}) =>
  figuresFor(summary(overrides)).find(f => f.label === label)!;

describe('figuresFor', () => {
  it('formats counts, rates and money', () => {
    expect(figure('Total Bookings').value).toBe((1000).toLocaleString());
    expect(figure('Cancellations').value).toBe('400 (40.0%)');
    expect(figure('Total Revenue').value).toBe(`$${(1234567.89).toLocaleString()}`);
    expect(figure('Avg Daily Rate').value).toBe('$105.75');
    expect(figure('Repeat Guest Rate').value).toBe('2.5%');
    expect(figure('Top Countries').value).toBe('PRT (500), FRA (100)');
  });

  it.each([[351, 'highlight-red'], [350, ''], [201, ''], [200, 'highlight-green']])(
    'colours %i cancellations per 1000 as "%s"', (canceledBookings, expected) => {
      expect(figure('Cancellations', { canceledBookings }).valueClass).toBe(expected);
    });

  it('copes with an empty hotel', () => {
    const empty = { totalBookings: 0, canceledBookings: 0, topChannel: null, topCountries: [] };
    expect(figure('Cancellations', empty).value).toBe('0 (0.0%)');
    expect(figure('Top Channel', empty).value).toBe('—');
    expect(figure('Top Countries', empty).value).toBe('—');
  });
});

describe('HotelBreakdown', () => {
  it('shows a message when there are no bookings', () => {
    render(<HotelBreakdown summaries={[summary({ totalBookings: 0 })]} />);
    expect(screen.getByText('No data available')).toBeInTheDocument();
  });

  it('makes only the three charted figures buttons', () => {
    render(<HotelBreakdown summaries={[summary()]} />);
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });

  it('shows both hotels when comparing, on the cards and in the chart', async () => {
    render(<HotelBreakdown summaries={[summary(), resort]} />);
    expect(screen.getByText('400 (40.0%)')).toBeInTheDocument();
    expect(screen.getByText('50 (10.0%)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Cancellations/ }));
    expect(charts.at(-1)!.data.datasets.map(d => d.label)).toEqual(['City Hotel', 'Resort Hotel']);
  });

  it.each(['{Enter}', ' '])('opens the chart with the keyboard (%s) and returns focus after Esc', async key => {
    const user = userEvent.setup();
    render(<HotelBreakdown summaries={[summary()]} />);
    const card = screen.getByRole('button', { name: /Total Bookings/ });
    card.focus();
    await user.keyboard(key);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close chart' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(card).toHaveFocus();
  });

  it('keeps Tab inside the open chart', async () => {
    const user = userEvent.setup();
    render(<HotelBreakdown summaries={[summary()]} />);
    await user.click(screen.getByRole('button', { name: /Total Bookings/ }));
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Months' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Close chart' })).toHaveFocus();
  });

  it('switches between days and months', async () => {
    render(<HotelBreakdown summaries={[summary()]} />);
    await userEvent.click(screen.getByRole('button', { name: /Total Bookings/ }));
    expect(charts.at(-1)!.data.labels).toHaveLength(4);
    await userEvent.click(screen.getByRole('button', { name: 'Months' }));
    await waitFor(() => expect(charts.at(-1)!.data.labels).toEqual(['2016-01', '2016-02']));
    expect(screen.getByRole('button', { name: 'Months' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('does not leave a description on screen after a mouse user closes a chart', async () => {
    const user = userEvent.setup();
    const { container } = render(<HotelBreakdown summaries={[summary()]} />);
    await user.click(screen.getByRole('button', { name: /Total Bookings/ }));
    await user.click(screen.getByRole('button', { name: 'Close chart' }));
    expect(container.querySelector('.tooltip')).toBeNull();
  });
});
