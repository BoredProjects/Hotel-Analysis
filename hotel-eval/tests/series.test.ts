import { describe, expect, it } from 'vitest';
import { buildSeries, formatKey } from '../app/comps/ChartModal';
import { summary } from './fixtures';

const city = { name: 'City Hotel', daily: summary().daily };

describe('buildSeries', () => {
  it('fills days without bookings with zero', () => {
    expect(buildSeries([city], 'bookings', 'days')).toEqual({
      keys: ['2016-01-30', '2016-01-31', '2016-02-01', '2016-02-02'],
      values: [[5, 0, 0, 7]],
    });
  });

  it('uses the count that matches the chart type', () => {
    expect(buildSeries([city], 'cancellations', 'months').values).toEqual([[2, 0]]);
    expect(buildSeries([city], 'mismatch', 'months').values).toEqual([[1, 0]]);
  });

  it('keeps the same month in different years apart and fills the months between', () => {
    const day = (date: string, bookings: number) => ({ date, bookings, cancellations: 0, mismatches: 0 });
    const { keys, values } = buildSeries(
      [{ name: 'x', daily: [day('2015-07-31', 1), day('2015-07-02', 2), day('2016-07-01', 4)] }], 'bookings', 'months',
    );
    expect(keys).toHaveLength(13);
    expect([keys[0], keys[12]]).toEqual(['2015-07', '2016-07']);
    expect([values[0][0], values[0][1], values[0][12]]).toEqual([3, 0, 4]);
  });

  it('puts two hotels on one shared date range', () => {
    const other = { name: 'Resort Hotel', daily: [{ date: '2016-02-03', bookings: 9, cancellations: 0, mismatches: 0 }] };
    const { keys, values } = buildSeries([city, other], 'bookings', 'days');
    expect(keys).toHaveLength(5);
    expect(values).toEqual([[5, 0, 0, 7, 0], [0, 0, 0, 0, 9]]);
  });

  it('returns nothing for no data and skips invalid dates', () => {
    expect(buildSeries([{ name: 'x', daily: [] }], 'bookings', 'days')).toEqual({ keys: [], values: [[]] });
    const bad = [{ date: 'nope', bookings: 1, cancellations: 0, mismatches: 0 }];
    expect(buildSeries([{ name: 'x', daily: bad }], 'bookings', 'days').keys).toEqual([]);
  });
});

it('formatKey labels days and months without shifting by time zone', () => {
  expect(formatKey('2016-01-01', 'days')).toBe('Jan 1, 2016');
  expect(formatKey('2016-01', 'months')).toBe('Jan 2016');
});
