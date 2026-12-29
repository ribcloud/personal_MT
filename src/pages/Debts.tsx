import React, { useState, useEffect } from 'react';
import { Plus, Trash2, Edit2, CreditCard, CheckCircle, Circle } from 'lucide-react';
import { format } from 'date-fns';
import { useSaveFeedback } from '../components/SaveFeedback';
import { useAuth } from '../contexts/AuthContext';
import { subscribeToList, createDebt, updateDebt, deleteDebt, amortizeDebt } from '../lib/api';
import { Card, Button } from '../components/ui';
import { Debt, Wallet, type DebtDirection, type DebtKind } from '../types';

const debtKindOf = (d: Debt): DebtKind => (d.kind === 'product' ? 'product' : 'money');

export default function Debts() {
  const { currentUser, activeProfile, profile, profiles, allowedActorProfileIds } = useAuth();
  const saved = useSaveFeedback();
  const [profileFilter, setProfileFilter] = useState('all');
  const [directionFilter, setDirectionFilter] = useState<'all' | DebtDirection>('all');

  const [debts, setDebts] = useState<Debt[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [dueDateString, setDueDateString] = useState('');
  const [isCompleted, setIsCompleted] = useState(false);
  const [direction, setDirection] = useState<DebtDirection>('owe');
  const [kind, setKind] = useState<DebtKind>('money');
  const [walletId, setWalletId] = useState('');
  const [formError, setFormError] = useState('');

  // Amortization modal state
  const [isAmortizeModalOpen, setIsAmortizeModalOpen] = useState(false);
  const [amortizeDebtId, setAmortizeDebtId] = useState<string | null>(null);
  const [amortizeAmount, setAmortizeAmount] = useState('');
  const [amortizeWalletId, setAmortizeWalletId] = useState('');
  const [amortizeError, setAmortizeError] = useState('');
  const profileMap = Object.fromEntries(profiles.map((p) => [p.id, p]));
  const walletMap = Object.fromEntries(wallets.map((w) => [w.id, w]));
  const visibleDebts = debts.filter(
    (d) =>
      (profileFilter === 'all' || d.profileId === profileFilter) &&
      (directionFilter === 'all' || (d.direction === 'owed' ? 'owed' : 'owe') === directionFilter)
  );
  const filterProfiles = profiles.filter((p) => allowedActorProfileIds.includes(p.id));
  const amortizeTarget = amortizeDebtId ? debts.find((d) => d.id === amortizeDebtId) : undefined;
  const amortizeReceivable = amortizeTarget?.direction === 'owed';

  useEffect(() => {
    if (!currentUser) return;
    const unsubDebts = subscribeToList<Debt>(currentUser.uid, 'debts', setDebts);
    const unsubWallets = subscribeToList<Wallet>(currentUser.uid, 'wallets', setWallets);
    return () => {
      unsubDebts();
      unsubWallets();
    };
  }, [currentUser]);

  const openNewModal = () => {
    setEditingId(null);
    setTitle('');
    setTotalAmount('');
    setPaidAmount('');
    setDueDateString('');
    setIsCompleted(false);
    setDirection('owe');
    setKind('money');
    setWalletId(wallets[0]?.id ?? '');
    setFormError('');
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setFormError('');

    const totalValue = parseFloat(totalAmount);
    if (isNaN(totalValue) || totalValue <= 0) {
      setFormError('Indique um valor total válido.');
      return;
    }
    const dueMillis = new Date(dueDateString).getTime();

    if (editingId !== null) {
      const existing = debts.find((d) => d.id === editingId);
      const existingDirection: DebtDirection = existing?.direction === 'owed' ? 'owed' : 'owe';
      const existingKind: DebtKind = existing ? debtKindOf(existing) : 'money';
      const paidValue =
        existingDirection === 'owed' || existingKind === 'product'
          ? existing?.paidAmount ?? 0
          : parseFloat(paidAmount) || 0;
      if (existingKind === 'money' && existing?.walletId && !walletId) {
        setFormError(
          existingDirection === 'owed'
            ? 'Escolha a carteira de onde sai o valor da dívida.'
            : 'Escolha a carteira que recebe o valor da dívida.'
        );
        return;
      }
      await updateDebt(currentUser.uid, editingId, {
        title,
        totalAmount: totalValue,
        paidAmount: paidValue,
        dueDateMillis: dueMillis,
        isCompleted:
          existingKind === 'product'
            ? paidValue >= totalValue
            : existingDirection === 'owed'
              ? existing?.isCompleted || paidValue >= totalValue
              : isCompleted || paidValue >= totalValue,
        walletId: existingKind === 'money' ? walletId || null : null,
      });
    } else {
      const paidValue = direction === 'owed' || kind === 'product' ? 0 : parseFloat(paidAmount) || 0;
      if (kind === 'money' && !walletId) {
        setFormError(
          direction === 'owed'
            ? 'Escolha a carteira de onde sai o valor da dívida.'
            : 'Escolha a carteira que recebe o valor da dívida.'
        );
        return;
      }
      await createDebt(currentUser.uid, {
        title,
        totalAmount: totalValue,
        paidAmount: paidValue,
        dueDateMillis: dueMillis,
        isCompleted: kind === 'money' && direction === 'owe' && paidValue >= totalValue,
        profileId: activeProfile?.id || null,
        direction,
        kind,
        walletId: kind === 'money' ? walletId : null,
      });
    }
    saved('Dívida guardada');
    closeModal();
  };

  const handleDelete = async (id: string) => {
    if (!currentUser) return;
    await deleteDebt(currentUser.uid, id);
  };

  const toggleComplete = async (d: Debt) => {
    if (!currentUser) return;
    await updateDebt(currentUser.uid, d.id, { isCompleted: !d.isCompleted });
  };

  const openEditModal = (t: Debt) => {
    setEditingId(t.id);
    setTitle(t.title);
    setTotalAmount(t.totalAmount.toString());
    setPaidAmount(t.paidAmount.toString());
    setDueDateString(format(new Date(t.dueDateMillis), 'yyyy-MM-dd'));
    setIsCompleted(t.isCompleted);
    setDirection(t.direction === 'owed' ? 'owed' : 'owe');
    setKind(debtKindOf(t));
    setWalletId(t.walletId || '');
    setFormError('');
    setIsModalOpen(true);
  };

  const openAmortizeModal = (d: Debt) => {
    setAmortizeDebtId(d.id);
    setAmortizeAmount('');
    setAmortizeWalletId(debtKindOf(d) === 'money' ? d.walletId || '' : '');
    setAmortizeError('');
    setIsAmortizeModalOpen(true);
  };

  const handleAmortizeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !amortizeTarget) return;
    setAmortizeError('');

    const parsedAmount = parseFloat(amortizeAmount.replace(',', '.'));
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setAmortizeError('Indique um valor válido.');
      return;
    }
    if (!amortizeWalletId) {
      setAmortizeError(
        amortizeReceivable
          ? 'Indique a carteira onde o dinheiro vai entrar.'
          : 'Indique a carteira de onde o dinheiro vai sair.'
      );
      return;
    }
    const wallet = wallets.find((x) => x.id === amortizeWalletId);
    if (!wallet) {
      setAmortizeError('Carteira não encontrada.');
      return;
    }
    if (!amortizeReceivable && wallet.currentBalance < parsedAmount) {
      alert('Aviso: A carteira não tem saldo suficiente para este pagamento. Ficará com saldo negativo.');
    }

    await amortizeDebt(currentUser.uid, {
      debtId: amortizeTarget.id,
      debtTitle: amortizeTarget.title,
      amount: parsedAmount,
      walletId: wallet.id,
      profileId: activeProfile?.id || null,
      timestamp: Date.now(),
    });

    saved(amortizeReceivable ? 'Recebimento registado' : 'Pagamento registado');
    setIsAmortizeModalOpen(false);
    setAmortizeDebtId(null);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingId(null);
    setTitle('');
    setTotalAmount('');
    setPaidAmount('');
    setDueDateString('');
    setIsCompleted(false);
    setDirection('owe');
    setKind('money');
    setWalletId('');
    setFormError('');
  };

  const editingDebt = editingId ? debts.find((d) => d.id === editingId) : undefined;
  const walletIsRequired = kind === 'money' && (editingId === null || Boolean(editingDebt?.walletId));

  const renderDirectionBadge = (d: Debt) => {
    const receivable = d.direction === 'owed';
    return (
      <span
        className={`text-[10px] uppercase tracking-wide px-2 py-0.5 rounded-full border font-bold ${
          receivable
            ? 'bg-info/10 text-info-text border-info/30'
            : 'bg-expense/10 text-expense border-expense/30'
        }`}
      >
        {receivable ? 'Devem-me' : 'Eu devo'}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-display font-bold text-text-primary">Gestão de Dívidas</h1>
        <div className="flex min-w-0 flex-wrap items-center gap-3 max-[430px]:flex-col max-[430px]:items-stretch">
          <select
            value={profileFilter}
            onChange={(e) => setProfileFilter(e.target.value)}
            className="min-w-0 max-w-full truncate bg-surface-variant border border-border-subtle rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent"
            aria-label="Filtrar dívidas por perfil"
          >
            <option value="all">Todas as dívidas visíveis</option>
            {filterProfiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}{p.id === profile?.id ? ' (eu)' : ''}
              </option>
            ))}
          </select>
          <Button onClick={openNewModal}>
            <Plus className="w-5 h-5 mr-2" />
            Nova Dívida
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {([
          ['all', 'Todas'],
          ['owe', 'Eu devo'],
          ['owed', 'Devem-me'],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setDirectionFilter(value)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              directionFilter === value
                ? 'bg-primary text-white border-primary'
                : 'bg-surface text-text-muted border-border-subtle hover:text-text-primary'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {visibleDebts.map((d) => {
          const receivable = d.direction === 'owed';
          const dKind = debtKindOf(d);
          const linkedWallet = d.walletId ? walletMap[d.walletId] : undefined;
          return (
            <Card key={d.id} className={`p-6 flex flex-col ${d.isCompleted ? 'opacity-60 border-success/30' : 'border-border-subtle hover:border-accent/50'} transition-all`}>
              <div className="flex justify-between items-start mb-4 gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <h3 className={`font-semibold text-lg ${d.isCompleted ? 'line-through text-text-muted' : 'text-text-primary'}`}>{d.title}</h3>
                    {renderDirectionBadge(d)}
                    {dKind === 'product' && (
                      <span className="text-[10px] uppercase tracking-wide px-2 py-0.5 rounded-full border font-bold bg-surface-variant text-text-muted border-border-subtle">
                        Bem/Produto
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-text-muted mt-1">
                    Vencimento: {format(new Date(d.dueDateMillis), 'dd/MM/yyyy')} · {profileMap[d.profileId || '']?.name || 'Sem perfil'}
                  </p>
                  {dKind === 'money' && linkedWallet && (
                    <p className="text-xs text-text-muted mt-0.5">Carteira: {linkedWallet.name}</p>
                  )}
                </div>
                {!receivable && dKind === 'money' && (
                  <button
                    onClick={() => toggleComplete(d)}
                    className={`p-1 rounded-full transition-colors shrink-0 ${d.isCompleted ? 'text-success-text' : 'text-text-muted hover:text-success-text'}`}
                    title={d.isCompleted ? "Marcar como pendente" : "Marcar como concluída"}
                  >
                    {d.isCompleted ? <CheckCircle className="w-6 h-6" /> : <Circle className="w-6 h-6" />}
                  </button>
                )}
              </div>

              <div className="mt-auto space-y-3">
                <div className="flex justify-between text-sm">
                  <span className="text-text-muted">{receivable ? 'Recebido' : 'Pago'}</span>
                  <span className="font-semibold text-text-primary">
                    MT {d.paidAmount.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} / MT {d.totalAmount.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                
                <div className="h-2 w-full bg-surface-variant rounded-full overflow-hidden">
                  <div 
                    className={`h-full progress-fill ${d.isCompleted ? 'bg-success' : receivable ? 'bg-info' : 'bg-primary'}`}
                    style={{ width: `${Math.min(100, Math.max(0, (d.paidAmount / d.totalAmount) * 100))}%` }}
                  />
                </div>

                <div className="flex justify-between items-center pt-3 border-t border-border-subtle mt-4 gap-2">
                  <span className={`text-sm font-medium ${d.isCompleted ? 'text-success-text' : 'text-error-text'}`}>
                    {d.isCompleted
                      ? receivable ? 'Recebida' : 'Concluída'
                      : `${receivable ? 'Falta receber' : 'Faltam pagar'} MT ${(d.totalAmount - d.paidAmount).toLocaleString('pt-PT', { minimumFractionDigits: 2 })}`}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {!d.isCompleted && (
                      <button
                        onClick={() => openAmortizeModal(d)}
                        className="text-xs bg-primary/20 hover:bg-primary/30 text-text-primary font-medium px-2.5 py-1.5 rounded-lg transition-colors"
                        title={receivable ? 'Receber Pagamento' : 'Pagar Dívida'}
                      >
                        {receivable ? 'Receber' : 'Pagar'}
                      </button>
                    )}
                    <button onClick={() => openEditModal(d)} className="p-1.5 text-text-muted hover:text-accent transition-colors" title="Editar">
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button onClick={() => handleDelete(d.id)} className="p-1.5 text-text-muted hover:text-error-text transition-colors" title="Apagar">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </Card>
          );
        })}

        {visibleDebts.length === 0 && (
          <div className="col-span-full py-12 text-center text-text-muted">
            <CreditCard className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p className="text-lg">Não existem dívidas registadas.</p>
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="dialog-layer fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-display font-semibold mb-6">
              {editingId !== null ? 'Editar Dívida' : 'Nova Dívida'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Tipo de dívida</label>
                {editingId === null ? (
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      ['owe', 'Eu devo'],
                      ['owed', 'Devem-me'],
                    ] as const).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => {
                          setDirection(value);
                          setFormError('');
                          if (value === 'owed') setPaidAmount('');
                        }}
                        className={`px-3 py-2.5 rounded-lg text-sm font-semibold border transition-colors ${
                          direction === value
                            ? value === 'owed'
                              ? 'bg-info text-white border-info'
                              : 'bg-primary text-white border-primary'
                            : 'bg-surface-variant text-text-muted border-border-subtle hover:text-text-primary'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    {renderDirectionBadge({ ...debts.find((d) => d.id === editingId)!, direction })}
                    <span className="text-xs text-text-muted">O tipo não pode ser alterado depois de criado.</span>
                  </div>
                )}
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Natureza</label>
                {editingId === null ? (
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      ['money', 'Dinheiro'],
                      ['product', 'Bem/Produto'],
                    ] as const).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => {
                          setKind(value);
                          setFormError('');
                          if (value === 'product') setPaidAmount('');
                        }}
                        className={`px-3 py-2.5 rounded-lg text-sm font-semibold border transition-colors ${
                          kind === value
                            ? value === 'product'
                              ? 'bg-info text-white border-info'
                              : 'bg-primary text-white border-primary'
                            : 'bg-surface-variant text-text-muted border-border-subtle hover:text-text-primary'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-text-primary">
                      {kind === 'product' ? 'Bem/Produto' : 'Dinheiro'}
                    </span>
                    <span className="text-xs text-text-muted">A natureza não pode ser alterada depois de criada.</span>
                  </div>
                )}
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Título</label>
                <input 
                  type="text" 
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                  placeholder={direction === 'owed' ? 'Ex: Empréstimo ao João' : 'Ex: Empréstimo Carro'}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-secondary">Valor Total (MT)</label>
                  <input 
                    type="number" 
                    step="0.01"
                    min="0"
                    value={totalAmount}
                    onChange={e => setTotalAmount(e.target.value)}
                    className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                    placeholder="20000.00"
                    required
                  />
                </div>
                {direction === 'owe' && kind === 'money' ? (
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-text-secondary">Já Pago (MT)</label>
                    <input 
                      type="number" 
                      step="0.01"
                      min="0"
                      max={totalAmount || "undefined"}
                      value={paidAmount}
                      onChange={e => setPaidAmount(e.target.value)}
                      className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                      placeholder="0.00"
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-text-secondary">
                      {direction === 'owe' ? 'Já Pago (MT)' : 'Já Recebido (MT)'}
                    </label>
                    <div className="w-full bg-surface-variant/60 border border-border-subtle rounded-lg px-4 py-2.5 text-sm text-text-muted">
                      {editingId !== null
                        ? `MT ${(debts.find((d) => d.id === editingId)?.paidAmount ?? 0).toLocaleString('pt-PT', { minimumFractionDigits: 2 })}`
                        : direction === 'owe'
                          ? 'Use "Pagar" após criar'
                          : 'Use "Receber" após criar'}
                    </div>
                  </div>
                )}
              </div>
              {kind === 'money' ? (
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-secondary">
                    {direction === 'owed' ? 'Carteira de onde sai o valor' : 'Carteira que recebe o valor'}
                  </label>
                  <select
                    value={walletId}
                    onChange={e => setWalletId(e.target.value)}
                    className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base focus:outline-none focus:border-accent transition-colors"
                    required={walletIsRequired}
                  >
                    <option value="">Selecione uma carteira</option>
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} (Saldo: MT {w.currentBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })})
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-text-muted">
                    {direction === 'owed'
                      ? 'O valor acordado sai desta carteira ao registar a dívida e volta a entrar quando a devolução for recebida.'
                      : 'O valor em dívida é automaticamente creditado nesta carteira; os pagamentos são deduzidos da carteira escolhida ao pagar.'}
                  </p>
                  {wallets.length === 0 && (
                    <p className="text-xs text-warning-text">Crie primeiro uma carteira em Giro de Caixa.</p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-text-muted rounded-lg border border-info/20 bg-info/5 p-3">
                  {direction === 'owed'
                    ? 'Bem/Produto: o valor acordado não é adicionado ao saldo ao registar. Na devolução, escolhe a carteira onde o valor cai.'
                    : 'Bem/Produto: o valor acordado não é adicionado ao saldo. Ao pagar ou amortizar, o valor sai da carteira escolhida.'}
                </p>
              )}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Data Limite</label>
                <input 
                  type="date" 
                  value={dueDateString}
                  onChange={e => setDueDateString(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                  required
                />
              </div>
              {editingId !== null && direction === 'owe' && kind === 'money' && (
                <div className="pt-2">
                  <label className="flex items-center gap-2 text-sm text-text-primary cursor-pointer w-fit">
                    <input 
                      type="checkbox" 
                      checked={isCompleted} 
                      onChange={(e) => setIsCompleted(e.target.checked)} 
                      className="text-accent focus:ring-accent rounded border-border-subtle bg-surface-variant w-4 h-4"
                    />
                    Marcar como concluída
                  </label>
                </div>
              )}
              {formError && <p className="text-sm text-error-text">{formError}</p>}
              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={closeModal}>Cancelar</Button>
                <Button type="submit" disabled={kind === 'money' && editingId === null && wallets.length === 0}>Guardar</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Amortize / Receive modal */}
      {isAmortizeModalOpen && amortizeTarget && (
        <div className="dialog-layer fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-2">
              {amortizeReceivable ? 'Receber Pagamento' : 'Pagar Dívida'}
            </h2>
            <p className="text-sm text-text-muted mb-5">{amortizeTarget.title}</p>
            <form onSubmit={handleAmortizeSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">
                  {amortizeReceivable ? 'Valor a Receber (MT)' : 'Valor a Pagar (MT)'}
                </label>
                <input 
                  type="number" 
                  step="0.01"
                  min="0.01"
                  value={amortizeAmount}
                  onChange={e => setAmortizeAmount(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                  placeholder="Ex: 500"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">
                  {amortizeReceivable ? 'Depositar na Carteira' : 'Retirar da Carteira'}
                </label>
                <select 
                  value={amortizeWalletId}
                  onChange={e => {
                    setAmortizeWalletId(e.target.value);
                    setAmortizeError('');
                  }}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base focus:outline-none focus:border-accent transition-colors"
                  required
                >
                  <option value="">Selecione uma carteira</option>
                  {wallets.map(w => (
                    <option key={w.id} value={w.id}>
                      {w.name} (Saldo: MT {w.currentBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })})
                    </option>
                  ))}
                </select>
                <p className="text-xs text-text-muted">
                  {amortizeReceivable
                    ? 'O valor recebido será automaticamente adicionado a esta carteira.'
                    : 'O valor pago será automaticamente deduzido desta carteira.'}
                </p>
                {wallets.length === 0 && (
                  <p className="text-xs text-warning-text">Crie primeiro uma carteira em Giro de Caixa.</p>
                )}
              </div>
              {amortizeError && <p className="text-sm text-error-text">{amortizeError}</p>}
              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={() => setIsAmortizeModalOpen(false)}>Cancelar</Button>
                <Button type="submit" disabled={wallets.length === 0}>
                  {amortizeReceivable ? 'Confirmar Recebimento' : 'Confirmar Pagamento'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
