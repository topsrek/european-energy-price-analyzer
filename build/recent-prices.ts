/** Days in a "recent" price file; mirrors RECENT_DAYS in worker/server.py. */
const RECENT_DAYS = 400;
const DAY_MS = 86_400_000;

const unpackDay = (packed: number) => Date.UTC(2000 + (packed >> 9), ((packed >> 5) & 0xf) - 1, packed & 0x1f);
const packDay = (time: number) => {
  const day = new Date(time);
  return ((day.getUTCFullYear() - 2000) << 9) | ((day.getUTCMonth() + 1) << 5) | day.getUTCDate();
};

/**
 * The last days of an hourly price file (docs/optimized-binary-format.md) as a price file of its
 * own, for the dev and preview server; `recent_prices` in worker/server.py is the live version.
 */
export const recentPrices = (file: Buffer): Buffer => {
  const start = unpackDay(file.readUInt16BE(0));
  const recentStart = unpackDay(file.readUInt16BE(2)) - (RECENT_DAYS - 1) * DAY_MS;
  if (start >= recentStart) return file;

  const bit = (position: number) => (file[position >> 3] >> (7 - (position & 7))) & 1;
  let offset = 32;
  // The first bit of a record tells its length.
  for (let skip = ((recentStart - start) / DAY_MS) * 24; skip > 0; skip -= 1) offset += bit(offset) ? 21 : 15;

  const bits = file.length * 8 - offset;
  const recent = Buffer.alloc(4 + Math.ceil(bits / 8));
  recent.writeUInt16BE(packDay(recentStart), 0);
  file.copy(recent, 2, 2, 4);
  for (let index = 0; index < bits; index += 1) {
    if (bit(offset + index)) recent[4 + (index >> 3)] |= 0x80 >> (index & 7);
  }
  return recent;
};
