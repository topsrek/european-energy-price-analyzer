import { format } from 'date-fns';
import { describe, expect, it } from 'vitest';
import { getActiveQuickRangePreset, getQuickRangeDates, rangeForAvailableDays } from './date-range-presets';

// Presets operate on calendar days: local-midnight Dates carrying the market calendar day.
describe('date range presets', () => {
  it('builds the one-day preset for only the selected calendar day', () => {
    const endDate = new Date(2026, 4, 6);
    const { startDate } = getQuickRangeDates('1d', endDate);

    expect(format(startDate, 'yyyy-MM-dd')).toBe('2026-05-06');
  });

  it('builds the three-day preset including the selected end day', () => {
    const endDate = new Date(2026, 4, 6);
    const { startDate } = getQuickRangeDates('3d', endDate);

    expect(format(startDate, 'yyyy-MM-dd')).toBe('2026-05-04');
  });

  it('builds the six-month preset relative to the selected end day', () => {
    const endDate = new Date(2026, 4, 6);
    const { startDate } = getQuickRangeDates('6m', endDate);

    expect(format(startDate, 'yyyy-MM-dd')).toBe('2025-11-07');
  });

  it('builds the one-year preset relative to the latest available date', () => {
    const endDate = new Date(2026, 4, 6);
    const { startDate } = getQuickRangeDates('1y', endDate);

    expect(format(startDate, 'yyyy-MM-dd')).toBe('2025-05-07');
  });

  it('clamps presets to the earliest available date', () => {
    const endDate = new Date(2026, 4, 6);
    const minDate = new Date(2026, 3, 1);
    const { startDate } = getQuickRangeDates('1y', endDate, minDate);

    expect(format(startDate, 'yyyy-MM-dd')).toBe('2026-04-01');
  });

  it('matches the active preset by calendar day', () => {
    const maxDate = new Date(2026, 4, 6);
    const startDate = new Date(2025, 4, 7);
    const endDate = new Date(2026, 4, 6);

    expect(getActiveQuickRangePreset(startDate, endDate, maxDate)).toBe('1y');
  });

  it('builds the one-week preset as exactly seven days', () => {
    const endDate = new Date(2026, 4, 6);
    const { startDate } = getQuickRangeDates('1w', endDate);

    expect(format(startDate, 'yyyy-MM-dd')).toBe('2026-04-30');
  });

  it('returns null for custom dates', () => {
    const maxDate = new Date(2026, 4, 6);
    const startDate = new Date(2025, 6, 1);
    const endDate = new Date(2026, 4, 6);

    expect(getActiveQuickRangePreset(startDate, endDate, maxDate)).toBeNull();
  });
});

describe('range for the available days', () => {
  const day = (date: number) => new Date(2026, 4, date);
  const before = { first: new Date(2018, 9, 1), last: day(6) };
  const after = { ...before, last: day(7) };

  it('defaults to the last year, or up to the latest day when only a start date is given', () => {
    expect(rangeForAvailableDays({ startDate: null, endDate: null }, null, before)).toEqual(getQuickRangeDates('1y', day(6)));
    expect(rangeForAvailableDays({ startDate: day(1), endDate: null }, null, before)).toEqual({ startDate: day(1), endDate: day(6) });
  });

  it('follows a newly published day, keeping the length of a preset', () => {
    expect(rangeForAvailableDays(getQuickRangeDates('1w', day(6)), before, after)).toEqual(getQuickRangeDates('1w', day(7)));
    expect(rangeForAvailableDays({ startDate: day(2), endDate: day(6) }, before, after)).toEqual({ startDate: day(2), endDate: day(7) });
  });

  it('extends a preset when older days arrive, and nothing else', () => {
    const recent = { first: new Date(2025, 3, 1), last: day(6) };
    expect(rangeForAvailableDays(getQuickRangeDates('5y', day(6), recent.first), recent, before)).toEqual(getQuickRangeDates('5y', day(6)));
    expect(rangeForAvailableDays(getQuickRangeDates('1y', day(6)), recent, before)).toEqual(getQuickRangeDates('1y', day(6)));
    expect(rangeForAvailableDays({ startDate: day(2), endDate: day(6) }, recent, before)).toEqual({ startDate: day(2), endDate: day(6) });
  });

  it('leaves a range alone that the user ended elsewhere, or when nothing new was published', () => {
    const past = { startDate: day(1), endDate: day(4) };
    expect(rangeForAvailableDays(past, before, after)).toBe(past);
    expect(rangeForAvailableDays(past, null, after)).toBe(past);
    const latest = { startDate: day(1), endDate: day(6) };
    expect(rangeForAvailableDays(latest, before, { ...before })).toBe(latest);
    expect(rangeForAvailableDays(latest, before, { ...before, last: day(5) })).toBe(latest);
  });
});
