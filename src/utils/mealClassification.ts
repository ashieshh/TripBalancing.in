export type MealRole = "lunch" | "dinner" | "";

const text = (value: unknown): string => String(value ?? "").trim();
const timeMinutes = (value: unknown): number => {
  const raw = text(value).toUpperCase();
  const match = raw.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/);
  if (!match) return -1;
  let hour = Number(match[1]) % 12;
  if (match[3] === "PM") hour += 12;
  return hour * 60 + Number(match[2] || 0);
};

/**
 * Cuisine- and destination-neutral meal classification shared by every
 * itinerary repair path. A short tasting/food walk is not treated as a full
 * meal unless its own wording explicitly identifies it as lunch or dinner.
 */
export function classifyMealRole(activity: any): MealRole {
  const title = text(activity?.title);
  const description = text(activity?.description);
  const category = text(activity?.category || activity?.type || activity?.activityType || activity?.role);
  const combined = `${title} ${description} ${category}`;
  if (/\b(brunch|lunch)\b/i.test(title) || /\b(lunch|brunch)\b/i.test(category)) return "lunch";
  if (/\b(dinner|supper)\b/i.test(title) || /\b(dinner|supper)\b/i.test(category)) return "dinner";

  const minutes = timeMinutes(activity?.time);
  const duration = text(activity?.visitDuration || activity?.duration);
  const durationMatch = duration.match(/(\d+(?:\.\d+)?)\s*(h|hr|hour|min)/i);
  const durationMinutes = durationMatch
    ? Number(durationMatch[1]) * (/min/i.test(durationMatch[2]) ? 1 : 60)
    : 0;
  const explicitlyLight = /\b(tasting flight|food tasting|market tasting|food walk|food tour|street[- ]food tour|sampling stop|dessert stop|coffee stop)\b/i.test(combined);
  if (explicitlyLight && !/\b(full meal|complete meal|main course|multi[- ]course dinner|dinner menu|supper)\b/i.test(combined)) return "";

  const mealSignal = /\b(meal|main course|set menu|tasting menu|chef.?s menu|multi[- ]course|culinary experience|restaurant reservation|dining experience|regional cuisine)\b/i.test(combined);
  const substantialSignal = /\b(complete|substantial|full|multi[- ]course|main course|set menu|tasting menu|chef.?s menu)\b/i.test(combined);
  if (!mealSignal && !substantialSignal) return "";
  if (minutes >= 17 * 60 || (minutes >= 16 * 60 && (durationMinutes >= 90 || mealSignal || substantialSignal))) return "dinner";
  if (minutes >= 10 * 60 && minutes <= 15 * 60 && (mealSignal || substantialSignal)) return "lunch";
  return "";
}
