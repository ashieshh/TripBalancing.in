export interface AttractionClosureConflict {
  date: string;
  attraction: string;
  reason: string;
}

type ClosureRule = { names: RegExp; month: number; day: number; weekday?: number; reason: string };

const ROME_RULES: ClosureRule[] = [
  { names: /vatican museums?|sistine chapel/i, month: 1, day: 1, reason: "Closed on New Year's Day" },
  { names: /vatican museums?|sistine chapel/i, month: 1, day: 6, reason: "Closed for Epiphany" },
  { names: /colosseum|roman forum|palatine hill/i, month: 1, day: 1, reason: "Archaeological park closed on New Year's Day" },
  { names: /colosseum|roman forum|palatine hill/i, month: 12, day: 25, reason: "Archaeological park closed on Christmas Day" },
  { names: /galleria borghese/i, month: 1, day: 1, reason: "Gallery closed on New Year's Day" },
  { names: /galleria borghese/i, month: 12, day: 25, reason: "Gallery closed on Christmas Day" },
  { names: /galleria borghese|castel sant.?angelo/i, month: 0, day: 0, weekday: 1, reason: "Normally closed on Mondays" },
  { names: /pantheon/i, month: 1, day: 1, reason: "Closed on New Year's Day" },
  { names: /pantheon/i, month: 12, day: 25, reason: "Closed on Christmas Day" },
];

const asUtcDate = (value: unknown): Date | null => {
  const raw = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const date = new Date(`${raw}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === raw ? date : null;
};

/** Known fixed/weekly closure rules for selected Rome attractions. These are
 * deterministic safeguards, not a live opening-hours feed. Unknown venues and
 * exceptional closures must still be checked with the attraction before travel.
 */
export function findKnownAttractionClosureConflicts(itinerary: any): AttractionClosureConflict[] {
  const destination = String(itinerary?.destination ?? "").toLowerCase();
  if (!/\brome\b|\broma\b/.test(destination)) return [];
  const conflicts: AttractionClosureConflict[] = [];
  const seen = new Set<string>();
  const tripStart = asUtcDate(itinerary?.startDate);
  for (const [index, day] of (Array.isArray(itinerary?.days) ? itinerary.days : []).entries()) {
    const inferredDate = tripStart && Number.isFinite(Number(day?.dayNumber))
      ? new Date(tripStart.getTime() + (Math.max(1, Number(day.dayNumber)) - 1) * 86400000).toISOString().slice(0, 10)
      : tripStart && !day?.dayNumber
        ? new Date(tripStart.getTime() + index * 86400000).toISOString().slice(0, 10)
        : undefined;
    const date = asUtcDate(day?.date || day?.activityDate || inferredDate);
    if (!date) continue;
    const dateText = date.toISOString().slice(0, 10);
    const activities = Array.isArray(day?.activities) ? day.activities : [];
    for (const activity of activities) {
      const name = `${activity?.title ?? ""} ${activity?.location ?? ""} ${activity?.description ?? ""}`;
      for (const rule of ROME_RULES) {
        const matchesDate = rule.weekday !== undefined
          ? date.getUTCDay() === rule.weekday
          : date.getUTCMonth() + 1 === rule.month && date.getUTCDate() === rule.day;
        if (!matchesDate || !rule.names.test(name)) continue;
        const attraction = String(activity?.title || activity?.location || name).trim();
        const key = `${dateText}|${attraction.toLowerCase()}|${rule.reason}`;
        if (seen.has(key)) continue;
        seen.add(key);
        conflicts.push({ date: dateText, attraction, reason: rule.reason });
      }
    }
  }
  return conflicts;
}
