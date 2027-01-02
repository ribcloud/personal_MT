import type { Expense, Income, RecurringTransaction, Wallet } from '../types/index';

export interface RecurringOccurrence {
  periodKey: string;
  scheduledDate: string;
  effectiveDate: string;
  skipped: boolean;
  rescheduled: boolean;
}

export type RecurringScheduleInput = Pick<
  RecurringTransaction,
  'id' | 'recurrenceType' | 'startDate' | 'skippedPeriods' | 'rescheduledDates'
>;

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

export function formatDateOnly(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function isValidDateOnly(value: string | null | undefined): boolean {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function parseDateOnly(value: string | null | undefined): Date | null {
  if (!value || !isValidDateOnly(value)) return null;
  const [year, month, day] = value.trim().split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

export function parseDateOnlyToMillis(value: string | null | undefined): number | null {
  const date = parseDateOnly(value);
  return date ? date.getTime() : null;
}

export function millisToDateOnly(millis: number): string {
  return formatDateOnly(new Date(millis));
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

function clampedDate(year: number, monthIndex: number, anchorDay: number): string {
  const day = Math.min(anchorDay, daysInMonth(year, monthIndex));
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

export function recurringOccurrenceId(recurringId: string, periodKey: string): string {
  return `rec-${recurringId}-${periodKey}`;
}

export function isRecurringConfigured(
  recurring: Pick<RecurringTransaction, 'startDate' | 'walletId' | 'amount'>
): boolean {
  return (
    isValidDateOnly(recurring.startDate) &&
    typeof recurring.walletId === 'string' &&
    recurring.walletId.length > 0 &&
    Number(recurring.amount) > 0
  );
}

function withOverrides(recurring: RecurringScheduleInput, periodKey: string, scheduledDate: string): RecurringOccurrence {
  const skippedPeriods = Array.isArray(recurring.skippedPeriods) ? recurring.skippedPeriods : [];
  const rescheduled = recurring.rescheduledDates && typeof recurring.rescheduledDates === 'object'
    ? recurring.rescheduledDates[periodKey]
    : undefined;
  const rescheduledDate = isValidDateOnly(rescheduled) ? rescheduled!.trim() : null;
  return {
    periodKey,
    scheduledDate,
    effectiveDate: rescheduledDate ?? scheduledDate,
    skipped: skippedPeriods.includes(periodKey),
    rescheduled: rescheduledDate !== null,
  };
}

export function generateOccurrencesUntil(
  recurring: RecurringScheduleInput,
  endDate: string
): RecurringOccurrence[] {
  const start = parseDateOnly(recurring.startDate);
  if (!start || !isValidDateOnly(endDate)) return [];
  const result: RecurringOccurrence[] = [];
  const type = recurring.recurrenceType === 'Semanal'
    ? 'Semanal'
    : recurring.recurrenceType === 'Anual'
      ? 'Anual'
      : 'Mensal';

  if (type === 'Semanal') {
    for (let index = 0; index < 2000; index++) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index * 7, 12, 0, 0, 0);
      const dateText = formatDateOnly(date);
      if (dateText > endDate) break;
      result.push(withOverrides(recurring, dateText, dateText));
    }
    return result;
  }

  if (type === 'Anual') {
    const anchorMonth = start.getMonth();
    const anchorDay = start.getDate();
    for (let index = 0; index < 200; index++) {
      const year = start.getFullYear() + index;
      const dateText = clampedDate(year, anchorMonth, anchorDay);
      if (dateText > endDate) break;
      result.push(withOverrides(recurring, String(year), dateText));
    }
    return result;
  }

  const anchorDay = start.getDate();
  let year = start.getFullYear();
  let month = start.getMonth();
  for (let index = 0; index < 2000; index++) {
    const dateText = clampedDate(year, month, anchorDay);
    if (dateText > endDate) break;
    const periodKey = `${year}-${pad2(month + 1)}`;
    result.push(withOverrides(recurring, periodKey, dateText));
    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
  }
  return result;
}

export function pendingOccurrencesForRecurring(
  recurring: RecurringScheduleInput,
  settledIds: Set<string>,
  todayDate: string
): RecurringOccurrence[] {
  if (!isValidDateOnly(recurring.startDate)) return [];
  return generateOccurrencesUntil(recurring, todayDate).filter((occurrence) => {
    if (occurrence.skipped) return false;
    if (occurrence.effectiveDate > todayDate) return false;
    return !settledIds.has(recurringOccurrenceId(recurring.id, occurrence.periodKey));
  });
}

/** The projection already restricts visibility. Only the owner can settle a row. */
export function pendingRecurringRows(
  visible: RecurringTransaction[], settled: Set<string>, today: string
) {
  return visible.flatMap(recurring => {
    if (recurring.isDeleted || !(Number(recurring.amount) > 0)) return [];
    return pendingOccurrencesForRecurring(recurring, settled, today)
      .map(occurrence => ({ recurring, occurrence }));
  }).sort((a, b) => a.occurrence.effectiveDate.localeCompare(b.occurrence.effectiveDate)
    || a.recurring.description.localeCompare(b.recurring.description));
}

// One shortcut per template. Use the oldest effective due date, but keep the
// original period key so the agenda and automatic launch share the same ID.
export function quickConfirmations(
  visible: RecurringTransaction[], settled: Set<string>, today: string,
  profileId: string | null, wallets: Wallet[]
) {
  const result = new Map<string, { occurrence: RecurringOccurrence; wallet: Wallet }>();
  if (!profileId) return result;
  const active = new Map(wallets.filter(w => !w.isDeleted).map(w => [w.id, w]));
  const own = visible.filter(r => r.profileId === profileId && r.walletId && active.has(r.walletId));
  for (const { recurring, occurrence } of pendingRecurringRows(own, settled, today)) {
    const wallet = active.get(recurring.walletId!);
    if (wallet && !result.has(recurring.id)) result.set(recurring.id, { occurrence, wallet });
  }
  return result;
}

export function postponedRows(visible: RecurringTransaction[], settled: Set<string>, today: string) {
  return visible.flatMap(recurring => {
    if (recurring.isDeleted || !recurring.rescheduledDates || !Object.keys(recurring.rescheduledDates).length) return [];
    return generateOccurrencesUntil(recurring, today)
      .filter(o => o.rescheduled && !o.skipped && o.effectiveDate > today &&
        !settled.has(recurringOccurrenceId(recurring.id, o.periodKey)))
      .map(occurrence => ({ recurring, occurrence }));
  }).sort((a,b) => a.occurrence.effectiveDate.localeCompare(b.occurrence.effectiveDate));
}

export function nextOccurrenceForDisplay(
  recurring: RecurringScheduleInput,
  settledIds: Set<string>,
  todayDate: string,
  lookaheadDays = 400
): RecurringOccurrence | null {
  const start = parseDateOnly(recurring.startDate);
  if (!start || !isValidDateOnly(todayDate)) return null;
  const today = parseDateOnly(todayDate)!;
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + lookaheadDays, 12, 0, 0, 0);
  const all = generateOccurrencesUntil(recurring, formatDateOnly(end));
  return (
    all.sort((a,b) => a.effectiveDate.localeCompare(b.effectiveDate)).find((occurrence) => {
      if (occurrence.skipped) return false;
      if (occurrence.effectiveDate < todayDate) return false;
      return !settledIds.has(recurringOccurrenceId(recurring.id, occurrence.periodKey));
    }) ?? null
  );
}

export function buildSettledTransactionIds(
  expenses: Pick<Expense, 'id'>[],
  incomes: Pick<Income, 'id'>[]
): Set<string> {
  return new Set([...expenses.map((item) => item.id), ...incomes.map((item) => item.id)]);
}
