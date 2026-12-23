import type { ContractOption } from '@/types/energy-data';

/**
 * Contract option handed to the chart. `pricing: 'spot'` means the energy price follows
 * the day-ahead market price plus `spotMarkupCentKwh` instead of a fixed `energyPrice`.
 * `energyLevyRate` is a surcharge on the energy price (Gebrauchsabgabe Wien), applied before VAT.
 */
export interface ChartContractOption extends ContractOption {
  pricing?: 'fixed' | 'spot';
  spotMarkupCentKwh?: number;
  energyLevyRate?: number;
  /** Shown next to the contract name in the chart, e.g. "1. Lieferjahr" for first-year bonuses. */
  priceNote?: string;
}

export interface ContractPricePerKwh {
  /** Net energy price incl. the fixed fee spread over the consumption (ct/kWh). */
  energy: number;
  /** `energy` plus net network costs (ct/kWh). */
  withNetwork: number;
  /** Everything incl. Gebrauchsabgabe and VAT (ct/kWh); matches the card's yearly total / kWh. */
  totalTaxed: number;
}

/**
 * Per-kWh contract prices for one market interval. `marketNetCentPerKwh` is the net spot price and
 * is only used by spot contracts. The fixed supplier fee is spread over the yearly consumption.
 */
export const contractPricePerKwh = (
  contract: ChartContractOption,
  consumption: number,
  vatRate: number,
  marketNetCentPerKwh: number,
): ContractPricePerKwh => {
  const netNetwork = (contract.networkCosts(consumption) / consumption) * 100;
  const fixedFee = (contract.fixedFeeEurYear / consumption) * 100;
  const variable = contract.pricing === 'spot'
    ? marketNetCentPerKwh + (contract.spotMarkupCentKwh ?? 0)
    : contract.energyPrice;
  const energy = variable + fixedFee;
  // Gebrauchsabgabe on the energy price; network costs already include their own share.
  const energyLevyFactor = 1 + (contract.energyLevyRate ?? 0);
  return {
    energy,
    withNetwork: energy + netNetwork,
    totalTaxed: (energy * energyLevyFactor + netNetwork) * (1 + vatRate),
  };
};
