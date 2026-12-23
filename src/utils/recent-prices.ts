/**
 * A recent price file holds the last 400 days (RECENT_DAYS in worker/server.py). The margin covers
 * a link from a day on which the latest prices were a little older.
 */
const RECENT_FILE_COVERS_DAYS = 370;

/** Whether the page address asks for prices older than a recent price file; without a start date it is the last year. */
export const needsFullHistory = (search: string): boolean => {
  const start = new URLSearchParams(search).get('start');
  return start !== null && start < new Date(Date.now() - RECENT_FILE_COVERS_DAYS * 86_400_000).toISOString().slice(0, 10);
};
