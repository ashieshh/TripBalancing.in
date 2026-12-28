import { db } from "../lib/supabase";
import { FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Check,
  Compass,
  DollarSign,
  IndianRupee,
  MapPin,
  PlaneTakeoff,
  Sparkles,
  Users,
} from "lucide-react";
import {
  BudgetMode,
  DestinationRecommendation,
  PlanningMode,
  RevisitPreference,
  TravelerType,
  TravelStyle,
  TripInput,
} from "../types";
import { BudgetFeasibilityResult, evaluateBudgetFeasibility, getLiveCrossRate, setLiveUsdRates } from "../utils/budgetCalculator";
import LocationAutocomplete, { LocationSuggestion } from "./LocationAutocomplete";

interface TripFormProps {
  onSubmit: (input: TripInput) => void;
  loading: boolean;
}

const POPULAR_DESTINATIONS = [
  { name: "Paris, France", icon: "🗼" },
  { name: "Tokyo, Japan", icon: "⛩️" },
  { name: "Bali, Indonesia", icon: "🌋" },
  { name: "New York, USA", icon: "🗽" },
  { name: "Rome, Italy", icon: "🏛️" },
  { name: "Goa, India", icon: "🌴" },
];

const TRAVELER_TYPES: Array<{ name: TravelerType; icon: string }> = [
  { name: "Couple", icon: "💕" },
  { name: "Honeymoon", icon: "💍" },
  { name: "Family", icon: "👨‍👩‍👧" },
  { name: "Friends", icon: "👥" },
  { name: "Solo", icon: "🧍" },
  { name: "Business", icon: "💼" },
  { name: "Senior Citizens", icon: "👴" },
  { name: "Students", icon: "🎓" },
  { name: "Women-only Trip", icon: "👭" },
  { name: "Group Trip", icon: "🚌" },
];

const TRAVEL_STYLES: Array<{ name: TravelStyle; icon: string; description: string }> = [
  { name: "Budget", icon: "💰", description: "Lowest practical cost" },
  { name: "Smart Luxury", icon: "✨", description: "Best premium value" },
  { name: "Luxury", icon: "👑", description: "High-end comfort and service" },
  { name: "Adventure", icon: "🧗", description: "Outdoor thrills and active days" },
  { name: "Backpacker", icon: "🎒", description: "Hostels and low-cost exploring" },
  { name: "Food Explorer", icon: "🍽️", description: "Local food and culinary experiences" },
  { name: "Wellness & Spa", icon: "🌿", description: "Spa, yoga and slow travel" },
  { name: "Culture & History", icon: "🏛️", description: "Heritage, museums and traditions" },
  { name: "Beach Escape", icon: "🏖️", description: "Beaches, resorts and water activities" },
  { name: "Nature & Wildlife", icon: "🌲", description: "Nature, wildlife and scenic escapes" },
  { name: "Shopping", icon: "🛍️", description: "Markets, malls and local finds" },
  { name: "Nightlife", icon: "🌃", description: "Evenings, music and entertainment" },
];

const INTERESTS = ["Beach", "Mountains", "Food", "Culture", "Nature", "Shopping", "Nightlife", "Adventure", "Wildlife", "Relaxation"];

export default function TripForm({ onSubmit, loading }: TripFormProps) {
  // Keep form-side budget estimates on the exact same live FX table as the
  // Currency Converter. The server uses this endpoint too.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/exchange-rates")
      .then(r => r.ok ? r.json() : Promise.reject(new Error("FX unavailable")))
      .then(data => { if (!cancelled && data?.rates) setLiveUsdRates(data.rates); })
      .catch(() => { /* calculator retains its safe fallback until live FX is available */ });
    return () => { cancelled = true; };
  }, []);
  const [planningMode, setPlanningMode] = useState<PlanningMode>("known_destination");
  const [destination, setDestination] = useState("");
  const [origin, setOrigin] = useState("");
  const [originConfirmed, setOriginConfirmed] = useState(false);
  const [destinationConfirmed, setDestinationConfirmed] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [travelDays, setTravelDays] = useState<number | "">("");
  type BudgetCurrency = "INR" | "USD" | "AED" | "EUR" | "GBP" | "JPY";
  const [budgetCurrency, setBudgetCurrency] = useState<BudgetCurrency>("USD");
  const preferredCurrencyLoadedRef = useRef(false);
  const defaultBudgetByCurrency: Record<BudgetCurrency, string> = { INR: "50000", USD: "1000", AED: "3500", EUR: "1000", GBP: "800", JPY: "150000" };
  const [budgetVal, setBudgetVal] = useState(defaultBudgetByCurrency.USD);
  const currencySymbols: Record<BudgetCurrency, string> = { INR: "₹", USD: "$", AED: "AED ", EUR: "€", GBP: "£", JPY: "¥" };
  const budgetPrefix = currencySymbols[budgetCurrency];
  const fixedBudgetAmount = `${budgetCurrency} ${Number(budgetVal || 0).toLocaleString()}`;
  const recommendedBudgetAmount = `${budgetCurrency} AI Recommended`;
  const [travelers, setTravelers] = useState(1);
  const [childrenAgesInput, setChildrenAgesInput] = useState("");
  const [roomCountInput, setRoomCountInput] = useState("");
  const [quotedAirfareInput, setQuotedAirfareInput] = useState("");
  const [travelerType, setTravelerType] = useState<TravelerType>("Couple");
  const [travelStyle, setTravelStyle] = useState<TravelStyle>("Budget");
  const [budgetMode, setBudgetMode] = useState<BudgetMode>("fixed");
  const [tripScope, setTripScope] = useState<"Domestic" | "International" | "Both">("Domestic");
  const [tripPurpose, setTripPurpose] = useState("Vacation");
  const [preferredWeather, setPreferredWeather] = useState("Any");
  const [selectedInterests, setSelectedInterests] = useState<string[]>(["Food", "Culture"]);
  const [visitedInput, setVisitedInput] = useState("");
  const [visitedDestinations, setVisitedDestinations] = useState<string[]>([]);
  const [revisitPreference, setRevisitPreference] = useState<RevisitPreference>("new_only");
  const [recommendations, setRecommendations] = useState<DestinationRecommendation[]>([]);
  const [recommendationLoading, setRecommendationLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feasibility, setFeasibility] = useState<BudgetFeasibilityResult | null>(null);
  const [dreamTripSaved, setDreamTripSaved] = useState(false);
  const [feasibilityHighlight, setFeasibilityHighlight] = useState(false);
  const feasibilityRef = useRef<HTMLElement | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);
  const recommendationsRef = useRef<HTMLElement | null>(null);
  const [errorHighlight, setErrorHighlight] = useState(false);
  const recommendBudget = budgetMode === "recommended";

  const selectTravelerType = (nextType: TravelerType) => {
    setTravelerType(nextType);
    const minimums: Partial<Record<TravelerType, number>> = {
      Couple: 2,
      Honeymoon: 2,
      Family: 2,
      Friends: 2,
      "Senior Citizens": 2,
      Students: 2,
      "Women-only Trip": 2,
      "Group Trip": 3,
    };
    if (nextType === "Solo") setTravelers(1);
    else if (nextType === "Couple" || nextType === "Honeymoon") setTravelers(2);
    else setTravelers((current) => Math.max(current, minimums[nextType] || 1));
  };

  const selectTravelStyle = (nextStyle: TravelStyle) => {
    setTravelStyle(nextStyle);
    if (nextStyle === "Smart Luxury") setBudgetMode("recommended");
  };
  const minimumTravelersForType = travelerType === "Group Trip" ? 3 : travelerType === "Solo" ? 1 : ["Couple", "Honeymoon", "Family", "Friends", "Senior Citizens", "Students", "Women-only Trip"].includes(travelerType) ? 2 : 1;

  // Default the trip-budget currency from the country saved on the user's account,
  // while still allowing the user to choose any other supported currency afterwards.
  useEffect(() => {
    if (preferredCurrencyLoadedRef.current) return;
    preferredCurrencyLoadedRef.current = true;

    const supportedCurrencyForCountry = (countryCode?: string | null): BudgetCurrency => {
      const code = String(countryCode || "").toUpperCase();
      if (code === "IN") return "INR";
      if (code === "AE") return "AED";
      if (code === "GB") return "GBP";
      if (code === "JP") return "JPY";
      if ([
        "AT", "BE", "HR", "CY", "EE", "FI", "FR", "DE", "GR", "IE",
        "IT", "LV", "LT", "LU", "MT", "NL", "PT", "SK", "SI", "ES"
      ].includes(code)) return "EUR";
      return "USD";
    };

    (async () => {
      try {
        const user = await db.getSessionUser();
        if (!user) return;
        const profile = await db.getUserProfile(user.id, user.email || undefined);
        const preferredCurrency = supportedCurrencyForCountry(profile?.country_code);
        setBudgetCurrency(preferredCurrency);
        setBudgetVal(defaultBudgetByCurrency[preferredCurrency]);
      } catch {
        // USD remains the neutral fallback if the profile cannot be loaded.
      }
    })();
  }, []);

  useEffect(() => {
    if (!feasibility || feasibility.feasible || !feasibilityRef.current) return;

    // The feasibility result is rendered above the form controls. Bring it into view
    // immediately so users never think the Generate button did nothing.
    const timer = window.setTimeout(() => {
      feasibilityRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      feasibilityRef.current?.focus({ preventScroll: true });
      setFeasibilityHighlight(true);
    }, 60);

    const highlightTimer = window.setTimeout(() => setFeasibilityHighlight(false), 2800);

    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(highlightTimer);
    };
  }, [feasibility]);

  useEffect(() => {
    if (!error || !errorRef.current) return;
    const timer = window.setTimeout(() => {
      errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      errorRef.current?.focus({ preventScroll: true });
      setErrorHighlight(true);
    }, 120);
    const highlightTimer = window.setTimeout(() => setErrorHighlight(false), 2600);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(highlightTimer);
    };
  }, [error]);

  useEffect(() => {
    if (recommendations.length === 0 || !recommendationsRef.current) return;
    const timer = window.setTimeout(() => {
      recommendationsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      recommendationsRef.current?.focus({ preventScroll: true });
    }, 140);
    return () => window.clearTimeout(timer);
  }, [recommendations]);

  const tripDatesValid = useMemo(() => Boolean(startDate && endDate), [startDate, endDate]);

  const handleStartDateChange = (value: string) => {
    setStartDate(value);
    if (!value) return;
    if (travelDays) {
      const end = new Date(value);
      end.setDate(end.getDate() + Number(travelDays) - 1);
      setEndDate(end.toISOString().split("T")[0]);
    }
  };

  const handleEndDateChange = (value: string) => {
    setEndDate(value);
    if (!startDate || !value) return;
    const start = new Date(startDate);
    const end = new Date(value);
    if (end >= start) {
      setTravelDays(Math.ceil((end.getTime() - start.getTime()) / 86400000) + 1);
    }
  };

  const handleTravelDaysChange = (value: string) => {
    if (!value) {
      setTravelDays("");
      return;
    }
    const days = Math.max(1, Math.min(365, Number.parseInt(value, 10) || 1));
    setTravelDays(days);
    if (startDate) {
      const end = new Date(startDate);
      end.setDate(end.getDate() + days - 1);
      setEndDate(end.toISOString().split("T")[0]);
    }
  };

  const addVisitedDestination = () => {
    const value = visitedInput.trim();
    if (!value || visitedDestinations.some((item) => item.toLowerCase() === value.toLowerCase())) return;
    setVisitedDestinations((current) => [...current, value]);
    setVisitedInput("");
  };

  const toggleInterest = (interest: string) => {
    setSelectedInterests((current) =>
      current.includes(interest) ? current.filter((item) => item !== interest) : [...current, interest],
    );
  };

  const getDestinationRecommendations = async () => {
    setError(null);
    if (!origin.trim()) return setError("Please enter your starting city.");
    if (!originConfirmed) return setError("Please select your starting city from the location suggestions.");
    if (!travelDays) return setError("Please enter the number of travel days.");
    if ((travelerType === "Couple" || travelerType === "Honeymoon") && travelers !== 2) return setError("Couple and Honeymoon trips must have exactly 2 travelers. Choose Family, Friends or Group Trip for a larger party.");
    if (travelerType === "Solo" && travelers !== 1) return setError("Solo trips must have exactly 1 traveler.");
    if (!recommendBudget && (!budgetVal || Number(budgetVal) <= 0)) return setError("Please enter your total budget.");
    const recommendationChildrenAges = childrenAgesInput.trim() ? childrenAgesInput.split(/[;,\s]+/).filter(Boolean).map(Number) : [];
    if (recommendationChildrenAges.some(age => !Number.isInteger(age) || age < 0 || age > 17) || recommendationChildrenAges.length >= travelers) return setError("Enter valid child ages from 0 to 17, with at least one adult traveler.");
    const recommendationRoomCount = roomCountInput.trim() ? Number(roomCountInput) : undefined;
    if (recommendationRoomCount !== undefined && (!Number.isInteger(recommendationRoomCount) || recommendationRoomCount < 1 || recommendationRoomCount > travelers)) return setError("Rooms required must be a whole number between 1 and the number of travelers.");

    setRecommendationLoading(true);
    try {
      const accessToken = await db.getAccessToken();
      if (!accessToken) throw new Error("Your session has expired. Please sign in again.");
      const response = await fetch("/api/recommend-destinations", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${accessToken}` },
        body: JSON.stringify({
          origin: origin.trim(),
          days: Number(travelDays),
          travelers,
          travelerType,
          childrenAges: recommendationChildrenAges,
          roomCount: roomCountInput.trim() ? Number(roomCountInput) : undefined,
          travelStyle,
          budgetMode,
          budgetAmount: recommendBudget ? recommendedBudgetAmount : fixedBudgetAmount,
          tripScope,
          tripPurpose,
          preferredWeather,
          interests: selectedInterests,
          visitedDestinations,
          revisitPreference,
          startDate,
        }),
      });
      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) throw new Error("Destination service is temporarily unavailable. Please try again.");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to recommend destinations.");
      const nextRecommendations = data.recommendations || [];
      setRecommendations(nextRecommendations);
      if (nextRecommendations.length === 0) {
        throw new Error("No destination recommendations were returned. Please try again.");
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to recommend destinations.");
    } finally {
      setRecommendationLoading(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setDreamTripSaved(false);

    if (!destination.trim()) return setError(planningMode === "help_choose" ? "Select one recommended destination first." : "Please enter a destination.");
    if (!origin.trim()) return setError("Please enter your starting city.");
    if (!originConfirmed) return setError("Please select your starting city from the suggestions before continuing.");
    if (!destinationConfirmed) return setError(planningMode === "help_choose" ? "Please select one recommended destination first." : "Please select your destination from the suggestions before continuing.");
    if (!tripDatesValid) return setError("Please select the trip dates.");
    if ((travelerType === "Couple" || travelerType === "Honeymoon") && travelers !== 2) return setError("Couple and Honeymoon trips must have exactly 2 travelers. Choose Family, Friends or Group Trip for a larger party.");
    if (travelerType === "Solo" && travelers !== 1) return setError("Solo trips must have exactly 1 traveler.");
    if (!recommendBudget && (!budgetVal || Number(budgetVal) <= 0)) return setError("Please enter your total trip budget.");
    const childrenAges = childrenAgesInput.trim() ? childrenAgesInput.split(/[;,\s]+/).filter(Boolean).map(Number) : [];
    if (childrenAges.some(age => !Number.isInteger(age) || age < 0 || age > 17) || childrenAges.length >= travelers) return setError("Enter valid child ages from 0 to 17, with at least one adult traveler.");
    const roomCount = roomCountInput.trim() ? Number(roomCountInput) : undefined;
    if (roomCount !== undefined && (!Number.isInteger(roomCount) || roomCount < 1 || roomCount > travelers)) return setError("Rooms required must be a whole number between 1 and the number of travelers.");
    if (quotedAirfareInput.trim() && (!Number.isFinite(Number(quotedAirfareInput)) || Number(quotedAirfareInput) <= 0)) return setError("Enter a valid total round-trip airfare quote.");
    let quotedFlightTotalInr: number | undefined;

    // Validate both locations before any budget calculation. Never allow the AI to
    // silently reinterpret a typo such as "mumu" as a completely different city.
    try {
      quotedFlightTotalInr = quotedAirfareInput.trim() ? Number(quotedAirfareInput) * getLiveCrossRate(budgetCurrency, "INR") : undefined;
      if (quotedFlightTotalInr !== undefined && (!Number.isFinite(quotedFlightTotalInr) || quotedFlightTotalInr <= 0)) return setError("Enter a valid total round-trip airfare quote.");
      const validationResponse = await fetch("/api/validate-locations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ origin: origin.trim(), destination: destination.trim() }),
      });
      const validationContentType = validationResponse.headers.get("content-type") || "";
      if (!validationContentType.includes("application/json")) {
        setError("Location verification is temporarily unavailable. Please try again.");
        return;
      }
      const validation = await validationResponse.json();
      if (!validationResponse.ok) {
        setError(validation.error || "Please enter valid city, state or country names.");
        return;
      }
      if (!validation.origin?.valid) {
        setError(`Starting location "${origin.trim()}" could not be verified. Please select a real city, state or country.`);
        return;
      }
      if (!validation.destination?.valid) {
        setError(`Destination "${destination.trim()}" could not be verified. Please select a real city, state or country.`);
        return;
      }

      // Use the geocoder's canonical labels for every downstream calculation.
      const canonicalOrigin = validation.origin.canonicalName || origin.trim();
      const canonicalDestination = validation.destination.canonicalName || destination.trim();
      setOrigin(canonicalOrigin);
      setDestination(canonicalDestination);

      // Fixed-budget trips must pass the feasibility gate before any AI itinerary is generated.
      if (!recommendBudget) {
        const check = evaluateBudgetFeasibility({
          destination: canonicalDestination,
          origin: canonicalOrigin,
          travelers,
          days: Math.max(1, Number(travelDays) || Math.ceil((new Date(endDate).getTime() - new Date(startDate).getTime()) / 86400000) + 1),
          travelStyle,
          userBudgetInput: fixedBudgetAmount,
          childrenAges,
          roomCount,
          quotedFlightTotalInr,
          startDate,
          endDate,
        });

        setFeasibility(check);
        if (!check.feasible) return;
      } else {
        setFeasibility(null);
      }

      onSubmit({
        planningMode,
        destination: canonicalDestination,
        origin: canonicalOrigin,
        startDate,
        endDate,
        // Send the user-entered duration explicitly. The backend must not infer
        // a different duration from dates, currency, AI output, or budget mode.
        tripDays: Math.max(1, Number(travelDays) || 1),
        budgetAmount: recommendBudget ? recommendedBudgetAmount : fixedBudgetAmount,
        travelers,
        travelerType,
        childrenAges,
        roomCount,
        quotedFlightTotalInr,
        travelStyle,
        budgetMode,
        tripPurpose,
        preferredWeather,
        interests: selectedInterests,
        visitedDestinations,
        revisitPreference,
        isAiBudgetPlanner: recommendBudget,
      });
      return;
    } catch (error) {
      if (error instanceof Error && error.name === "FxRateUnavailableError") {
        setError("Live exchange rates for this currency are not available yet. Please retry when the currency rates have loaded.");
      } else {
        setError("We could not verify the locations right now. Please try again.");
      }
      return;
    }

  };

  const formatFeasibilityMoney = (value: number) => {
    const symbol = feasibility?.estimate.currencySymbol || budgetPrefix;
    return `${symbol}${Math.round(value).toLocaleString()}`;
  };

  const useMinimumBudget = () => {
    if (!feasibility) return;
    setBudgetVal(String(Math.round(feasibility.recommendedBudget)));
    setFeasibility(null);
    setError(null);
  };

  const chooseAnotherStyle = () => {
    setFeasibility(null);
    setError("Choose another Travel Style below, then generate again.");
    setTimeout(() => document.getElementById("travel-style-section")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  };

  const findSimilarDestinations = () => {
    setFeasibility(null);
    setPlanningMode("help_choose");
    setDestination("");
    setDestinationConfirmed(false);
    setRecommendations([]);
    setError("We kept your budget. Complete Help Me Choose to find destinations that fit it.");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const saveDreamTrip = () => {
    try {
      const key = "tripbalancing_dream_trips";
      const existing = JSON.parse(localStorage.getItem(key) || "[]");
      const record = {
        destination: destination.trim(),
        origin: origin.trim(),
        travelers,
        travelStyle,
        startDate,
        endDate,
        plannedBudget: fixedBudgetAmount,
        minimumBudget: feasibility ? formatFeasibilityMoney(feasibility.minimumBudget) : undefined,
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem(key, JSON.stringify([record, ...existing].slice(0, 50)));
      setDreamTripSaved(true);
    } catch {
      setError("We could not save this Dream Trip on this device.");
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950 sm:p-6">
      {error && (
        <div
          ref={errorRef}
          tabIndex={-1}
          aria-live="assertive"
          className={`rounded-2xl border bg-rose-50/70 p-4 text-sm text-rose-800 outline-none transition-all duration-300 dark:bg-rose-950/10 dark:text-rose-300 ${
            errorHighlight
              ? "border-rose-400 ring-4 ring-rose-400/20 shadow-lg"
              : "border-rose-100 dark:border-rose-900/30"
          }`}
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 flex-shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-black">We could not complete that action</p>
              <p className="mt-1">{error}</p>
              {planningMode === "help_choose" && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={getDestinationRecommendations}
                    disabled={recommendationLoading || loading}
                    className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-black text-white disabled:opacity-50"
                  >
                    Try Again
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlanningMode("known_destination")}
                    className="rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-black text-rose-700 dark:border-rose-900/40 dark:bg-slate-950 dark:text-rose-300"
                  >
                    ← Back
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {feasibility && !feasibility.feasible && (
        <section
          ref={feasibilityRef}
          tabIndex={-1}
          aria-live="assertive"
          className={`rounded-3xl border bg-gradient-to-br from-amber-50 to-orange-50 p-5 shadow-sm outline-none transition-all duration-500 dark:from-amber-950/20 dark:to-orange-950/10 sm:p-6 ${
            feasibilityHighlight
              ? "border-amber-400 ring-4 ring-amber-400/25 shadow-[0_0_0_8px_rgba(251,191,36,0.08)] scale-[1.01]"
              : "border-amber-300/70 dark:border-amber-800/50"
          }`}
        >
          <div className="flex flex-col gap-5">
            <div className="flex items-start gap-3">
              <div className="rounded-2xl bg-amber-500/15 p-2.5 text-amber-700 dark:text-amber-400">
                <AlertCircle className="h-6 w-6" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-black uppercase tracking-[0.16em] text-amber-700 dark:text-amber-400">Budget Check</p>
                <h3 className="mt-1 text-xl font-black text-slate-900 dark:text-white">This trip is not realistic with the current budget</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  We stopped generation before creating impossible prices. For {destination}, your current budget covers about {feasibility.budgetCoveragePercent}% of the minimum realistic estimate.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-2xl border border-white/70 bg-white/80 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Your Budget</span>
                <strong className="mt-1 block text-base text-slate-900 dark:text-white">{formatFeasibilityMoney(feasibility.userBudget)}</strong>
              </div>
              <div className="rounded-2xl border border-white/70 bg-white/80 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Minimum Realistic</span>
                <strong className="mt-1 block text-base text-slate-900 dark:text-white">{formatFeasibilityMoney(feasibility.minimumBudget)}</strong>
              </div>
              <div className="rounded-2xl border border-white/70 bg-white/80 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Recommended</span>
                <strong className="mt-1 block text-base text-teal-700 dark:text-teal-400">{formatFeasibilityMoney(feasibility.recommendedBudget)}</strong>
              </div>
              <div className="rounded-2xl border border-rose-100 bg-rose-50/80 p-3 dark:border-rose-900/30 dark:bg-rose-950/20">
                <span className="text-[10px] font-black uppercase tracking-wider text-rose-500">Shortfall</span>
                <strong className="mt-1 block text-base text-rose-700 dark:text-rose-400">{formatFeasibilityMoney(feasibility.shortfall)}</strong>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <button type="button" onClick={useMinimumBudget} className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-black text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100">Increase Budget</button>
              <button type="button" onClick={chooseAnotherStyle} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-black text-slate-700 transition hover:border-teal-300 hover:text-teal-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">Change Travel Style</button>
              <button type="button" onClick={findSimilarDestinations} className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-black text-teal-700 transition hover:bg-teal-100 dark:border-teal-900 dark:bg-teal-950/30 dark:text-teal-400">Find Similar Destinations</button>
              <button type="button" onClick={saveDreamTrip} className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-black text-amber-700 transition hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-400">{dreamTripSaved ? "✓ Dream Trip Saved" : "Save as Dream Trip"}</button>
            </div>
          </div>
        </section>
      )}

      <section className="space-y-4 border-b border-slate-100 pb-6 dark:border-slate-900">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-teal-600 dark:text-teal-400">Plan your trip</p>
          <h2 className="mt-1 text-2xl font-black tracking-tight text-slate-900 dark:text-white">How would you like to start?</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Choose a destination or let TripBalancing match one to your time and budget.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => { setPlanningMode("known_destination"); setRecommendations([]); setDestination(""); setDestinationConfirmed(false); }} className={`flex min-h-[92px] items-center gap-3 rounded-2xl border-2 p-3 text-left transition hover:-translate-y-0.5 ${planningMode === "known_destination" ? "border-teal-500 bg-teal-50 dark:bg-teal-950/20" : "border-slate-200 dark:border-slate-800"}`}>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-500 text-xl text-white">📍</div><div><div className="font-black text-slate-900 dark:text-white">I Know My Destination</div><p className="mt-1 text-xs text-slate-500">Plan the complete trip for a place you selected.</p></div>
          </button>
          <button type="button" onClick={() => { setPlanningMode("help_choose"); setDestination(""); setDestinationConfirmed(false); }} className={`flex min-h-[92px] items-center gap-3 rounded-2xl border-2 p-3 text-left transition hover:-translate-y-0.5 ${planningMode === "help_choose" ? "border-fuchsia-500 bg-fuchsia-50 dark:bg-fuchsia-950/20" : "border-slate-200 dark:border-slate-800"}`}>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-xl dark:bg-violet-950/50">✨</div><div><div className="font-black text-slate-900 dark:text-white">Help Me Choose</div><p className="mt-1 text-xs text-slate-500">Get destination matches from your time, budget and interests.</p></div>
          </button>
        </div>
      </section>

      {planningMode === "help_choose" && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/40">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-fuchsia-600 dark:text-fuchsia-400">Help Me Choose</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Tell us your time, budget and preferences. We’ll recommend destinations that fit.</p>
          </div>
          <button
            type="button"
            onClick={() => { setPlanningMode("known_destination"); setRecommendations([]); setError(null); }}
            className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-black text-slate-700 transition hover:border-teal-400 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
          >
            ← Back
          </button>
        </div>
      )}

      <section id="wizard-location" className="grid gap-4 md:grid-cols-2">
        <LocationAutocomplete
          label="Travelling from"
          icon={<PlaneTakeoff className="h-4 w-4 text-violet-500" />}
          value={origin}
          confirmed={originConfirmed}
          placeholder="Start typing: Mumbai, London, New York..."
          onChange={(value) => { setOrigin(value); setOriginConfirmed(false); setFeasibility(null); }}
          onSelect={(suggestion: LocationSuggestion) => { setOrigin(suggestion.canonicalName); setOriginConfirmed(true); setError(null); }}
        />
        {planningMode === "known_destination" ? (
          <LocationAutocomplete
            label="Destination"
            icon={<MapPin className="h-4 w-4 text-teal-500" />}
            value={destination}
            confirmed={destinationConfirmed}
            placeholder="Start typing: Jaipur, Paris, Bali..."
            onChange={(value) => { setDestination(value); setDestinationConfirmed(false); setFeasibility(null); }}
            onSelect={(suggestion: LocationSuggestion) => { setDestination(suggestion.canonicalName); setDestinationConfirmed(true); setError(null); }}
          />
        ) : (
          <FieldLabel icon={<Compass className="h-4 w-4 text-fuchsia-500" />} label="Trip scope">
            <div className="grid grid-cols-3 gap-2">{(["Domestic", "International", "Both"] as const).map((scope) => <ChoiceButton key={scope} selected={tripScope === scope} onClick={() => setTripScope(scope)}>{scope}</ChoiceButton>)}</div>
          </FieldLabel>
        )}
      </section>

      {planningMode === "known_destination" && (
        <div className="flex flex-wrap gap-2">{POPULAR_DESTINATIONS.map((item) => <button key={item.name} type="button" onClick={() => { setDestination(item.name); setDestinationConfirmed(true); setError(null); }} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-900 dark:text-slate-400">{item.icon} {item.name}</button>)}</div>
      )}

      <section id="wizard-travelers" className="space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">Who is travelling?</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{TRAVELER_TYPES.map((item) => <ChoiceButton key={item.name} selected={travelerType === item.name} onClick={() => selectTravelerType(item.name)}><span className="mr-1">{item.icon}</span>{item.name}</ChoiceButton>)}</div>
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">Traveller type personalizes the itinerary; it does not add an automatic price premium. The budget changes when real cost inputs change, such as party size, dates, travel style, room occupancy or verified fares. Business class, child discounts and special room rates are not assumed without details.</p>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <FieldLabel label="Children's ages (optional)">
          <input type="text" value={childrenAgesInput} onChange={(event) => setChildrenAgesInput(event.target.value)} placeholder="e.g. 4, 9" className="input-field" />
          <p className="text-[11px] text-slate-500">Children are included in the traveler count. Ages guide itinerary planning and Agoda occupancy pricing. No unverified discounts are assumed.</p>
        </FieldLabel>
        <FieldLabel label="Rooms required (optional)">
          <input type="number" min="1" max={travelers} value={roomCountInput} onChange={(event) => setRoomCountInput(event.target.value)} placeholder={String(Math.ceil(travelers / 2)) + " standard estimate"} className="input-field" />
          <p className="text-[11px] text-slate-500">Leave blank to estimate two travelers per room.</p>
        </FieldLabel>
        <FieldLabel label="Quoted round-trip airfare total (optional)">
          <input type="number" min="1" value={quotedAirfareInput} onChange={(event) => setQuotedAirfareInput(event.target.value)} placeholder={budgetCurrency + " total for all travelers"} className="input-field" />
          <p className="text-[11px] text-slate-500">Enter a current quote for the whole party; it replaces the generic airfare estimate.</p>
        </FieldLabel>
      </section>

      <section id="travel-style-section" className="space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">Select your travel style</p>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(125px,1fr))] gap-3">{TRAVEL_STYLES.map((item) => <button key={item.name} type="button" onClick={() => selectTravelStyle(item.name)} title={item.description} className={`min-h-[112px] rounded-2xl border-2 p-3 text-center transition ${travelStyle === item.name ? "border-teal-500 bg-teal-50 text-teal-700 dark:bg-teal-950/20 dark:text-teal-300" : "border-slate-100 bg-slate-50/50 text-slate-600 dark:border-slate-900 dark:bg-slate-900/30 dark:text-slate-400"}`}><div className="text-xl">{item.icon}</div><div className="mt-1 text-sm font-bold">{item.name}{item.name === "Smart Luxury" && <span className="ml-1 text-[9px] text-fuchsia-500">NEW</span>}</div><p className="mt-1 text-[10px] leading-tight opacity-75">{item.description}</p></button>)}</div>
      </section>

      <section id="wizard-budget" className="space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">Budget mode</p>
        <div className="grid gap-3 md:grid-cols-2">
          <ChoiceButton selected={budgetMode === "fixed"} onClick={() => setBudgetMode("fixed")}>💳 I have a fixed budget</ChoiceButton>
          <ChoiceButton selected={recommendBudget} onClick={() => setBudgetMode("recommended")}>✨ Recommend the ideal budget</ChoiceButton>
        </div>
        {travelStyle === "Smart Luxury" && <p className="rounded-xl border border-fuchsia-200 bg-fuchsia-50 p-3 text-xs text-fuchsia-700 dark:border-fuchsia-900/40 dark:bg-fuchsia-950/20 dark:text-fuchsia-300">Smart Luxury finds the best premium value. Use a fixed maximum budget or let TripBalancing recommend the ideal budget.</p>}
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <FieldLabel icon={<Calendar className="h-4 w-4 text-teal-500" />} label="Start date"><input type="date" value={startDate} onChange={(event) => handleStartDateChange(event.target.value)} min={new Date().toISOString().split("T")[0]} className="input-field" /></FieldLabel>
        <FieldLabel icon={<Calendar className="h-4 w-4 text-teal-500" />} label="Trip duration"><input type="number" min="1" max="365" value={travelDays} onChange={(event) => handleTravelDaysChange(event.target.value)} placeholder="Number of days" className="input-field" /></FieldLabel>
        <FieldLabel icon={<Calendar className="h-4 w-4 text-teal-500" />} label="End date"><input type="date" value={endDate} onChange={(event) => handleEndDateChange(event.target.value)} min={startDate || new Date().toISOString().split("T")[0]} className="input-field" /></FieldLabel>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        {!recommendBudget ? (
          <FieldLabel icon={budgetCurrency === "INR" ? <IndianRupee className="h-4 w-4 text-teal-500" /> : <DollarSign className="h-4 w-4 text-teal-500" />} label="Maximum total trip budget">
            <div className="flex gap-2">
              <select value={budgetCurrency} onChange={(event) => { setBudgetCurrency(event.target.value as BudgetCurrency); setFeasibility(null); }} className="input-field max-w-[135px] font-bold" aria-label="Budget currency">
                <option value="INR">₹ INR</option><option value="USD">$ USD</option><option value="AED">AED</option><option value="EUR">€ EUR</option><option value="GBP">£ GBP</option><option value="JPY">¥ JPY</option>
              </select>
              <input type="number" min="1" value={budgetVal} onChange={(event) => setBudgetVal(event.target.value)} className="input-field" />
            </div>
          </FieldLabel>
        ) : <div className="rounded-2xl border border-teal-200 bg-teal-50 p-4 text-sm text-teal-700 dark:border-teal-900/40 dark:bg-teal-950/20 dark:text-teal-300"><div className="flex flex-wrap items-center justify-between gap-3"><div><Sparkles className="mb-2 h-5 w-5" /><strong>AI budget recommendation enabled.</strong><p className="mt-1 text-xs opacity-80">You will receive minimum practical, recommended and premium estimates in your selected currency.</p></div><select value={budgetCurrency} onChange={(event) => setBudgetCurrency(event.target.value as BudgetCurrency)} className="rounded-xl border border-teal-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 dark:border-teal-800 dark:bg-slate-900 dark:text-white" aria-label="Recommended budget currency"><option value="INR">₹ INR</option><option value="USD">$ USD</option><option value="AED">AED</option><option value="EUR">€ EUR</option><option value="GBP">£ GBP</option><option value="JPY">¥ JPY</option></select></div></div>}
        <FieldLabel icon={<Users className="h-4 w-4 text-teal-500" />} label="Number of travelers">
          <div className="flex items-center gap-3">
            <button type="button" disabled={travelers <= minimumTravelersForType} onClick={() => setTravelers((value) => Math.max(minimumTravelersForType, value - 1))} className="counter-btn disabled:cursor-not-allowed disabled:opacity-40" aria-label="Decrease travelers">−</button>
            <input type="text" inputMode="numeric" value={travelers} readOnly aria-label="Number of travelers" className="input-field cursor-default text-center font-bold" />
            <button type="button" disabled={travelerType === "Solo"} onClick={() => setTravelers((value) => travelerType === "Solo" ? 1 : Math.min(50, value + 1))} className="counter-btn disabled:cursor-not-allowed disabled:opacity-40" aria-label="Increase travelers">+</button>
          </div>
        </FieldLabel>
      </section>

      {planningMode === "help_choose" && (
        <section id="wizard-preferences" className="space-y-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-900/40">
          <h3 className="font-black text-slate-900 dark:text-white">Destination preferences</h3>
          <div className="grid gap-4 md:grid-cols-3"><FieldLabel label="Trip purpose"><select value={tripPurpose} onChange={(event) => setTripPurpose(event.target.value)} className="input-field"><option>Vacation</option><option>Weekend Trip</option><option>Honeymoon</option><option>Birthday</option><option>Anniversary</option><option>Friends Reunion</option><option>Relaxation</option><option>Food Tour</option><option>Adventure</option><option>Pilgrimage</option></select></FieldLabel><FieldLabel label="Preferred weather"><select value={preferredWeather} onChange={(event) => setPreferredWeather(event.target.value)} className="input-field"><option>Any</option><option>Sunny</option><option>Cold</option><option>Mild</option><option>Rainy</option><option>Snow</option></select></FieldLabel><FieldLabel label="Visited-place rule"><select value={revisitPreference} onChange={(event) => setRevisitPreference(event.target.value as RevisitPreference)} className="input-field"><option value="new_only">New places only</option><option value="allow_revisit">New + visited places</option><option value="favorites_only">Revisit favourites</option></select></FieldLabel></div>
          <div><p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">What do you enjoy?</p><div className="flex flex-wrap gap-2">{INTERESTS.map((interest) => <button key={interest} type="button" onClick={() => toggleInterest(interest)} className={`rounded-full border px-3 py-2 text-xs font-semibold ${selectedInterests.includes(interest) ? "border-fuchsia-500 bg-fuchsia-500 text-white" : "border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"}`}>{selectedInterests.includes(interest) && <Check className="mr-1 inline h-3 w-3" />}{interest}</button>)}</div></div>
          <FieldLabel label="Places already visited"><div className="flex gap-2"><input value={visitedInput} onChange={(event) => setVisitedInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addVisitedDestination(); } }} placeholder="Type Goa, Jaipur, Dubai..." className="input-field" /><button type="button" onClick={addVisitedDestination} className="rounded-2xl bg-slate-900 px-4 font-bold text-white dark:bg-white dark:text-slate-900">Add</button></div></FieldLabel>
          {visitedDestinations.length > 0 && <div className="flex flex-wrap gap-2">{visitedDestinations.map((place) => <button key={place} type="button" onClick={() => setVisitedDestinations((current) => current.filter((item) => item !== place))} className="rounded-full bg-slate-200 px-3 py-1 text-xs dark:bg-slate-800">{place} ×</button>)}</div>}
          <button type="button" onClick={getDestinationRecommendations} disabled={recommendationLoading || loading} className="w-full rounded-2xl bg-gradient-to-r from-fuchsia-500 to-violet-500 py-4 font-bold text-white disabled:opacity-50">{recommendationLoading ? "Finding your best destinations..." : "✨ Recommend Destinations"}</button>
        </section>
      )}

      {recommendations.length > 0 && (
        <section ref={recommendationsRef} tabIndex={-1} id="wizard-results" className="space-y-3 outline-none"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Best matches</p><h3 className="text-xl font-black">Select one destination to continue</h3></div><div className="grid gap-4 md:grid-cols-3">{recommendations.map((item, index) => <button key={`${item.destination}-${index}`} type="button" onClick={() => { setDestination(item.destination); setDestinationConfirmed(true); setError(null); }} className={`rounded-2xl border-2 p-5 text-left transition ${destination === item.destination ? "border-teal-500 bg-teal-50 dark:bg-teal-950/20" : "border-slate-200 dark:border-slate-800"}`}><div className="flex items-center justify-between"><span className="font-black">{index + 1}. {item.destination}</span><span className="rounded-full bg-teal-100 px-2 py-1 text-xs font-black text-teal-700">{item.matchScore}%</span></div><p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{item.whyItFits}</p><p className="mt-3 text-xs font-bold text-slate-500">Estimated: {item.estimatedCostRange}</p><p className="mt-1 text-xs text-slate-500">Best for: {item.bestFor.join(", ")}</p></button>)}</div></section>
      )}

      <button type="submit" disabled={loading || recommendationLoading || (planningMode === "help_choose" && !destination)} className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-500 py-4 text-base font-bold text-white shadow-md transition hover:shadow-lg disabled:opacity-50">{loading ? <><span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />Consulting AI Travel Expert...</> : <><Sparkles className="h-5 w-5" />{planningMode === "help_choose" ? "Build Trip for Selected Destination" : "Generate Itinerary with AI"}</>}</button>
    </form>
  );
}

function FieldLabel({ label, icon, children }: { label: string; icon?: ReactNode; children: ReactNode }) {
  // This is intentionally a div rather than a <label>. Some fields contain multiple
  // interactive controls (for example the traveler +/- buttons). Wrapping those in
  // one label makes a click on empty space activate the first control automatically.
  return <div className="block space-y-2"><div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">{icon}{label}</div>{children}</div>;
}

function ChoiceButton({ selected, onClick, children }: { key?: string; selected: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" onClick={onClick} className={`rounded-xl border-2 px-3 py-3 text-sm font-bold transition ${selected ? "border-teal-500 bg-teal-50 text-teal-700 dark:bg-teal-950/20 dark:text-teal-300" : "border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"}`}>{children}</button>;
}
