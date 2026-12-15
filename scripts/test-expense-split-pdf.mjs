import assert from "node:assert/strict";
import { buildExpenseSplitReportData } from "../src/utils/expenseSplitPdf.ts";
const participants = ["A", "B", "C", "D", "E"];
const expenses = [{
  id: "dinner", dayNumber: 1, category: "Food" as const, amount: 5000,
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
console.log("Expense split PDF report calculations passed.");
