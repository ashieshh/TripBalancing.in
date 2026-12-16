import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/utils/pdfGenerator.ts", import.meta.url), "utf8");

for (const landmark of ["tanah lot", "uluwatu", "tegallalang", "rice terrace"]) {
  assert.ok(source.toLowerCase().includes(landmark), `Missing destination-specific mapping for ${landmark}`);
}
for (const dish of ["dadar gulung", "satay", "babi guling", "gado-gado", "nasi goreng"]) {
  assert.ok(source.toLowerCase().includes(dish), `Missing dish-specific mapping for ${dish}`);
}
assert.match(source, /Unknown attraction names must not receive an unrelated landmark\/landscape photo/);
assert.match(source, /Unknown dishes must not be assigned arbitrary, potentially misleading food photos/);
assert.doesNotMatch(source, /return attractions\[sum % attractions\.length\]/);
assert.doesNotMatch(source, /return foods\[sum % foods\.length\]/);

console.log("Premium guide photo mapping regression tests passed.");
