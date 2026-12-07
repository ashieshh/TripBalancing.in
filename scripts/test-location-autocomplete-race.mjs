import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/components/LocationAutocomplete.tsx", import.meta.url), "utf8");
const effectStart = source.indexOf("  useEffect(() => {\n    const query = value.trim();");
assert.notEqual(effectStart, -1, "location lookup effect must exist");
const effectEnd = source.indexOf("\n  }, [value, confirmed]);", effectStart);
assert.notEqual(effectEnd, -1, "location lookup effect must have a stable boundary");
const effect = source.slice(effectStart, effectEnd);

const requestGeneration = effect.indexOf("const currentRequest = ++requestId.current;");
const earlyReturn = effect.indexOf("if (confirmed || query.length < 2)");
assert.ok(requestGeneration >= 0 && earlyReturn > requestGeneration,
  "every value change must invalidate older requests before the short/confirmed-value early return");
assert.ok(effect.includes("setLoading(false);"),
  "short or confirmed values must clear the loading indicator");
assert.match(effect, /if \(currentRequest !== requestId\.current\) return;/,
  "stale responses must not update suggestions");
assert.match(effect, /if \(currentRequest === requestId\.current\) setLoading\(false\);/,
  "only the latest request may clear loading after completion");
console.log("Location autocomplete stale-response regression checks passed.");
