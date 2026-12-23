export type GeoapifyHoursStatus = "hours_available" | "hours_unknown";

export interface GeoapifyVenueHours {
  provider: "geoapify";
  placeId?: string;
  openingHours?: string;
  status: GeoapifyHoursStatus;
  retrievedAt: string;
  sourceUrl?: string;
}

const LOOKUP_TTL_MS = 6 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 2200;
const MAX_VENUES_PER_ITINERARY = 12;
const MAX_PARALLEL_LOOKUPS = 3;
const MIN_REQUEST_INTERVAL_MS = 220;
let nextRequestAt = 0;
const cache = new Map<string, { expiresAt: number; value: GeoapifyVenueHours }>();

function normalize(value: unknown): string {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function candidateVenueName(activity: any): string {
  const title = String(activity?.title || "").trim();
  return title.replace(/^(visit|explore|discover|tour of|guided tour of|stop at)\s+/i, "").trim();
}

export function isLikelyNamedAttraction(activity: any): boolean {
  const title = candidateVenueName(activity);
  if (title.length < 5 || title.length > 110) return false;
  if (/\b(breakfast|brunch|lunch|dinner|restaurant|cafe|coffee|snack|tasting|food tour|transfer|airport|hotel check|check in|checkout|shopping district|city centre|city center|neighbourhood walk|neighborhood walk|free time|leisure time)\b/i.test(title)) return false;
  if (/^(local|nearby|optional|flexible|private local|premium evening|relaxed evening)\b/i.test(title)) return false;
  return true;
}

function candidateMatches(activity: any, result: any, destination: string): boolean {
  const wanted = normalize(candidateVenueName(activity));
  const found = normalize(result?.name || result?.name_international?.default || "");
  if (!wanted || !found || found.length < 5) return false;
  const nameMatches = wanted === found || wanted.includes(found) || found.includes(wanted);
  if (!nameMatches) return false;
  const destinationCity = normalize(String(destination || "").split(",")[0]);
  const resultPlace = normalize([result?.city, result?.town, result?.state, result?.country, result?.formatted].filter(Boolean).join(" "));
  return !destinationCity || resultPlace.includes(destinationCity);
}

async function waitForGeoapifyRateSlot(): Promise<void> {
  const now = Date.now();
  const waitMs = Math.max(0, nextRequestAt - now);
  nextRequestAt = Math.max(now, nextRequestAt) + MIN_REQUEST_INTERVAL_MS;
  if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
}

async function geoapifyJson(url: URL, apiKey: string): Promise<any | null> {
  await waitForGeoapifyRateSlot();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    url.searchParams.set("apiKey", apiKey);
    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function lookupVenue(activity: any, destination: string, apiKey: string): Promise<GeoapifyVenueHours> {
  const title = candidateVenueName(activity);
  const cacheKey = `${normalize(title)}|${normalize(destination)}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const retrievedAt = new Date().toISOString();
  const unknown: GeoapifyVenueHours = { provider: "geoapify", status: "hours_unknown", retrievedAt };
  const searchUrl = new URL("https://api.geoapify.com/v1/geocode/search");
  searchUrl.searchParams.set("text", `${title}, ${destination}`);
  searchUrl.searchParams.set("format", "json");
  searchUrl.searchParams.set("limit", "5");
  const search = await geoapifyJson(searchUrl, apiKey);
  const results = Array.isArray(search?.results) ? search.results : [];
  const match = results.find((row: any) => candidateMatches(activity, row, destination));
  const placeId = String(match?.place_id || "").trim();
  if (!placeId) {
    cache.set(cacheKey, { expiresAt: Date.now() + 30 * 60 * 1000, value: unknown });
    return unknown;
  }

  const detailsUrl = new URL("https://api.geoapify.com/v2/place-details");
  detailsUrl.searchParams.set("id", placeId);
  detailsUrl.searchParams.set("features", "details");
  const details = await geoapifyJson(detailsUrl, apiKey);
  const feature = Array.isArray(details?.features)
    ? details.features.find((item: any) => item?.properties?.feature_type === "details") || details.features[0]
    : null;
  const props = feature?.properties || {};
  const openingHours = String(props.opening_hours || "").trim();
  const value: GeoapifyVenueHours = openingHours
    ? {
        provider: "geoapify",
        placeId,
        openingHours,
        status: "hours_available",
        retrievedAt,
        sourceUrl: String(props.website || "").trim() || undefined,
      }
    : { ...unknown, placeId };
  cache.set(cacheKey, { expiresAt: Date.now() + LOOKUP_TTL_MS, value });
  return value;
}

/**
 * Enriches a small, bounded set of specifically named itinerary attractions.
 * No API key means a safe no-op. Missing or ambiguous provider data remains unknown.
 */
export async function enrichItineraryWithGeoapifyHours<T extends any>(itinerary: T): Promise<T> {
  const apiKey = String(process.env.GEOAPIFY_API_KEY || "").trim();
  if (!apiKey || !itinerary || !Array.isArray((itinerary as any).days)) return itinerary;

  const destination = String((itinerary as any).destination || "").trim();
  if (!destination) return itinerary;
  const tasks: Array<{ activity: any }> = [];
  const seen = new Set<string>();
  for (const day of (itinerary as any).days) {
    for (const activity of Array.isArray(day?.activities) ? day.activities : []) {
      if (!isLikelyNamedAttraction(activity)) continue;
      const key = normalize(candidateVenueName(activity));
      if (!key || seen.has(key)) continue;
      seen.add(key);
      tasks.push({ activity });
      if (tasks.length >= MAX_VENUES_PER_ITINERARY) break;
    }
    if (tasks.length >= MAX_VENUES_PER_ITINERARY) break;
  }

  let cursor = 0;
  const workers = Array.from({ length: Math.min(MAX_PARALLEL_LOOKUPS, tasks.length) }, async () => {
    while (cursor < tasks.length) {
      const task = tasks[cursor++];
      const hours = await lookupVenue(task.activity, destination, apiKey);
      task.activity.venueAvailability = {
        ...(task.activity.venueAvailability && typeof task.activity.venueAvailability === "object" ? task.activity.venueAvailability : {}),
        ...hours,
      };
    }
  });
  await Promise.all(workers);
  return itinerary;
}

/** Test helper: clear process-local lookup cache between isolated test cases. */
export function clearGeoapifyHoursCacheForTests(): void {
  cache.clear();
  nextRequestAt = 0;
}
