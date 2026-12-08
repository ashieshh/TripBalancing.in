import { LoggedExpense } from "../types";

export function parseExpenseAmount(input: string): number | null {
  const amount = Number(input.trim());
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

export interface ExpenseSettlement {
  from: string;
  to: string;
  amount: number;
}

export function calculateExpenseSettlements(
  participants: string[],
  expenses: LoggedExpense[]
): ExpenseSettlement[] {
  const names = [...new Set(participants.map((name) => name.trim()).filter(Boolean))];
  if (!names.length) return [];

  const balances = new Map<string, number>(names.map((name) => [name, 0]));

  for (const expense of expenses) {
    const amount = Number(expense.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const totalCents = Math.round(amount * 100);
    if (!Number.isSafeInteger(totalCents) || totalCents <= 0) continue;

    const payer = names.includes(expense.paidBy || "") ? expense.paidBy! : names[0];
    const selected = [...new Set((expense.splitAmong || names).filter((name) => names.includes(name)))];
    const sharedBy = selected.length ? selected : names;
    const baseShare = Math.floor(totalCents / sharedBy.length);
    let remainder = totalCents - baseShare * sharedBy.length;

    balances.set(payer, balances.get(payer)! + totalCents);
    for (const member of sharedBy) {
      const share = baseShare + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
      balances.set(member, balances.get(member)! - share);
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

  return settlements;
}
