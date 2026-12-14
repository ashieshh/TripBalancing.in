import assert from "node:assert/strict";
import { calculateExpenseSettlements, calculateExpenseSummary, calculateExpenseDayTotal, parseExpenseAmount } from "../src/utils/expenseSettlements.ts";

const settle = (participants, expenses) => calculateExpenseSettlements(participants, expenses);
assert.equal(parseExpenseAmount("125.50"), 125.5);
assert.equal(parseExpenseAmount(" 0.01 "), 0.01);
assert.equal(parseExpenseAmount(".5"), 0.5);
assert.equal(parseExpenseAmount("1."), 1);
assert.equal(parseExpenseAmount("12.3"), 12.3);
for (const invalid of [
  "", "0", "-1", "-0.01", "0.001", ".009", "1.234", "1e2", "1e999",
  "12abc", "Infinity", "NaN", "90071992547409.92"
]) {
  assert.equal(parseExpenseAmount(invalid), null, `invalid amount rejected: ${invalid}`);
}
assert.equal(parseExpenseAmount("90071992547409.91"), Number.MAX_SAFE_INTEGER / 100);
const expense = (amount, paidBy, splitAmong) => ({ id: "e1", dayNumber: 1, category: "Food", amount, description: "Test", paidBy, splitAmong });
assert.equal(calculateExpenseSummary(["A", "B"], [
  expense(10.01, "A", ["A", "B"]),
  expense(2.5, "A", ["A", "B"]),
  expense(0.001, "A", ["A", "B"]),
  expense(1.234, "A", ["A", "B"]),
  expense(-5, "A", ["A", "B"]),
  expense(Infinity, "A", ["A", "B"])
]).total, "12.51", "message totals must include only expenses accepted by settlements");
assert.equal(calculateExpenseSummary(["A", "B"], []).total, "0.00");
assert.equal(calculateExpenseDayTotal(["A", "B"], [
  expense(10.01, "A", ["A", "B"]),
  { ...expense(2.5, "A", ["A", "B"]), dayNumber: 2 },
  { ...expense(1.234, "A", ["A", "B"]), dayNumber: 1 }
], 1), "10.01", "day totals must exclude other days and invalid legacy amounts");

assert.equal(calculateExpenseSummary(["A", "B"], [
  expense(90071992547409.91, "A", ["B"]),
  expense(0.01, "A", ["B"])
]).total, "90071992547409.91", "overflow-rejected expenses must be excluded from the displayed total");


assert.deepEqual(settle(["A", "B"], [expense(100, "A", ["A", "B"])]), [{ from: "B", to: "A", amount: 50 }]);
assert.deepEqual(settle(["A", "B", "C"], [expense(10, "A", ["A", "B", "C"])]), [
  { from: "B", to: "A", amount: 3.33 },
  { from: "C", to: "A", amount: 3.33 }
], "fractional cents must be allocated deterministically and conserve the total");
assert.deepEqual(settle(["A", "B"], [expense(10.01, "A", ["B"])]), [{ from: "B", to: "A", amount: 10.01 }]);
assert.deepEqual(settle(["A", "B"], [expense(10, "unknown", ["A", "B"])]), [{ from: "B", to: "A", amount: 5 }], "unknown payer retains the existing first-participant fallback");
assert.deepEqual(settle([" A ", "B", "A"], [expense(9, "A", ["A", "B", "B"])]), [{ from: "B", to: "A", amount: 4.5 }], "duplicate participants and split members must not double count");
assert.deepEqual(settle(["A", "B"], [
  expense(Infinity, "A", ["A", "B"]),
  expense(-5, "A", ["A", "B"]),
  expense(NaN, "A", ["A", "B"]),
  expense(0.001, "A", ["A", "B"]),
  expense(1.234, "A", ["A", "B"]),
  expense(Number.MAX_SAFE_INTEGER, "A", ["A", "B"])
]), [], "invalid legacy amounts must be ignored safely");
assert.deepEqual(settle([], [expense(10, "A", ["A"])]), []);
assert.deepEqual(settle(["A", "B"], [expense(10, "A", ["A"]), expense(10, "B", ["B"])]), [], "self-paid individual expenses create no debt");
console.log("Expense split regression tests passed.");
