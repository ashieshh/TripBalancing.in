import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../STEP13_FOREIGN_KEY_INDEXES.sql', import.meta.url), 'utf8');
const normalized = sql.toLowerCase().replace(/\s+/g, ' ');

const expected = [
  ['failed_admin_access_logs_user_id_idx', 'failed_admin_access_logs', 'user_id'],
  ['payments_user_id_idx', 'payments', 'user_id'],
  ['support_tickets_user_id_idx', 'support_tickets', 'user_id'],
  ['trip_reviews_user_id_idx', 'trip_reviews', 'user_id'],
  ['trip_share_links_trip_id_idx', 'trip_share_links', 'trip_id'],
  ['trips_user_id_idx', 'trips', 'user_id'],
];

for (const [index, table, column] of expected) {
  const statement = \`create index if not exists \${index} on public.\${table} (\${column})\`;
  assert.ok(normalized.includes(statement), \`Missing expected index \${index}\`);
}

assert.ok(normalized.includes('begin;'), 'Migration must be transactional');
assert.ok(normalized.includes('commit;'), 'Migration must commit');
assert.match(sql, /do NOT apply to production until separately approved/i);
assert.equal((normalized.match(/create index if not exists/g) ?? []).length, 6, 'Expected exactly six indexes');
assert.doesNotMatch(sql, /drop\s+index|drop\s+table|delete\s+from|truncate\s+/i);

console.log('Step 13 foreign-key index migration checks passed.');
