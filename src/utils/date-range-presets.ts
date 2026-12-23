import { addDays, isSameDay, startOfDay, subDays, subMonths, subYears } from 'date-fns';

export type QuickRangePresetId = '1d' | '3d' | '1w' | '1m' | '3m' | '6m' | '1y' | '5y';

interface QuickRangePresetDefinition {
  id: QuickRangePresetId;
  label: string;
  getStartDate: (endDate: Date) => Date;
}

// Every preset spans exactly N units including the end day (1 week = 7 days, 1 year = 365/366 days).
export const QUICK_RANGE_PRESETS: QuickRangePresetDefinition[] = [
  { id: '1d', label: '1 Tag', getStartDate: (endDate) => endDate },
  { id: '3d', label: '3 Tage', getStartDate: (endDate) => subDays(endDate, 2) },
  { id: '1w', label: '1 Woche', getStartDate: (endDate) => subDays(endDate, 6) },
  { id: '1m', label: '1 Monat', getStartDate: (endDate) => addDays(subMonths(endDate, 1), 1) },
  { id: '3m', label: '3 Monate', getStartDate: (endDate) => addDays(subMonths(endDate, 3), 1) },
  { id: '6m', label: '6 Monate', getStartDate: (endDate) => addDays(subMonths(endDate, 6), 1) },
  { id: '1y', label: '1 Jahr', getStartDate: (endDate) => addDays(subYears(endDate, 1), 1) },
  { id: '5y', label: '5 Jahre', getStartDate: (endDate) => addDays(subYears(endDate, 5), 1) },
];

export const getQuickRangeDates = (
  presetId: QuickRangePresetId,
  endDate: Date,
  minDate?: Date | null
) => {
  const preset = QUICK_RANGE_PRESETS.find((candidate) => candidate.id === presetId);

  if (!preset) {
    throw new Error(`Unknown quick range preset: ${presetId}`);
  }

  const rawStartDate = startOfDay(preset.getStartDate(endDate));
  const earliestAllowedDate = minDate ? startOfDay(minDate) : null;
  const startDate =
    earliestAllowedDate && rawStartDate < earliestAllowedDate
      ? earliestAllowedDate
      : rawStartDate;

  return {
    startDate,
    endDate,
  };
};

export const getActiveQuickRangePreset = (
  startDate: Date | null,
  endDate: Date | null,
  maxDate: Date | null,
  minDate?: Date | null
): QuickRangePresetId | null => {
  if (!startDate || !endDate || !maxDate) {
    return null;
  }

  if (!isSameDay(endDate, maxDate)) {
    return null;
  }

  for (const preset of QUICK_RANGE_PRESETS) {
    const range = getQuickRangeDates(preset.id, maxDate, minDate);
    if (isSameDay(startDate, range.startDate) && isSameDay(endDate, range.endDate)) {
      return preset.id;
    }
  }

  return null;
};

export interface DateRange {
  startDate: Date | null;
  endDate: Date | null;
}

/** First and last calendar day with prices. */
export interface AvailableDays {
  first: Date;
  last: Date;
}

/**
 * Range to show once prices arrive or change: without dates the last year up to the latest day,
 * with only a start date up to the latest day. A range that ended on the latest day moves on when
 * a newer day is published (an open tab gets tomorrow's prices); a preset keeps its length, also
 * when older days arrive that it had to do without so far.
 */
export const rangeForAvailableDays = (
  range: DateRange,
  previous: AvailableDays | null,
  next: AvailableDays
): DateRange => {
  const { startDate, endDate } = range;
  if (!endDate) {
    return startDate ? { startDate, endDate: next.last } : getQuickRangeDates('1y', next.last, next.first);
  }
  const hasMoreDays = previous && next.last >= previous.last && (next.last > previous.last || next.first < previous.first);
  if (!hasMoreDays || !isSameDay(endDate, previous.last)) return range;

  const preset = getActiveQuickRangePreset(startDate, endDate, previous.last, previous.first);
  return preset ? getQuickRangeDates(preset, next.last, next.first) : { startDate, endDate: next.last };
};
