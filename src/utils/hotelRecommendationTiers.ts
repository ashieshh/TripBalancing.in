import type { HotelRecommend } from "../types";
import { getLiveCrossRate } from "./budgetCalculator";

export interface BudgetTierHotel extends Pick<HotelRecommend, "name" | "pricePerNight" | "rating" | "distanceFromCenter" | "bookingLink"> {
  dailyRate?: number;
  rateCurrency?: string;
  reviewScore?: number;
}

export interface BudgetHotelTiers<T extends BudgetTierHotel> {
  budget: T[];
  midRange: T[];
  luxury: T[];
}

/** Group live hotel options by actual nightly price against the trip's per-room allowance. */
export function classifyAgodaHotelsByRoomBudget<T extends BudgetTierHotel>(
  hotels: T[],
  perRoomNightAllowance: number,
  tripCurrency: string
): BudgetHotelTiers<T> {
  const allowance = Number(perRoomNightAllowance);
  if (!Number.isFinite(allowance) || allowance <= 0) return { budget: [], midRange: [], luxury: [] };

  const priced = hotels.flatMap((hotel) => {
    const rawRate = Number(hotel?.dailyRate);
    if (!Number.isFinite(rawRate) || rawRate <= 0) return [];
    const sourceCurrency = String(hotel.rateCurrency || tripCurrency).toUpperCase();
    let rate = rawRate;
    if (sourceCurrency !== tripCurrency.toUpperCase()) {
      try { rate = rawRate * getLiveCrossRate(sourceCurrency, tripCurrency); }
      catch { return []; }
    }
    return Number.isFinite(rate) && rate > 0 ? [{ hotel, rate }] : [];
  });

  const sort = (a: typeof priced[number], b: typeof priced[number]) =>
    a.rate - b.rate ||
    (Number(b.hotel.reviewScore) || 0) - (Number(a.hotel.reviewScore) || 0) ||
    a.hotel.name.localeCompare(b.hotel.name);

  return {
    budget: priced.filter((item) => item.rate <= allowance * 1.05).sort(sort).slice(0, 3).map((item) => item.hotel),
    midRange: priced.filter((item) => item.rate > allowance * 1.05 && item.rate <= allowance * 2.5).sort(sort).slice(0, 3).map((item) => item.hotel),
    luxury: priced.filter((item) => item.rate > allowance * 2.5).sort(sort).slice(0, 3).map((item) => item.hotel),
  };
}
