import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Trash2, Edit2, ArrowDownRight, ArrowUpRight, Play, Check, Clock, X } from 'lucide-react';
import { useSaveFeedback } from '../components/SaveFeedback';
import { useAuth } from '../contexts/AuthContext';
import {
  subscribeToList,
  createRecurring,
  updateRecurring,
  deleteRecurring,
  recordExpense,
  recordIncome,
  confirmRecurringOccurrence,
  skipRecurringOccurrence,
  rescheduleRecurringOccurrence,
} from '../lib/api';
import { Card, Button } from '../components/ui';
import { CategorySelect } from '../components/CategorySelect';
import { Expense, Income, RecurringTransaction, Wallet } from '../types';
import {
  buildSettledTransactionIds,
  formatDateOnly,
  isRecurringConfigured,
  nextOccurrenceForDisplay,
  parseDateOnly,
  pendingRecurringRows,
  postponedRows,
  pendingOccurrencesForRecurring,
  type RecurringOccurrence,
} from '../lib/recurring-schedule';

const CATEGORY_OPTIONS = [
  "Alimentação",
  "Casa",
  "Lazer",
  "Família",
  "Trabalho",
  "Salário",
  "Saúde",
  "Combustível",
  "Transporte",
  "Outros"
];

function formatDateLabel(value: string): string {
  const parts = value.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : value;
}

export default function Recurrents() {
  const { currentUser, activeProfile, profile, profiles, allowedActorProfileIds } = useAuth();
  const saved = useSaveFeedback();
  const [profileFilter, setProfileFilter] = useState('all');

  const [recurrents, setRecurrents] = useState<RecurringTransaction[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(CATEGORY_OPTIONS[0]);
  const [isExpense, setIsExpense] = useState(true);
  const [recurrenceType, setRecurrenceType] = useState('Mensal');
  const [walletId, setWalletId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [autoLaunch, setAutoLaunch] = useState(false);
  const [formError, setFormError] = useState('');

  const [confirming, setConfirming] = useState<{ recurring: RecurringTransaction; occurrence: RecurringOccurrence } | null>(null);
  const [confirmAmount, setConfirmAmount] = useState('');
  const [confirmDate, setConfirmDate] = useState('');
  const [confirmWalletId, setConfirmWalletId] = useState('');
  const [confirmError, setConfirmError] = useState('');

  const [rescheduling, setRescheduling] = useState<{ recurring: RecurringTransaction; occurrence: RecurringOccurrence } | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleError, setRescheduleError] = useState('');

  const currentProfileId = profile?.id ?? activeProfile?.id ?? null;
  const profileMap = Object.fromEntries(profiles.map((p) => [p.id, p]));
  const walletMap = Object.fromEntries(wallets.map((w) => [w.id, w]));
  const visibleRecurrents = useMemo(() => recurrents.filter((r) =>
    profileFilter === 'all' || r.profileId === profileFilter), [recurrents, profileFilter]);
  const filterProfiles = profiles.filter((p) => allowedActorProfileIds.includes(p.id));

  useEffect(() => {
    if (!currentUser) return;
    const uid = currentUser.uid;
    const unsubRecur = subscribeToList<RecurringTransaction>(uid, 'recurrents', setRecurrents);
    const unsubWallets = subscribeToList<Wallet>(uid, 'wallets', setWallets);
    const unsubExpenses = subscribeToList<Expense>(uid, 'expenses', setExpenses);
    const unsubIncomes = subscribeToList<Income>(uid, 'incomes', setIncomes);
    return () => {
      unsubRecur();
      unsubWallets();
      unsubExpenses();
      unsubIncomes();
    };
  }, [currentUser]);

  const [todayDate, setTodayDate] = useState(() => formatDateOnly(new Date()));
  useEffect(() => {
    const refresh = () => setTodayDate(formatDateOnly(new Date()));
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const settledIds = useMemo(() => buildSettledTransactionIds(expenses, incomes), [expenses, incomes]);
  const pendingItems = useMemo(() => pendingRecurringRows(visibleRecurrents, settledIds, todayDate),
    [visibleRecurrents, settledIds, todayDate]);

  const postponed = useMemo(() => postponedRows(visibleRecurrents, settledIds, todayDate),
    [visibleRecurrents, settledIds, todayDate]);

  const editing = recurrents.find(item => item.id === editingId);
  const dueCount = isModalOpen && startDate && startDate <= todayDate
    ? pendingOccurrencesForRecurring({
        id: editingId ?? 'preview', startDate, recurrenceType,
        skippedPeriods: editing?.skippedPeriods, rescheduledDates: editing?.rescheduledDates,
      }, settledIds, todayDate).length
    : null;

  const openNewModal = () => {
    setEditingId(null);
    setDescription('');
    setAmount('');
    setCategory(CATEGORY_OPTIONS[0]);
    setIsExpense(true);
    setRecurrenceType('Mensal');
    setWalletId(wallets[0]?.id ?? '');
    setStartDate(formatDateOnly(new Date()));
    setAutoLaunch(false);
    setFormError('');
    setIsModalOpen(true);
  };

  const openEditModal = (t: RecurringTransaction) => {
    setEditingId(t.id);
    setDescription(t.description);
    setAmount(t.amount.toString());
    setCategory(t.category);
    setIsExpense(t.isExpense);
    setRecurrenceType(t.recurrenceType);
    setWalletId(t.walletId ?? '');
    setStartDate(t.startDate || formatDateOnly(new Date()));
    setAutoLaunch(t.autoLaunch === true);
    setFormError('');
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingId(null);
    setDescription('');
    setAmount('');
    setCategory(CATEGORY_OPTIONS[0]);
    setIsExpense(true);
    setRecurrenceType('Mensal');
    setWalletId('');
    setStartDate('');
    setAutoLaunch(false);
    setFormError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setFormError('');
    const parsedAmount = parseFloat(amount.replace(',', '.'));
    if (!description.trim() || !category.trim() || !(parsedAmount > 0)) {
      setFormError('Indique descrição, categoria e um valor válido.');
      return;
    }
    if (!walletId) {
      setFormError('Escolha a carteira usada nos lançamentos.');
      return;
    }
    if (!parseDateOnly(startDate)) {
      setFormError('Indique uma data válida para o primeiro vencimento.');
      return;
    }
    const payload = {
      description: description.trim(),
      amount: parsedAmount,
      category: category.trim(),
      isExpense,
      recurrenceType,
      walletId,
      startDate,
      autoLaunch,
    };
    try {
      if (editingId !== null) {
        await updateRecurring(currentUser.uid, editingId, payload);
      } else {
        await createRecurring(currentUser.uid, {
          ...payload,
          profileId: activeProfile?.id || null,
        });
      }
      setTodayDate(formatDateOnly(new Date()));
      if (!editingId) setProfileFilter('all');
      saved('Recorrência guardada');
      closeModal();
      if (dueCount && !autoLaunch) requestAnimationFrame(() =>
        document.getElementById('pending-recurring')?.scrollIntoView({block:'nearest'}));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Não foi possível guardar o recorrente.');
    }
  };

  const handleDelete = async (id: string) => {
    if (!currentUser) return;
    if (!window.confirm('Apagar este recorrente? As transações já lançadas mantêm-se.')) return;
    await deleteRecurring(currentUser.uid, id);
  };

  const handleLaunchManual = async (t: RecurringTransaction) => {
    if (!currentUser) return;
    if (!window.confirm(`Registar um movimento extra para "${t.description}"? Os vencimentos da agenda continuam inalterados.`)) return;
    try {
      const pId = activeProfile?.id || null;
      const common = {
        description: t.description,
        amount: t.amount,
        category: t.category,
        timestamp: Date.now(),
        profileId: pId,
        walletId: t.walletId || null,
      };
      if (t.isExpense) {
        await recordExpense(currentUser.uid, common);
        saved(`Transação extra de MT ${t.amount.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} lançada em Despesa.`);
      } else {
        await recordIncome(currentUser.uid, common);
        saved(`Transação extra de MT ${t.amount.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} lançada em Receita.`);
      }
    } catch (err) {
      console.error(err);
      alert('Não foi possível lançar a transação.');
    }
  };

  const openConfirmModal = (recurring: RecurringTransaction, occurrence: RecurringOccurrence) => {
    setConfirming({ recurring, occurrence });
    setConfirmAmount(recurring.amount.toString());
    setConfirmDate(formatDateOnly(new Date()));
    setConfirmWalletId(wallets.find(w => w.id === recurring.walletId)?.id ?? '');
    setConfirmError('');
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !confirming) return;
    setConfirmError('');
    const parsedAmount = parseFloat(confirmAmount.replace(',', '.'));
    if (!(parsedAmount > 0)) {
      setConfirmError('Indique um valor válido.');
      return;
    }
    const date = parseDateOnly(confirmDate);
    if (!date) {
      setConfirmError('Indique uma data válida.');
      return;
    }
    if (!confirmWalletId) {
      setConfirmError('Escolha a carteira.');
      return;
    }
    try {
      await confirmRecurringOccurrence(
        currentUser.uid,
        confirming.recurring,
        confirming.occurrence.periodKey,
        parsedAmount,
        confirmWalletId,
        date.getTime()
      );
      saved(confirming.recurring.isExpense ? 'Pagamento confirmado' : 'Recebimento confirmado');
      setConfirming(null);
    } catch (err) {
      setConfirmError(err instanceof Error ? err.message : 'Não foi possível confirmar.');
    }
  };

  const openRescheduleModal = (recurring: RecurringTransaction, occurrence: RecurringOccurrence) => {
    setRescheduling({ recurring, occurrence });
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate()+1);
    setRescheduleDate(occurrence.effectiveDate > todayDate ? occurrence.effectiveDate : formatDateOnly(tomorrow));
    setRescheduleError('');
  };

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !rescheduling) return;
    setRescheduleError('');
    if (!parseDateOnly(rescheduleDate) || rescheduleDate < formatDateOnly(new Date())) {
      setRescheduleError('Escolha hoje ou uma data futura.');
      return;
    }
    try {
      await rescheduleRecurringOccurrence(
        currentUser.uid,
        rescheduling.recurring,
        rescheduling.occurrence.periodKey,
        rescheduleDate
      );
      setTodayDate(formatDateOnly(new Date()));
      saved('Vencimento alterado para ' + formatDateLabel(rescheduleDate));
      setRescheduling(null);
    } catch (err) {
      setRescheduleError(err instanceof Error ? err.message : 'Não foi possível adiar.');
    }
  };

  const handleSkip = async (recurring: RecurringTransaction, occurrence: RecurringOccurrence) => {
    if (!currentUser) return;
    if (!window.confirm(`Ignorar a ocorrência de "${recurring.description}" de ${formatDateLabel(occurrence.effectiveDate)}?`)) return;
    try {
      await skipRecurringOccurrence(currentUser.uid, recurring, occurrence.periodKey);
    } catch (err) {
      console.error(err);
      alert('Não foi possível ignorar a ocorrência.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-display font-bold text-text-primary">Transações Recorrentes</h1>
        <div className="flex min-w-0 items-center gap-3 max-[430px]:flex-col max-[430px]:items-stretch">
          <select
            value={profileFilter}
            onChange={(e) => setProfileFilter(e.target.value)}
            className="min-w-0 max-w-full truncate bg-surface-variant border border-border-subtle rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent"
            aria-label="Filtrar recorrências por perfil"
          >
            <option value="all">Todas as recorrências visíveis</option>
            {filterProfiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}{p.id === profile?.id ? ' (eu)' : ''}
              </option>
            ))}
          </select>
          <Button onClick={openNewModal}>
            <Plus className="w-5 h-5 mr-2" />
            Adicionar
          </Button>
        </div>
      </div>

      {pendingItems.length > 0 && (
        <Card className="p-5 border-warning/30">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 id="pending-recurring" className="text-lg font-display font-bold text-text-primary">Pendentes de confirmação</h2>
              <p className="text-xs text-text-muted">Ocorrências vencidas que ainda não foram pagas ou recebidas. Nada entra no saldo nem no orçamento até confirmares.</p>
            </div>
            <span className="text-xs font-bold px-2 py-1 rounded-full bg-warning/15 text-warning-text border border-warning/30">
              {pendingItems.length}
            </span>
          </div>
          <div className="space-y-3">
            {pendingItems.map(({ recurring, occurrence }) => {
              const overdue = occurrence.effectiveDate < todayDate;
              return (
                <div key={`${recurring.id}-${occurrence.periodKey}`} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-surface-variant/40 border border-border-subtle">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-text-primary">{recurring.description}</span>
                      <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${recurring.isExpense ? 'bg-expense/10 text-expense border-expense/30' : 'bg-info/10 text-info-text border-info/30'}`}>
                        {recurring.isExpense ? 'Despesa' : 'Receita'}
                      </span>
                    </div>
                    <p className="text-xs text-text-muted mt-1">
                      {profileMap[recurring.profileId || '']?.name || 'Sem perfil'} · {recurring.category} · {overdue ? `Em atraso desde ${formatDateLabel(occurrence.effectiveDate)}` : `Vence hoje (${formatDateLabel(occurrence.effectiveDate)})`}
                      {occurrence.rescheduled && ` · Vencimento original: ${formatDateLabel(occurrence.scheduledDate)}`}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className={`font-mono font-bold text-sm mr-1 ${recurring.isExpense ? 'text-expense' : 'text-success-text'}`}>
                      {recurring.isExpense ? '-' : '+'}MT {recurring.amount.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                    {currentProfileId && recurring.profileId === currentProfileId ? <>
                    <button
                      type="button"
                      onClick={() => openConfirmModal(recurring, occurrence)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold bg-success text-on-success hover:opacity-90 transition-opacity"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {recurring.isExpense ? 'Confirmar pagamento' : 'Confirmar recebimento'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openRescheduleModal(recurring, occurrence)}
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-semibold border border-border-subtle text-text-muted hover:text-text-primary hover:border-accent/50 transition-colors"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      Adiar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSkip(recurring, occurrence)}
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-semibold border border-border-subtle text-text-muted hover:text-error-text hover:border-error/40 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                      Ignorar
                    </button>
                    </> : <span className="text-xs text-text-muted">Só o titular pode confirmar</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {postponed.length > 0 && (
        <Card className="p-5 space-y-3">
          <h2 className="text-lg font-bold">Adiadas</h2>
          {postponed.map(({ recurring, occurrence }) => (
            <div key={recurring.id+'-'+occurrence.periodKey} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-variant p-3">
              <div>
                <strong>{recurring.description} · {recurring.amount.toLocaleString('pt-PT')} MT</strong>
                <p className="text-sm">Novo vencimento: {formatDateLabel(occurrence.effectiveDate)}</p>
                <p className="text-xs text-text-muted">Original: {formatDateLabel(occurrence.scheduledDate)} · {recurring.autoLaunch ? 'Lançamento automático' : 'Volta aos pendentes nessa data'}</p>
              </div>
              {currentProfileId && recurring.profileId === currentProfileId &&
                <Button type="button" variant="secondary" onClick={() => openRescheduleModal(recurring, occurrence)}>Alterar data</Button>}
            </div>
          ))}
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-surface-variant text-text-muted border-b border-border-subtle">
              <tr>
                <th className="px-6 py-4 font-medium">Tipo</th>
                <th className="px-6 py-4 font-medium">Descrição</th>
                <th className="px-6 py-4 font-medium">Categoria</th>
                <th className="px-6 py-4 font-medium">Periodicidade</th>
                <th className="px-6 py-4 font-medium text-right">Valor</th>
                <th className="px-6 py-4 font-medium text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {visibleRecurrents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-text-muted">
                    Nenhum registo recorrente encontrado.
                  </td>
                </tr>
              ) : (
                visibleRecurrents.map((t) => {
                  const configured = isRecurringConfigured(t);
                  const due = pendingItems.find(row => row.recurring.id === t.id)?.occurrence;
                  const linkedWallet = t.walletId ? walletMap[t.walletId] : undefined;
                  const next = configured ? nextOccurrenceForDisplay(t, settledIds, todayDate) : null;
                  return (
                    <tr key={t.id} className="hover:bg-surface-variant/30 transition-colors">
                      <td className="px-6 py-4">
                        {t.isExpense ? (
                          <div className="flex items-center gap-1 text-expense">
                            <ArrowDownRight className="w-4 h-4" /> Despesa
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 text-success-text">
                            <ArrowUpRight className="w-4 h-4" /> Receita
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4 text-text-primary font-medium max-w-[280px]">
                        <span className="block truncate">{t.description}</span>
                        <div className="text-xs text-text-muted font-normal">
                          {profileMap[t.profileId || '']?.name || 'Sem perfil'}
                          {linkedWallet ? ` · ${linkedWallet.name}` : ' · Sem carteira'}
                        </div>
                        <div className={`text-[11px] font-normal mt-0.5 ${configured ? 'text-text-muted' : 'text-warning-text'}`}>
                          {due ? <strong className="text-warning-text">
                            Pendente · {due.effectiveDate < todayDate ? 'Em atraso desde ' : 'Vence hoje · '}{formatDateLabel(due.effectiveDate)}
                          </strong> : configured
                            ? next
                              ? `Próximo: ${formatDateLabel(next.effectiveDate)} · ${t.autoLaunch ? 'Automático' : 'Confirmar antes de lançar'}`
                              : `Sem próxima ocorrência · ${t.autoLaunch ? 'Automático' : 'Confirmar antes de lançar'}`
                            : 'Sem agenda — edite para ativar o lançamento'}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-text-muted">
                        <span className="bg-surface-variant px-2.5 py-1 rounded-md text-xs border border-border-subtle">
                          {t.category}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-text-muted">{t.recurrenceType}</td>
                      <td className={`px-6 py-4 text-right font-semibold ${t.isExpense ? 'text-expense' : 'text-success-text'}`}>
                        {t.isExpense ? '-' : '+'}MT {t.amount.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleLaunchManual(t)}
                            className="p-1 px-2.5 bg-primary/10 hover:bg-primary/20 rounded text-xs font-semibold text-accent transition-colors flex items-center gap-1"
                            title="Lançar uma transação extra agora (não altera o próximo vencimento)"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            Lançar extra
                          </button>
                          <button type="button" onClick={() => openEditModal(t)} className="p-2 text-text-muted hover:text-accent transition-colors" title="Editar">
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button type="button" onClick={() => handleDelete(t.id)} className="p-2 text-text-muted hover:text-error-text transition-colors" title="Apagar">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {isModalOpen && (
        <div className="dialog-layer fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-display font-semibold mb-6">
              {editingId !== null ? 'Editar Recorrente' : 'Nova Recorrente'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex gap-4 mb-2">
                <label className="flex items-center gap-2 text-sm text-text-primary cursor-pointer min-h-11">
                  <input type="radio" checked={isExpense} onChange={() => setIsExpense(true)} className="text-accent focus:ring-accent bg-surface-variant border-border-subtle" />
                  Despesa
                </label>
                <label className="flex items-center gap-2 text-sm text-text-primary cursor-pointer min-h-11">
                  <input type="radio" checked={!isExpense} onChange={() => setIsExpense(false)} className="text-accent focus:ring-accent bg-surface-variant border-border-subtle" />
                  Receita
                </label>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Descrição</label>
                <input
                  type="text"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                  placeholder="Ex: Renda"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-secondary">Valor (MT)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={amount}
                    onChange={e => setAmount(e.target.value)}
                    className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                    placeholder="0.00"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-secondary" htmlFor="first-due">Primeiro vencimento</label>
                  <input
                    type="date"
                    id="first-due"
                    value={startDate}
                    onChange={e => setStartDate(e.target.value)}
                    className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base focus:outline-none focus:border-accent transition-colors"
                    required
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Categoria</label>
                <CategorySelect
                  value={category}
                  onChange={setCategory}
                  expenses={expenses}
                  incomes={incomes}
                  recurrents={recurrents}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-secondary">Periodicidade</label>
                  <select
                    value={recurrenceType}
                    onChange={e => setRecurrenceType(e.target.value)}
                    className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base focus:outline-none focus:border-accent transition-colors"
                  >
                    <option value="Semanal">Semanal</option>
                    <option value="Mensal">Mensal</option>
                    <option value="Anual">Anual</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-secondary">Carteira</label>
                  <select
                    value={walletId}
                    onChange={e => setWalletId(e.target.value)}
                    className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base focus:outline-none focus:border-accent transition-colors"
                    required
                  >
                    <option value="">Selecione uma carteira</option>
                    {wallets.map(w => (
                      <option key={w.id} value={w.id}>
                        {w.name} (MT {w.currentBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {wallets.length === 0 && (
                <p className="text-xs text-warning-text">Crie primeiro uma carteira em Giro de Caixa.</p>
              )}
              <p className="text-xs text-text-muted">
                {isExpense ? 'Primeira data de pagamento.' : 'Primeira data de recebimento.'} A repetição começa nesse dia.
                {editingId && ' Para mudar uma única ocorrência, use Adiar ou Alterar data.'}
              </p>
              <label className="flex items-start gap-2 text-sm text-text-primary cursor-pointer rounded-lg border border-border-subtle bg-surface-variant/40 p-3">
                <input
                  type="checkbox"
                  checked={autoLaunch}
                  onChange={e => setAutoLaunch(e.target.checked)}
                  className="mt-0.5 text-accent focus:ring-accent rounded border-border-subtle bg-surface-variant w-4 h-4"
                />
                <span>
                  Lançar automaticamente no vencimento
                  <span className="block text-xs text-text-muted mt-0.5">
                    Se desligado, a ocorrência fica pendente para confirmares quando for realmente paga ou recebida (recomendado para rendas e contas variáveis).
                  </span>
                </span>
              </label>
              {dueCount !== null && (
                <p role="status" className="text-sm text-warning-text">
                  {dueCount === 0 ? 'Os vencimentos deste período já foram lançados, ignorados ou adiados.'
                    : autoLaunch ? 'As datas vencidas serão lançadas automaticamente. Desmarque a opção para confirmar manualmente.'
                    : dueCount === 1 ? 'Ao guardar, 1 ocorrência ficará pendente de confirmação.'
                    : `${dueCount} ocorrências ficarão pendentes de confirmação.`}
                </p>
              )}
              {formError && <p className="text-sm text-error-text">{formError}</p>}
              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={closeModal}>Cancelar</Button>
                <Button type="submit" disabled={wallets.length === 0}>Guardar</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {confirming && (
        <div className="dialog-layer fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-2">
              {confirming.recurring.isExpense ? 'Confirmar pagamento' : 'Confirmar recebimento'}
            </h2>
            <p className="text-sm text-text-muted mb-5">
              {confirming.recurring.description} · competência {formatDateLabel(confirming.occurrence.effectiveDate)}
            </p>
            <form onSubmit={handleConfirm} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-secondary">
                    {confirming.recurring.isExpense ? 'Valor pago (MT)' : 'Valor recebido (MT)'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={confirmAmount}
                    onChange={e => setConfirmAmount(e.target.value)}
                    className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base focus:outline-none focus:border-accent transition-colors"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-secondary">Data real</label>
                  <input
                    type="date"
                    value={confirmDate}
                    onChange={e => setConfirmDate(e.target.value)}
                    className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base focus:outline-none focus:border-accent transition-colors"
                    required
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Carteira</label>
                <select
                  value={confirmWalletId}
                  onChange={e => setConfirmWalletId(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base focus:outline-none focus:border-accent transition-colors"
                  required
                >
                  <option value="">Selecione uma carteira</option>
                  {wallets.map(w => (
                    <option key={w.id} value={w.id}>
                      {w.name} (MT {w.currentBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })})
                    </option>
                  ))}
                </select>
                <p className="text-xs text-text-muted">
                  {confirming.recurring.isExpense
                    ? 'O valor será debitado desta carteira e contará no orçamento do mês da data real.'
                    : 'O valor será creditado nesta carteira e contará como ganho na data real.'}
                </p>
              </div>
              {confirmError && <p className="text-sm text-error-text">{confirmError}</p>}
              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={() => setConfirming(null)}>Cancelar</Button>
                <Button type="submit">
                  {confirming.recurring.isExpense ? 'Confirmar pagamento' : 'Confirmar recebimento'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {rescheduling && (
        <div className="dialog-layer fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-2">Alterar vencimento</h2>
            <p className="text-sm text-text-muted mb-5">{rescheduling.recurring.description} · Vencimento atual: {formatDateLabel(rescheduling.occurrence.effectiveDate)}</p>
            <form onSubmit={handleReschedule} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="new-due">Novo vencimento</label>
                <input
                  type="date"
                  id="new-due"
                  min={todayDate}
                  value={rescheduleDate}
                  onChange={e => { setRescheduleDate(e.target.value); setRescheduleError(''); }}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base focus:outline-none focus:border-accent transition-colors"
                  required
                />
              </div>
              {rescheduling.occurrence.effectiveDate > todayDate &&
                <button type="button" className="font-semibold text-accent underline" onClick={() => {setRescheduleDate(todayDate);setRescheduleError('');}}>Trazer para hoje</button>}
              <p role="status" className="text-sm text-text-muted">
                {rescheduleDate === rescheduling.occurrence.effectiveDate ? 'Escolha uma data diferente.' :
                  rescheduling.recurring.autoLaunch ? 'O lançamento automático mantém-se ativo.' :
                  rescheduleDate === todayDate ? 'Ao guardar, volta aos pendentes de hoje.' :
                  'Voltará aos pendentes no novo vencimento.'} As outras datas mantêm-se.
              </p>
              {rescheduleError && <p className="text-sm text-error-text">{rescheduleError}</p>}
              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={() => setRescheduling(null)}>Cancelar</Button>
                <Button type="submit" disabled={rescheduleDate === rescheduling.occurrence.effectiveDate}>Guardar nova data</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
