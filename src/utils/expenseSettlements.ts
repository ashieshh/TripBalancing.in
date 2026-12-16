import { LoggedExpense } from "../types";

/**
 * Parse a user-entered currency amount into a two-decimal number.
 * BigInt keeps the cents bound exact and rejects values that cannot be
 * represented safely by the integer-cent settlement engine.
 */
export function parseExpenseAmount(input: string): number | null {
  const value = input.trim();
  const match = /^(?:\+)?(?:(\d+)(?:\.(\d{0,2}))?|\.(\d{1,2}))$/.exec(value);
  if (!match) return null;

  const whole = match[1] || "0";
  if (whole.length > 14) return null;
  const fraction = match[2] ?? match[3] ?? "";
  const cents = BigInt(whole) * 100n + BigInt((fraction + "00").slice(0, 2));
  if (cents <= 0n || cents > BigInt(Number.MAX_SAFE_INTEGER)) return null;

  return Number(cents) / 100;
}

function getSafeExpenseCents(amount: unknown): number | null {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) return null;

  const scaledCents = numericAmount * 100;
  const totalCents = Math.round(scaledCents);
  if (
    !Number.isSafeInteger(totalCents) ||
    totalCents <= 0 ||
    Math.abs(scaledCents - totalCents) > 1e-7
  ) return null;

  return totalCents;
}

export interface ExpenseSettlement {
  from: string;
  to: string;
  amount: number;
}

export interface ExpenseSummary {
  /** Exact decimal total for all expenses actually included in settlement. */
  total: string;
  settlements: ExpenseSettlement[];
  /** Expenses accepted by the same per-entry validation and overflow checks as the balances. */
  acceptedExpenses: LoggedExpense[];
}

/**
 * Calculate the displayed expense total and settlements from one shared,
 * validated pass. This keeps ignored legacy entries and overflow-rejected
 * entries out of both figures.
 */
export function calculateExpenseSummary(
  participants: string[],
  expenses: LoggedExpense[]
): ExpenseSummary {
  const names = [...new Set(participants.map((name) => name.trim()).filter(Boolean))];
  if (!names.length) return { total: "0.00", settlements: [], acceptedExpenses: [] };

  const balances = new Map<string, number>(names.map((name) => [name, 0]));
  let acceptedTotalCents = 0n;
  const acceptedExpenses: LoggedExpense[] = [];

  for (const expense of expenses) {
    const totalCents = getSafeExpenseCents(expense.amount);
    if (totalCents === null) continue;

    const payer = names.includes(expense.paidBy || "") ? expense.paidBy! : names[0];
    const selected = [...new Set((expense.splitAmong || names).filter((name) => names.includes(name)))];
    const sharedBy = selected.length ? selected : names;
    const baseShare = Math.floor(totalCents / sharedBy.length);
    let remainder = totalCents - baseShare * sharedBy.length;

    // Apply each expense atomically so cumulative legacy data cannot overflow cents.
    const nextBalances = new Map(balances);
    nextBalances.set(payer, nextBalances.get(payer)! + totalCents);
    let safe = Number.isSafeInteger(nextBalances.get(payer));
    for (const member of sharedBy) {
      const share = baseShare + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
      const nextBalance = nextBalances.get(member)! - share;
      if (!Number.isSafeInteger(nextBalance)) safe = false;
      nextBalances.set(member, nextBalance);
    }
    if (safe) {
      for (const [name, cents] of nextBalances) balances.set(name, cents);
      acceptedTotalCents += BigInt(totalCents);
      acceptedExpenses.push(expense);
    }
  }

  const creditors = [...balances.entries()]
    .filter(([, cents]) => cents > 0)
    .map(([name, cents]) => ({ name, cents }));
  const debtors = [...balances.entries()]
    .filter(([, cents]) => cents < 0)
    .map(([name, cents]) => ({ name, cents: -cents }));
  const settlements: ExpenseSettlement[] = [];
  let creditorIndex = 0;
  let debtorIndex = 0;

  while (creditorIndex < creditors.length && debtorIndex < debtors.length) {
    const cents = Math.min(creditors[creditorIndex].cents, debtors[debtorIndex].cents);
    if (cents > 0) {
      settlements.push({
        from: debtors[debtorIndex].name,
        to: creditors[creditorIndex].name,
        amount: cents / 100
      });
    }
    creditors[creditorIndex].cents -= cents;
    debtors[debtorIndex].cents -= cents;
    if (creditors[creditorIndex].cents === 0) creditorIndex++;
    if (debtors[debtorIndex].cents === 0) debtorIndex++;
  }

  const total = String(acceptedTotalCents / 100n) + "." + (acceptedTotalCents % 100n).toString().padStart(2, "0");
  return { total, settlements, acceptedExpenses };
}

/** Return the validated total for one itinerary day using settlement rules. */
export function calculateExpenseDayTotal(
  participants: string[],
  expenses: LoggedExpense[],
  dayNumber: number
): string {
  return calculateExpenseSummary(
    participants,
    expenses.filter((expense) => expense.dayNumber === dayNumber)
  ).total;
}

export function calculateExpenseSettlements(
  participants: string[],
  expenses: LoggedExpense[]
): ExpenseSettlement[] {
  return calculateExpenseSummary(participants, expenses).settlements;
}
