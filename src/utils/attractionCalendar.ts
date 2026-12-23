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

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const asUtcDate = (value: unknown): Date | null => {
  const raw = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const date = new Date(`${raw}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === raw ? date : null;
};

function explicitVenueClosure(activity: any, date: Date): string | undefined {
  const sources = [activity, activity?.venueAvailability, activity?.openingHoursData]
    .filter((value) => value && typeof value === "object");
  const dateText = date.toISOString().slice(0, 10);
  const weekday = date.getUTCDay();
  for (const source of sources) {
    const closures = Array.isArray(source.closures) ? source.closures : [];
    const dated = closures.find((item: any) => String(item?.date || item) === dateText);
    if (dated) return String(dated?.reason || "Venue is marked closed on this date by supplied venue data.");
    const closedDates = Array.isArray(source.closedDates) ? source.closedDates : Array.isArray(source.closureDates) ? source.closureDates : [];
    if (closedDates.map((item: any) => String(item?.date || item)).includes(dateText)) {
      const item = closedDates.find((entry: any) => String(entry?.date || entry) === dateText);
      return String(item?.reason || "Venue is marked closed on this date by supplied venue data.");
    }
    const weekly = Array.isArray(source.weeklyClosedDays) ? source.weeklyClosedDays : [];
    const closedWeekday = weekly.some((value: any) => {
      if (typeof value === "number") return value === weekday;
      const normalized = String(value || "").toLowerCase().slice(0, 3);
      return normalized === WEEKDAYS[weekday].slice(0, 3);
    });
    if (closedWeekday) return "Venue is marked closed on this weekday by supplied venue data.";
    const hours = source.openingHours;
    if (hours && typeof hours === "object" && !Array.isArray(hours)) {
      const value = hours[WEEKDAYS[weekday]] ?? hours[WEEKDAYS[weekday].slice(0, 3)];
      if (value === false || String(value || "").toLowerCase() === "closed") {
        return "Venue opening-hours data marks this weekday as closed.";
      }
    }
  }
  return undefined;
}

/**
 * Checks destination-independent, explicit venue closure metadata first.
 * The small Rome ruleset is retained as curated legacy knowledge; it is not
 * represented as worldwide coverage. Missing venue hours are unknown, never
 * interpreted as a closure. Providers can populate closures, closedDates,
 * weeklyClosedDays, or weekday-keyed openingHours on each activity.
 */
export function findKnownAttractionClosureConflicts(itinerary: any): AttractionClosureConflict[] {
  const destination = String(itinerary?.destination ?? "").toLowerCase();
  const conflicts: AttractionClosureConflict[] = [];
  const seen = new Set<string>();
  const tripStart = asUtcDate(itinerary?.startDate);
  for (const [index, day] of (Array.isArray(itinerary?.days) ? itinerary.days : []).entries()) {
    const inferredDate = tripStart
      ? new Date(tripStart.getTime() + (Math.max(1, Number(day?.dayNumber) || index + 1) - 1) * 86400000).toISOString().slice(0, 10)
      : undefined;
    const date = asUtcDate(day?.date || day?.activityDate || inferredDate);
    if (!date) continue;
    const dateText = date.toISOString().slice(0, 10);
    const activities = Array.isArray(day?.activities) ? day.activities : [];
    for (const activity of activities) {
      const name = `${activity?.title ?? ""} ${activity?.location ?? ""} ${activity?.description ?? ""}`;
      const attraction = String(activity?.title || activity?.location || name).trim();
      const explicitReason = explicitVenueClosure(activity, date);
      if (explicitReason) {
        const key = `${dateText}|${attraction.toLowerCase()}|${explicitReason}`;
        if (!seen.has(key)) {
          seen.add(key);
          conflicts.push({ date: dateText, attraction, reason: explicitReason });
        }
      }
      if (!/\brome\b|\broma\b/.test(destination)) continue;
      for (const rule of ROME_RULES) {
        const matchesDate = rule.weekday !== undefined
          ? date.getUTCDay() === rule.weekday
          : date.getUTCMonth() + 1 === rule.month && date.getUTCDate() === rule.day;
        if (!matchesDate || !rule.names.test(name)) continue;
        const key = `${dateText}|${attraction.toLowerCase()}|${rule.reason}`;
        if (seen.has(key)) continue;
        seen.add(key);
        conflicts.push({ date: dateText, attraction, reason: rule.reason });
      }
    }
  }
  return conflicts;
}

/** Relocate only confirmed closure conflicts; unknown hours are not guessed. */
export function repairKnownAttractionClosureConflicts(itinerary: any): any {
  if (!itinerary || !Array.isArray(itinerary.days)) return itinerary;
  const days = itinerary.days;
  const warnings: string[] = Array.isArray(itinerary.qualityWarnings) ? itinerary.qualityWarnings : [];
  const dateFor = (day: any, index: number): string | null => {
    const explicit = asUtcDate(day?.date || day?.activityDate);
    if (explicit) return explicit.toISOString().slice(0, 10);
    const start = asUtcDate(itinerary.startDate);
    if (!start) return null;
    const number = Number(day?.dayNumber);
    const offset = Number.isFinite(number) && number > 0 ? number - 1 : index;
    return new Date(start.getTime() + offset * 86400000).toISOString().slice(0, 10);
  };
  const conflictFor = (day: any, index: number, activity: any): AttractionClosureConflict | undefined => {
    const date = dateFor(day, index);
    if (!date) return undefined;
    return findKnownAttractionClosureConflicts({ ...itinerary, days: [{ ...day, date, activities: [activity] }] })[0];
  };
  for (let sourceIndex = 0; sourceIndex < days.length; sourceIndex++) {
    const source = days[sourceIndex];
    const originalActivities = Array.isArray(source?.activities) ? [...source.activities] : [];
    for (const activity of originalActivities) {
      const conflict = conflictFor(source, sourceIndex, activity);
      if (!conflict) continue;
      const originalDate = dateFor(source, sourceIndex) || conflict.date;
      const candidates = days.map((day: any, index: number) => ({ day, index }))
        .filter(({ index }) => index !== sourceIndex)
        .sort((a, b) => Math.abs(a.index - sourceIndex) - Math.abs(b.index - sourceIndex) || a.index - b.index);
      const target = candidates.find(({ day, index }) => {
        const existing = Array.isArray(day?.activities) ? day.activities : [];
        const activityName = (String(activity?.title || "") + " " + String(activity?.location || "")).toLowerCase().trim();
        if (existing.some((item: any) => (String(item?.title || "") + " " + String(item?.location || "")).toLowerCase().includes(activityName))) return false;
        return !conflictFor(day, index, activity);
      });
      source.activities = (Array.isArray(source.activities) ? source.activities : []).filter((item: any) => item !== activity);
      if (target) {
        const targetDate = dateFor(target.day, target.index);
        const moved = { ...activity, description: [String(activity?.description || "").trim(),
          "Rescheduled from " + originalDate + " because this attraction is known to be closed that day."].filter(Boolean).join(" ") };
        const targetActivities = Array.isArray(target.day.activities) ? target.day.activities : (target.day.activities = []);
        targetActivities.push(moved);
        warnings.push("Day " + (sourceIndex + 1) + ": " + String(activity?.title || conflict.attraction) + " was moved from " + originalDate + " to " + (targetDate || "another itinerary day") + " because of a known closure.");
      } else {
        warnings.push("Day " + (sourceIndex + 1) + ": " + String(activity?.title || conflict.attraction) + " was removed because it falls on a known closure and no open day is available in this itinerary.");
      }
    }
  }
  itinerary.qualityWarnings = [...new Set(warnings)];
  return itinerary;
}
