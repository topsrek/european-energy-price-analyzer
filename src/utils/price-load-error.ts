import type { RegionConfig } from '@/config/regions';
import { PriceHttpError } from '@/utils/price-download';

/** The region has no price file configured for the requested resolution. */
export class MissingPriceFileError extends Error {
  constructor() {
    super('No data file configured for selected resolution');
    this.name = 'MissingPriceFileError';
  }
}

/** The price file does not exist, as opposed to a failed connection. */
export const isMissingPriceFile = (error: unknown): boolean =>
  error instanceof MissingPriceFileError || (error instanceof PriceHttpError && error.status === 404);

export const priceLoadErrorMessage = (error: unknown, region: RegionConfig, interval: boolean): string => {
  if (isMissingPriceFile(error)) {
    return interval
      ? `Für ${region.localName} wurde noch keine 15-Minuten-Preisdatei gefunden.`
      : `Für ${region.localName} wurde keine aktuelle Preisdatei gefunden.`;
  }
  return `Verbindung fehlgeschlagen: Preisdaten für ${region.localName} konnten nicht geladen werden.`;
};
