import assert from "node:assert/strict";
import { buildExpenseSplitReportData } from "../src/utils/expenseSplitPdf.ts";
const participants = ["A", "B", "C", "D", "E"];
const expenses = [{
  id: "dinner", dayNumber: 1, category: "Food", amount: 5000,
  description: "Group Dinner", paidBy: "A", splitAmong: participants
}];
const report = buildExpenseSplitReportData(participants, expenses);
assert.equal(report.total, "5000.00");
assert.deepEqual(report.participants.map((person) => person.share), [1000, 1000, 1000, 1000, 1000]);
assert.deepEqual(report.participants.map((person) => person.paid), [5000, 0, 0, 0, 0]);
assert.deepEqual(report.participants.map((person) => person.net), [4000, -1000, -1000, -1000, -1000]);
assert.deepEqual(report.settlements, [
  { from: "B", to: "A", amount: 1000 },
  { from: "C", to: "A", amount: 1000 },
  { from: "D", to: "A", amount: 1000 },
  { from: "E", to: "A", amount: 1000 }
]);
const uneven = buildExpenseSplitReportData(["A", "B", "C"], [{
  id: "taxi", dayNumber: 1, category: "Transport", amount: 10,
  description: "Taxi", paidBy: "A", splitAmong: ["A", "B", "C"]
}]);
assert.deepEqual(uneven.participants.map((person) => person.share), [3.34, 3.33, 3.33]);

const maxSafeExpense = {
  id: "max-safe", dayNumber: 1, category: "Other",
  amount: Number.MAX_SAFE_INTEGER / 100,
  description: "Largest safe-cent expense", paidBy: "A", splitAmong: ["B"]
};
const invalidLegacyExpense = {
  id: "invalid-legacy", dayNumber: 1, category: "Food", amount: 1.234,
  description: "Invalid legacy amount", paidBy: "A", splitAmong: participants
};
const overflowRejectedExpense = {
  id: "overflow-rejected", dayNumber: 1, category: "Other", amount: 0.01,
  description: "Must not appear in PDF", paidBy: "A", splitAmong: ["B"]
};
const filtered = buildExpenseSplitReportData(
  ["A", "B"],
  [maxSafeExpense, invalidLegacyExpense, overflowRejectedExpense]
);
assert.equal(filtered.total, "90071992547409.91");
assert.deepEqual(filtered.expenses, [maxSafeExpense],
  "PDF expense details must include only entries accepted by settlement validation");
assert.equal(filtered.participants[0].paid, Number.MAX_SAFE_INTEGER / 100);
assert.equal(filtered.participants[1].share, Number.MAX_SAFE_INTEGER / 100);
assert.deepEqual(filtered.settlements, [
  { from: "B", to: "A", amount: Number.MAX_SAFE_INTEGER / 100 }
]);

console.log("Expense split PDF report calculations passed.");
