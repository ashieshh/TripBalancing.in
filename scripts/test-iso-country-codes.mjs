import assert from "node:assert/strict";
import { isIsoCountryCode, normalizeIsoCountryCode } from "../src/utils/isoCountryCodes.ts";

assert.equal(normalizeIsoCountryCode("IN"), "IN");
assert.equal(normalizeIsoCountryCode(" us "), "US");
assert.equal(isIsoCountryCode("GB"), true);
assert.equal(isIsoCountryCode("ZZ"), false);
assert.equal(isIsoCountryCode("USA"), false);
assert.equal(isIsoCountryCode("1N"), false);
assert.equal(isIsoCountryCode(""), false);
assert.equal(normalizeIsoCountryCode(null), null);
console.log("ISO country-code tests passed.");
