import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../STEP13_FOREIGN_KEY_INDEXES.sql', import.meta.url), 'utf8');

const expected = [
  ['failed_admin_access_logs_user_id_idx', 'failed_admin_access_logs', 'user_id'],
  ['payments_user_id_idx', 'payments', 'user_id'],
  ['support_tickets_user_id_idx', 'support_tickets', 'user_id'],
  ['trip_reviews_user_id_idx', 'trip_reviews', 'user_id'],
  ['trip_share_links_trip_id_idx', 'trip_share_links', 'trip_id'],
  ['trips_user_id_idx', 'trips', 'user_id'],
];

for (const [index, table, column] of expected) {
  const statement = new RegExp(
    'create\\s+index\\s+if\\s+not\\s+exists\\s+' + index +
    '\\s+on\\s+public\\.' + table + '\\s*\\(' + column + '\\)',
    'i'
  );
  assert.match(sql, statement, `Missing expected index ${index}`);
}

assert.match(sql, /begin\\s*;/i, 'Migration must be transactional');
assert.match(sql, /commit\\s*;/i, 'Migration must commit');
assert.match(sql, /do\\s+NOT\\s+apply\\s+to\\s+production\\s+until\\s+separately\\s+approved/i);
assert.equal((sql.match(/create\\s+index/gi) ?? []).length, 6, 'Expected exactly six indexes');
assert.doesNotMatch(sql, /drop\\s+index|drop\\s+table|delete\\s+from|truncate\\s+/i);

console.log('Step 13 foreign-key index migration checks passed.');
