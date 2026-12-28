/**
 * Detect descriptive venue categories that are not identifiable restaurant names.
 * Keep them visible as ideas, but never present them as verified eatery recommendations.
 */
export function isGenericFoodVenue(value: unknown): boolean {
  const text = String(value ?? "").trim();
  if (!text) return true;
  return /^(?:(?:a|an|the)\s+)?(?:(?:well[- ]reviewed|established|traditional|authentic|reputable|local|popular|good|nearby)\s+)+(?:roman|regional|local|traditional|nearby)?\s*(?:restaurant|trattoria|osteria|pizzeria|cafe|café|eatery|food market|market)\b/i.test(text);
}
