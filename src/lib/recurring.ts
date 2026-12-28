import { appendOp, getProjectionState, getSyncSession } from './sync';
import {
  buildSettledTransactionIds,
  formatDateOnly,
  generateOccurrencesUntil,
  isRecurringConfigured,
  parseDateOnlyToMillis,
  recurringOccurrenceId,
} from './recurring-schedule';

let autoRunInFlight = false;

export async function runDueRecurringAutoLaunch(uid: string, nowMs: number = Date.now()): Promise<number> {
  if (autoRunInFlight) return 0;
  autoRunInFlight = true;
  try {
    const session = getSyncSession(uid);
    if (!session) return 0;
    const state = await getProjectionState(uid);
    const todayDate = formatDateOnly(new Date(nowMs));
    const settledIds = buildSettledTransactionIds(state.expenses, state.incomes);
    let launched = 0;
    const ownAutoRecurrings = state.recurrents.filter(
      (recurring) =>
        !recurring.isDeleted &&
        recurring.profileId === session.profileId &&
        recurring.autoLaunch === true &&
        isRecurringConfigured(recurring)
    );
    for (const recurring of ownAutoRecurrings) {
      const occurrences = generateOccurrencesUntil(recurring, todayDate);
      for (const occurrence of occurrences) {
        if (occurrence.skipped || occurrence.effectiveDate > todayDate) continue;
        const transactionId = recurringOccurrenceId(recurring.id, occurrence.periodKey);
        if (settledIds.has(transactionId)) continue;
        const timestamp = parseDateOnlyToMillis(occurrence.effectiveDate);
        if (timestamp === null) continue;
        const entity = {
          id: transactionId,
          description: recurring.description,
          amount: recurring.amount,
          category: recurring.category,
          timestamp,
          profileId: session.profileId,
          walletId: recurring.walletId,
          isDeleted: false,
          updatedAt: timestamp,
          source: 'web',
          recurringId: recurring.id,
          periodKey: occurrence.periodKey,
        };
        await appendOp(
          uid,
          recurring.isExpense ? 'expense.create' : 'income.create',
          { entity },
          { opId: transactionId, clientTs: timestamp }
        );
        settledIds.add(transactionId);
        launched += 1;
      }
    }
    return launched;
  } finally {
    autoRunInFlight = false;
  }
}
