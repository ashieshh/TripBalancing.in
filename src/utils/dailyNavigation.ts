export const buildDailyDirectionsUrl = (
  activities: Array<{ location?: string | null; title?: string | null }> | null | undefined,
  destination: string
): string | null => {
  const destinationContext = String(destination || "").replace(/\\s+/g, " ").trim();
  const genericStop = /^(?:free time|leisure time|hotel rest|rest at hotel|return to hotel|hotel|lunch|dinner|breakfast|meal|food break|departure|depart|arrival|transfer|check[- ]?in|check[- ]?out|休憩|昼食|夕食)$/i;
  const stops = (Array.isArray(activities) ? activities : [])
    .map((activity) => String(activity?.location || "").replace(/\\s+/g, " ").trim())
    .filter((location) => location.length > 0 && !genericStop.test(location))
    .map((location) => destinationContext && !location.toLowerCase().includes(destinationContext.toLowerCase())
      ? `${location}, ${destinationContext}`
      : location);
  const uniqueStops = stops.filter((stop, index) => stops.indexOf(stop) === index);
  if (!uniqueStops.length) return null;
  if (uniqueStops.length === 1) {
    return `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: uniqueStops[0] }).toString()}`;
  }
  const params = new URLSearchParams({
    api: "1",
    origin: uniqueStops[0],
    destination: uniqueStops[uniqueStops.length - 1],
    travelmode: "walking"
  });
  if (uniqueStops.length > 2) params.set("waypoints", uniqueStops.slice(1, -1).slice(0, 8).join("|"));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
};
