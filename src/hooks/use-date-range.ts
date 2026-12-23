import { useMemo, useState } from 'react';
import { getMarketCalendarDay } from '@/utils/market-time';
import { AvailableDays, DateRange, rangeForAvailableDays } from '@/utils/date-range-presets';

/**
 * Selected date range of a page, following the available data (`bounds` in epoch ms; pass a
 * memoized object). The range is settled while rendering, not in an effect, so the chart is never
 * drawn for the whole history first.
 */
export const useDateRange = (
  bounds: { earliest: number; latest: number } | null,
  timeZone: string,
  initial: () => DateRange,
) => {
  const [range, setRange] = useState<DateRange>(initial);
  const [settledFor, setSettledFor] = useState<AvailableDays | null>(null);

  const available = useMemo<AvailableDays | null>(() => bounds && {
    first: getMarketCalendarDay(bounds.earliest, timeZone),
    last: getMarketCalendarDay(bounds.latest, timeZone),
  }, [bounds, timeZone]);

  if (available && available !== settledFor) {
    setSettledFor(available);
    setRange(rangeForAvailableDays(range, settledFor, available));
  }

  const setters = useMemo(() => ({
    setStartDate: (startDate: Date | null) => setRange((current) => ({ ...current, startDate })),
    setEndDate: (endDate: Date | null) => setRange((current) => ({ ...current, endDate })),
  }), []);

  return {
    ...range,
    ...setters,
    earliestAvailableDate: available?.first ?? null,
    latestAvailableDate: available?.last ?? null,
  };
};
