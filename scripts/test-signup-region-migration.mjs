import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sql = await readFile(
  new URL("../STEP5B_ACCOUNT_REGION_HARDENING.sql", import.meta.url),
  "utf8",
);

assert.match(sql, /create\s+or\s+replace\s+function\s+public\.handle_new_tripbalancing_user/i);
assert.match(sql, /security\s+definer/i);
assert.match(sql, /set\s+search_path\s*=\s*''/i);
assert.match(sql, /new\.raw_user_meta_data\s*->>\s*'country_code'/i);
assert.doesNotMatch(sql, /new\.raw_user_meta_data\s*->>\s*'pricing_region'/i);
assert.match(sql, /meta_region\s*:=\s*case\s+when\s+meta_country\s*=\s*'IN'\s+then\s+'IN'\s+else\s+'INTL'/i);
assert.match(sql, /meta_country\s*=\s*any\s*\(array\[/i);
assert.match(sql, /'IN'/);
assert.match(sql, /'US'/);
assert.match(sql, /on\s+conflict\s*\(id\)\s*do\s+update/i);
assert.match(sql, /do\s+not\s+run\s+against\s+production\s+until\s+separately\s+approved/i);

console.log("Signup pricing-region migration safety tests passed.");
