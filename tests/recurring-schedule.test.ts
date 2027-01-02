import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateOccurrencesUntil,
  isRecurringConfigured,
  nextOccurrenceForDisplay,
  pendingOccurrencesForRecurring,
  pendingRecurringRows,
  quickConfirmations,
  buildSettledTransactionIds,
  postponedRows,
  recurringOccurrenceId,
  type RecurringScheduleInput,
} from '../src/lib/recurring-schedule';

function rec(partial: Partial<RecurringScheduleInput> & { id: string; startDate: string; recurrenceType: string }): RecurringScheduleInput {
  return { skippedPeriods: [], rescheduledDates: {}, ...partial };
}

test('monthly recurrence clamps to last day and keeps anchor day', () => {
  const item = rec({ id: 'r1', startDate: '2026-01-31', recurrenceType: 'Mensal' });
  const occurrences = generateOccurrencesUntil(item, '2026-04-30');
  assert.deepEqual(
    occurrences.map((o) => [o.periodKey, o.scheduledDate]),
    [
      ['2026-01', '2026-01-31'],
      ['2026-02', '2026-02-28'],
      ['2026-03', '2026-03-31'],
      ['2026-04', '2026-04-30'],
    ]
  );
});

test('weekly and annual recurrences generate deterministic period keys', () => {
  const weekly = generateOccurrencesUntil(rec({ id: 'w', startDate: '2026-12-28', recurrenceType: 'Semanal' }), '2027-01-11');
  assert.deepEqual(weekly.map((o) => o.periodKey), ['2026-12-28', '2027-01-04', '2027-01-11']);
  const annual = generateOccurrencesUntil(rec({ id: 'a', startDate: '2024-02-29', recurrenceType: 'Anual' }), '2028-12-31');
  assert.deepEqual(annual.map((o) => [o.periodKey, o.scheduledDate]), [
    ['2024', '2024-02-29'],
    ['2025', '2025-02-28'],
    ['2026', '2026-02-28'],
    ['2027', '2027-02-28'],
    ['2028', '2028-02-29'],
  ]);
});

test('pending occurrences ignore settled, skipped and future rescheduled ones', () => {
  const item = rec({
    id: 'r1',
    startDate: '2026-12-05',
    recurrenceType: 'Mensal',
    skippedPeriods: ['2026-12'],
    rescheduledDates: { '2027-01': '2027-02-10' },
  });
  const settled = new Set([recurringOccurrenceId('r1', '2026-11')]);
  assert.deepEqual(pendingOccurrencesForRecurring(item, settled, '2027-01-15').map((o) => o.periodKey), []);
  const feb = pendingOccurrencesForRecurring(item, settled, '2027-02-10');
  assert.deepEqual(feb.map((o) => [o.periodKey, o.effectiveDate]), [
    ['2027-01', '2027-02-10'],
    ['2027-02', '2027-02-05'],
  ]);
});

test('legacy recurring without wallet/start date is not configured', () => {
  assert.equal(isRecurringConfigured({ startDate: '', walletId: null, amount: 100 }), false);
  assert.equal(isRecurringConfigured({ startDate: '2026-12-05', walletId: null, amount: 100 }), false);
  assert.equal(isRecurringConfigured({ startDate: '2026-12-05', walletId: 'w1', amount: 100 }), true);
});

test('next occurrence skips settled and returns future date', () => {
  const item = rec({ id: 'r1', startDate: '2026-12-05', recurrenceType: 'Mensal' });
  const settled = new Set([recurringOccurrenceId('r1', '2026-12')]);
  const next = nextOccurrenceForDisplay(item, settled, '2026-12-20');
  assert.equal(next?.periodKey, '2027-01');
  assert.equal(next?.effectiveDate, '2027-01-05');
});

test('início passado aparece nos pendentes de todos os perfis visíveis, mesmo num registo importado sem carteira', () => {
  const base = { id:'a', profileId:'p', description:'Renda', category:'Casa', amount:100, isExpense:true,
    updatedAt:1, isDeleted:false, recurrenceType:'Mensal', startDate:'2026-12-05', walletId:'w' };
  const rows = pendingRecurringRows([base, {...base,id:'b',profileId:'q',walletId:null,startDate:'2026-12-02'},
    {...base,id:'gone',isDeleted:true}, {...base,id:'future',startDate:'2026-12-25'}], new Set(), '2026-12-20');
  assert.deepEqual(rows.map(row => row.recurring.id), ['b','a']);
  assert.equal(pendingRecurringRows([base], new Set(['rec-a-2026-12']), '2026-12-20').length, 0);
  assert.equal(pendingRecurringRows([base], new Set(), '2026-12-04').length, 0);
  assert.equal(pendingRecurringRows([base], new Set(), '2026-12-05').length, 1);
});

test('adiamento atravessa o mês, volta na data certa e não esconde o vencimento mensal seguinte', () => {
  const item = { id:'r', profileId:'p', description:'Renda', category:'Casa', amount:100, isExpense:true,
    updatedAt:1, isDeleted:false, recurrenceType:'Mensal', startDate:'2026-12-28', walletId:'w',
    rescheduledDates:{'2026-12':'2027-02-03'} };
  const paid = new Set(['rec-r-2027-01']);
  assert.equal(nextOccurrenceForDisplay(item,new Set(),'2026-12-29')?.effectiveDate,'2027-01-28');
  assert.equal(postponedRows([item],paid,'2027-02-02').length,1);
  assert.equal(pendingRecurringRows([item],paid,'2027-02-02').length,0);
  assert.equal(postponedRows([item],paid,'2027-02-03').length,0);
  assert.equal(pendingRecurringRows([item],paid,'2027-02-03')[0].occurrence.periodKey,'2026-12');
  assert.equal(pendingRecurringRows([item],paid,'2027-02-04').length,1);
  paid.add('rec-r-2026-12');
  assert.equal(pendingRecurringRows([item],paid,'2027-02-04').length,0);
  assert.equal(postponedRows([item],paid,'2027-02-02').length,0);
});

test('o painel e a agenda confirmam uma só ocorrência, apenas para o titular e com carteira ativa', () => {
  const rec = { id: 'net', profileId: 'p', description: 'Internet', category: 'Casa', amount: 500,
    isExpense: true, updatedAt: 1, isDeleted: false, recurrenceType: 'Mensal', startDate: '2026-01-05',
    walletId: 'a', skippedPeriods: ['2026-02'], rescheduledDates: { '2026-01': '2026-03-10' } };
  const wallet = { id: 'a', name: 'Caixa', currentBalance: 1500, profileId: 'p', updatedAt: 1, isDeleted: false };
  const today = '2026-03-11';
  const scheduled = [rec, { ...rec, id: 'other', profileId: 'q' }, { ...rec, id: 'old', walletId: 'b' }];
  const due = quickConfirmations(scheduled, new Set(), today, 'p', [wallet]);
  assert.deepEqual([...due.keys()], ['net']);
  assert.equal(due.get('net')?.wallet.id, 'a');
  assert.equal(due.get('net')?.occurrence.periodKey, '2026-03');
  const settled = buildSettledTransactionIds([{ id: recurringOccurrenceId('net', '2026-03') }], []);
  const next = quickConfirmations(scheduled, settled, today, 'p', [wallet]).get('net')!;
  assert.equal(next.occurrence.periodKey, '2026-01');
  assert.deepEqual(next.occurrence, pendingRecurringRows([rec], settled, today)[0].occurrence);
  settled.add(recurringOccurrenceId('net', next.occurrence.periodKey));
  assert.equal(quickConfirmations(scheduled, settled, today, 'p', [wallet]).size, 0);
  assert.equal(quickConfirmations(scheduled, new Set(), today, 'p', [{ ...wallet, isDeleted: true }]).size, 0);
});
