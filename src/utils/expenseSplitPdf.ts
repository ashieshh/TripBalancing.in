import { jsPDF } from "jspdf";
import { Itinerary, LoggedExpense } from "../types";
import { calculateExpenseSummary } from "./expenseSettlements";

export interface ExpenseSplitParticipantReport {
  name: string;
  paid: number;
  share: number;
  net: number;
}
export interface ExpenseSplitReportData {
  total: string;
  participants: ExpenseSplitParticipantReport[];
  settlements: ReturnType<typeof calculateExpenseSummary>["settlements"];
}
const toCents = (amount: number): number | null => {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const cents = Math.round(amount * 100);
  return Number.isSafeInteger(cents) && Math.abs(amount * 100 - cents) < 1e-7 ? cents : null;
};

/** Build per-person figures with the same equal-split and cent-remainder rules as settlement calculation. */
export function buildExpenseSplitReportData(participants: string[], expenses: LoggedExpense[]): ExpenseSplitReportData {
  const names = [...new Set(participants.map((name) => name.trim()).filter(Boolean))];
  const paid = new Map(names.map((name) => [name, 0]));
  const shares = new Map(names.map((name) => [name, 0]));
  for (const expense of expenses) {
    const cents = toCents(Number(expense.amount));
    if (cents === null || !names.length) continue;
    const payer = names.includes(expense.paidBy || "") ? expense.paidBy! : names[0];
    const selected = [...new Set((expense.splitAmong || names).filter((name) => names.includes(name)))];
    const splitAmong = selected.length ? selected : names;
    paid.set(payer, (paid.get(payer) || 0) + cents);
    const baseShare = Math.floor(cents / splitAmong.length);
    let remainder = cents - baseShare * splitAmong.length;
    for (const name of splitAmong) {
      const share = baseShare + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
      shares.set(name, (shares.get(name) || 0) + share);
    }
  }
  const summary = calculateExpenseSummary(names, expenses);
  return {
    total: summary.total,
    settlements: summary.settlements,
    participants: names.map((name) => {
      const paidCents = paid.get(name) || 0;
      const shareCents = shares.get(name) || 0;
      return { name, paid: paidCents / 100, share: shareCents / 100, net: (paidCents - shareCents) / 100 };
    })
  };
}

export async function exportExpenseSplitPDF(itinerary: Itinerary, participants: string[], currencySymbol: string): Promise<{ blob: Blob; filename: string }> {
  const expenses = itinerary.loggedExpenses || [];
  const report = buildExpenseSplitReportData(participants, expenses);
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const left = 16;
  const right = 194;
  const width = right - left;
  let y = 18;
  const money = (amount: number | string) => currencySymbol + Number(amount).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const ensureSpace = (height: number) => {
    if (y + height > 276) {
      doc.addPage();
      y = 18;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text("TRIPBALANCING · EXPENSE SPLIT", left, 10);
      doc.setDrawColor(226, 232, 240);
      doc.line(left, 13, right, 13);
    }
  };
  const section = (heading: string) => {
    ensureSpace(13);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(13, 148, 136);
    doc.text(heading, left, y);
    y += 7;
  };

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 42, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(45, 212, 191);
  doc.text("TRIPBALANCING", left, 13);
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  doc.text("Expense Split Report", left, 24);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text((itinerary.destination || "Trip") + " · " + (itinerary.startDate || "") + " to " + (itinerary.endDate || ""), left, 33);
  y = 53;

  doc.setFillColor(240, 253, 250);
  doc.setDrawColor(153, 246, 228);
  doc.roundedRect(left, y - 5, width, 18, 2, 2, "FD");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text("TOTAL ACTUAL SHARED EXPENSES", left + 5, y + 1);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(15, 118, 110);
  doc.text(money(report.total), right - 5, y + 5, { align: "right" });
  y += 23;

  section("PARTICIPANT SUMMARY");
  // Column values represent right edges for numeric columns, keeping headings and figures aligned.
  const col = { participant: left, paid: 126, share: 160, net: right };
  doc.setFillColor(241, 245, 249);
  doc.rect(left, y - 4, width, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text("Participant", col.participant + 2, y + 1);
  doc.text("Paid", col.paid - 2, y + 1, { align: "right" });
  doc.text("Share", col.share - 2, y + 1, { align: "right" });
  doc.text("Net balance", col.net - 2, y + 1, { align: "right" });
  y += 9;
  report.participants.forEach((person) => {
    ensureSpace(9);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    doc.text(doc.splitTextToSize(person.name, 58)[0] || "—", col.participant + 2, y);
    doc.text(money(person.paid), col.paid - 2, y, { align: "right" });
    doc.text(money(person.share), col.share - 2, y, { align: "right" });
    doc.setFont("helvetica", "bold");
    doc.setTextColor(person.net >= 0 ? 13 : 190, person.net >= 0 ? 148 : 60, person.net >= 0 ? 136 : 60);
    doc.text((person.net >= 0 ? "+" : "-") + money(Math.abs(person.net)), col.net - 2, y, { align: "right" });
    y += 7;
    doc.setDrawColor(226, 232, 240);
    doc.line(left, y - 3, right, y - 3);
  });
  y += 4;

  section("EXPENSE DETAILS");
  [...expenses].sort((a, b) => a.dayNumber - b.dayNumber).forEach((expense) => {
    const payer = participants.includes(expense.paidBy || "") ? expense.paidBy! : (participants[0] || "—");
    const split = (expense.splitAmong?.length ? expense.splitAmong : participants).filter((name) => participants.includes(name));
    const details = expense.category + " · Day " + expense.dayNumber + " · Paid by " + payer + " · Split: " + (split.length ? split.join(", ") : "participants");
    const titleLines = doc.splitTextToSize(expense.description || "Expense", width - 42);
    const detailLines = doc.splitTextToSize(details, width - 8);
    const height = 5 + titleLines.length * 4 + detailLines.length * 3.5;
    ensureSpace(height);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.text(titleLines, left + 2, y);
    doc.setFontSize(8.5);
    doc.setTextColor(13, 148, 136);
    doc.text(money(expense.amount), right - 2, y, { align: "right" });
    y += titleLines.length * 4;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(detailLines, left + 2, y);
    y += detailLines.length * 3.5 + 4;
  });

  section("FINAL SETTLEMENT");
  if (report.settlements.length) {
    report.settlements.forEach((settlement) => {
      ensureSpace(9);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(30, 41, 59);
      doc.text(settlement.from + " pays " + settlement.to, left + 2, y);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(13, 148, 136);
      doc.text(money(settlement.amount), right - 2, y, { align: "right" });
      y += 8;
    });
  } else {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(report.total === "0.00" ? "No valid shared expenses are recorded." : "Everyone is settled up.", left + 2, y);
    y += 8;
  }

  ensureSpace(12);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text("This report reflects expenses recorded in TripBalancing. It is a calculation summary, not proof of payment.", left, y + 2, { maxWidth: width });
  doc.setFont("helvetica", "normal");
  doc.text("Generated " + new Date().toLocaleString("en-IN"), left, y + 7);
  const safeDestination = (itinerary.destination || "Trip").replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "Trip";
  return { blob: doc.output("blob") as Blob, filename: "TripBalancing_" + safeDestination + "_Expense_Split.pdf" };
}
