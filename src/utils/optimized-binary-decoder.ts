/**
 * Decoder for the optimized binary price format (docs/optimized-binary-format.md):
 * a 32-bit header with the first and last day, then one 15- or 21-bit record per interval.
 */

import type { EnergyPrice } from '@/types/energy-data';
import { rememberPriceTimes } from '@/utils/price-times';

const HEADER_BITS = 32;
const SHORT_RECORD_BITS = 15;
const LONG_RECORD_BITS = 21;
const BASE_YEAR = 2000;
const MINUTES_PER_DAY = 1440;
const DAY_MS = 86_400_000;

// Reserved long-form record (mode 1, all 19 magnitude bits, sign set) for a slot
// upstream never published. It keeps later records on their timestamps.
const MISSING_PRICE_CENTS = (1 << 19) - 1;

/** UTC midnight of a packed 16-bit date (7 bits year since 2000, 4 bits month, 5 bits day). */
const readDate = (packed: number): number => {
  const year = (packed >> 9) + BASE_YEAR;
  const month = (packed >> 5) & 0xf;
  const day = packed & 0x1f;

  if (month < 1 || month > 12) throw new Error(`Invalid month: ${month}`);
  if (day < 1 || day > 31) throw new Error(`Invalid day: ${day}`);
  const time = Date.UTC(year, month - 1, day);
  if (new Date(time).getUTCDate() !== day) throw new Error(`Invalid date: ${year}-${month}-${day}`);
  return time;
};

/** ISO time-of-day suffix (`T05:15:00.000Z`) of every interval of a day. */
const buildSlotSuffixes = (intervalMinutes: number) =>
  Array.from({ length: MINUTES_PER_DAY / intervalMinutes }, (_, slot) =>
    new Date(slot * intervalMinutes * 60_000).toISOString().slice(10));

export const decodeOptimizedBinaryEnergyPrices = (
  buffer: ArrayBuffer,
  options?: { intervalMinutes?: number }
): EnergyPrice[] => {
  const intervalMinutes = options?.intervalMinutes ?? 60;
  const data = new Uint8Array(buffer);
  if (data.length < 4) {
    throw new Error('File too small - missing header (need at least 32 bits)');
  }

  const startDay = readDate((data[0] << 8) | data[1]);
  const endDay = readDate((data[2] << 8) | data[3]);
  if (endDay < startDay) {
    throw new Error('Corrupt price file: header end date precedes start date');
  }

  const totalBits = data.length * 8;
  const suffixes = buildSlotSuffixes(intervalMinutes);
  const slotsPerDay = suffixes.length;
  const slotMs = intervalMinutes * 60_000;
  const records: EnergyPrice[] = [];
  const times = new Float64Array(Math.ceil((totalBits - HEADER_BITS) / SHORT_RECORD_BITS));

  let position = HEADER_BITS;
  let day = startDay;
  let dayPrefix = new Date(day).toISOString().slice(0, 10);
  let slot = 0;
  let slotCount = 0;

  // Anything shorter than the shortest record is byte-alignment padding at the end of the file.
  while (totalBits - position >= SHORT_RECORD_BITS) {
    // The next 32 bits from the containing byte, shifted so the record starts at the top bit.
    // The longest record (21 bits) plus the largest offset (7) always fits.
    const byte = position >> 3;
    const bits = ((data[byte] << 24) | (data[byte + 1] << 16) | (data[byte + 2] << 8) | data[byte + 3]) << (position & 7);

    let price: number | null;
    if (bits >= 0) {
      // Mode bit 0: 14 bits, positive cents.
      price = ((bits >>> 17) & 0x3fff) / 100;
      position += SHORT_RECORD_BITS;
    } else {
      // Mode bit 1: 19 bits cents and a sign bit.
      if (totalBits - position < LONG_RECORD_BITS) {
        // Cut off mid-record: fail loudly instead of returning partial data.
        throw new Error(`Corrupt or truncated price file: decoding failed at record ${slotCount}`);
      }
      const cents = (bits >>> 12) & 0x7ffff;
      const isNegative = ((bits >>> 11) & 1) === 1;
      price = isNegative && cents === MISSING_PRICE_CENTS ? null : isNegative ? -cents / 100 : cents / 100;
      position += LONG_RECORD_BITS;
    }

    if (slot === slotsPerDay) {
      slot = 0;
      day += DAY_MS;
      dayPrefix = new Date(day).toISOString().slice(0, 10);
    }
    if (day > endDay) break;

    // A missing price adds no record, but its slot still counts for later timestamps.
    if (price !== null) {
      times[records.length] = day + slot * slotMs;
      records.push({ timestamp: dayPrefix + suffixes[slot], price, unit: 'EUR_MWh' });
    }
    slot += 1;
    slotCount += 1;
  }

  // `day` is the day of the last slot, or beyond the end day after the break above.
  if (records.length === 0 || day < endDay) {
    throw new Error('Corrupt or truncated price file: empty payload or header end date not reached');
  }

  rememberPriceTimes(records, { times: times.slice(0, records.length), sorted: true });
  return records;
};
