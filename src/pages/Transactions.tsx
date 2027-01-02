import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Trash2, Edit2, Calendar, CreditCard, Filter, ToggleLeft, ToggleRight, ArrowLeftRight } from 'lucide-react';
import { format } from 'date-fns';
import { Link, useLocation } from 'react-router-dom';
import { summarizeTransactions } from '../lib/data-utils';
import { isLoanMovement } from '../lib/ops';
import { useSaveFeedback } from '../components/SaveFeedback';
import { useAuth } from '../contexts/AuthContext';
import {
  subscribeToList,
  recordExpense,
  recordIncome,
  updateExpense,
  updateIncome,
  deleteExpense,
  deleteIncome,
  createWallet,
  deleteWallet,
  transferBetweenWallets,
} from '../lib/api';
import { Card, Button } from '../components/ui';
import { CategorySelect } from '../components/CategorySelect';
import { getTransactionOriginSync } from '../lib/sync';
import { checkTransactionMutable, profileLabel, profilesById } from '../lib/family-utils';
import { Expense, Income, Wallet } from '../types';

interface TransactionsProps {
  type: 'expenses' | 'incomes';
}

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

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function formatDateInput(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function combineDateWithTime(dateText: string, referenceMillis: number): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const reference = new Date(referenceMillis);
  const combined = new Date(
    year,
    month - 1,
    day,
    reference.getHours(),
    reference.getMinutes(),
    reference.getSeconds(),
    reference.getMilliseconds()
  );
  if (
    combined.getFullYear() !== year ||
    combined.getMonth() !== month - 1 ||
    combined.getDate() !== day
  ) {
    return null;
  }
  return combined.getTime();
}

export default function Transactions({ type }: TransactionsProps) {
  const { currentUser, activeProfile, profile, profiles, allowedActorProfileIds } = useAuth();
  const saved = useSaveFeedback();
  const location = useLocation();
  const [transactions, setTransactions] = useState<(Expense | Income)[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  
  // Modal states for transactions
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [originalTransaction, setOriginalTransaction] = useState<Expense | Income | null>(null);

  // Transaction form states
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(CATEGORY_OPTIONS[0]);
  const [walletId, setWalletId] = useState('');
  const [txDate, setTxDate] = useState(() => formatDateInput(new Date()));

  // Wallet creation parameters
  const [isWalletModalOpen, setIsWalletModalOpen] = useState(false);
  const allTransactionsCategories = React.useMemo(() => {
    const list = new Set(CATEGORY_OPTIONS);
    transactions.forEach(t => list.add(t.category));
    return Array.from(list).sort();
  }, [transactions]);
  const [walletName, setWalletName] = useState('');
  const [walletBalance, setWalletBalance] = useState('');

  // Wallet deposit parameters
  const [isDepositModalOpen, setIsDepositModalOpen] = useState(false);
  const [depositWalletId, setDepositWalletId] = useState<string | null>(null);
  const [depositAmount, setDepositAmount] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [profileFilter, setProfileFilter] = useState('all');
  const [actionError, setActionError] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Wallet transfer parameters
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [transferFromWalletId, setTransferFromWalletId] = useState('');
  const [transferToWalletId, setTransferToWalletId] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferError, setTransferError] = useState('');

  // Filtering states
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string | null>(null);

  const title = type === 'expenses' ? 'Despesas' : 'Receitas';
  const color = type === 'expenses' ? 'text-expense' : 'text-success-text';

  useEffect(() => setSelectedCategoryFilter(null), [type]);

  // Subscriptions
  useEffect(() => {
    if (!currentUser) return;
    const unsubTrans = subscribeToList<Expense | Income>(currentUser.uid, type, setTransactions);
    const unsubWallets = subscribeToList<Wallet>(currentUser.uid, 'wallets', setWallets);
    
    return () => {
      unsubTrans();
      unsubWallets();
    };
  }, [currentUser, type]);

  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const isAdmin = profile?.role === 'admin';
  const profileMap = useMemo(() => profilesById(profiles), [profiles]);
  const kind = type === 'expenses' ? 'expense' : 'income';

  const selectedId = deleteConfirmId ?? editingId;
  const originType = currentUser && selectedId
    ? getTransactionOriginSync(currentUser.uid, kind, selectedId)?.type
    : undefined;
  const transfer = originType === 'transfer';
  const changeNotice = transfer
    ? 'A alteração do valor ou da data afeta as duas carteiras. Para trocar de carteira, anule a transferência e crie outra.'
    : originType === 'debt.amortize'
      ? 'A alteração do valor também atualiza a dívida.'
      : originType === 'goal.deposit'
        ? 'A alteração do valor também atualiza o objetivo.'
        : null;

  // Transaction Save/Submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setActionError('');

    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setActionError('Indique um valor válido.');
      return;
    }
    const referenceMillis = editingId !== null && originalTransaction
      ? originalTransaction.timestamp
      : Date.now();
    const timestamp = combineDateWithTime(txDate, referenceMillis);
    if (timestamp === null) {
      setActionError('Indique uma data válida.');
      return;
    }
    const common = {
      description,
      amount: parsedAmount,
      category: category || CATEGORY_OPTIONS[0],
      timestamp,
      profileId: profile?.id || activeProfile?.id || null,
      walletId: walletId || null,
    };

    try {
      if (editingId !== null && originalTransaction) {
        if (type === 'expenses') {
          await updateExpense(currentUser.uid, editingId, common);
        } else {
          await updateIncome(currentUser.uid, editingId, common);
        }
      } else if (type === 'expenses') {
        await recordExpense(currentUser.uid, common);
      } else {
        await recordIncome(currentUser.uid, common);
      }
      saved('Transação guardada');
      closeModal();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Não foi possível guardar a transação.');
    }
  };

  // Transaction delete with dynamic reversion (handled by the op projection)
  const handleDelete = (id: string) => {
    setDeleteConfirmId(id);
  };

  const executeDelete = async () => {
    if (!currentUser || !deleteConfirmId) return;
    setActionError('');
    try {
      if (type === 'expenses') {
        await deleteExpense(currentUser.uid, deleteConfirmId);
      } else {
        await deleteIncome(currentUser.uid, deleteConfirmId);
      }
      setDeleteConfirmId(null);
    } catch (err) {
      setDeleteConfirmId(null);
      setActionError(err instanceof Error ? err.message : 'Não foi possível apagar a transação.');
    }
  };

  // Wallet creation
  const handleCreateWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setActionError('');
    try {
      await createWallet(currentUser.uid, {
        name: walletName,
        currentBalance: parseFloat(walletBalance) || 0,
        profileId: profile?.id || null,
      });
      saved('Carteira criada');
      setWalletName('');
      setWalletBalance('');
      setIsWalletModalOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Não foi possível criar a carteira.');
      setIsWalletModalOpen(false);
    }
  };

  // Wallet soft-deletion
  const handleDeleteWallet = async (id: string) => {
    if (!currentUser) return;
    if (!window.confirm('Apagar esta carteira? O histórico de transações mantém-se.')) return;
    setActionError('');
    try {
      await deleteWallet(currentUser.uid, id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Não foi possível apagar a carteira.');
    }
  };

  // Wallet deposit
  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !depositWalletId) return;

    const parsedAmount = parseFloat(depositAmount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) return;

    const targetWallet = wallets.find(w => w.id === depositWalletId);
    if (targetWallet) {
      try {
        await recordIncome(currentUser.uid, {
          description: `Depósito em ${targetWallet.name}`,
          amount: parsedAmount,
          category: 'Outros',
          timestamp: Date.now(),
          profileId: profile?.id || null,
          walletId: targetWallet.id,
        });
        saved('Depósito registado');
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Não foi possível registar o depósito.');
      }
    }

    setIsDepositModalOpen(false);
    setDepositWalletId(null);
    setDepositAmount('');
  };

  // Wallet to Wallet Transfer
  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setTransferError('');

    const parsedAmount = parseFloat(transferAmount.replace(',', '.'));
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setTransferError('O valor deve ser maior que zero.');
      return;
    }

    if (!transferFromWalletId || !transferToWalletId) {
      setTransferError('Selecione as carteiras de origem e destino.');
      return;
    }

    if (transferFromWalletId === transferToWalletId) {
      setTransferError('Não é possível transferir para a mesma carteira.');
      return;
    }

    const sourceWallet = wallets.find(w => w.id === transferFromWalletId);
    const destWallet = wallets.find(w => w.id === transferToWalletId);

    if (!sourceWallet || !destWallet) {
      setTransferError('Uma das carteiras selecionadas não foi encontrada.');
      return;
    }

    if (sourceWallet.currentBalance < parsedAmount) {
      setTransferError('Saldo insuficiente na carteira de origem.');
      return;
    }

    try {
      await transferBetweenWallets(currentUser.uid, {
        fromWalletId: sourceWallet.id,
        toWalletId: destWallet.id,
        fromWalletName: sourceWallet.name,
        toWalletName: destWallet.name,
        amount: parsedAmount,
        profileId: profile?.id || null,
        timestamp: Date.now(),
      });

      saved('Transferência registada');
      setIsTransferModalOpen(false);
      setTransferFromWalletId('');
      setTransferToWalletId('');
      setTransferAmount('');
      setTransferError('');
    } catch (err) {
      console.error(err);
      setTransferError('Erro ao executar a transferência.');
    }
  };

  const canMutate = (t: Expense | Income) => {
    if (!currentUser) return { allowed: false, reason: 'Sessão inválida.' };
    const origin = getTransactionOriginSync(currentUser.uid, kind, t.id);
    return checkTransactionMutable(profile?.id ?? null, origin, nowTick, profile?.role ?? 'member');
  };

  const openNewModal = () => {
    setActionError('');
    setEditingId(null);
    setOriginalTransaction(null);
    setDescription('');
    setAmount('');
    setCategory(CATEGORY_OPTIONS[0]);
    setWalletId('');
    setTxDate(formatDateInput(new Date()));
    setIsModalOpen(true);
  };

  const openEditModal = (t: Expense | Income) => {
    const check = canMutate(t);
    if (!check.allowed) {
      setActionError(check.reason || 'Não é possível editar esta transação.');
      return;
    }
    setActionError('');
    setEditingId(t.id);
    setOriginalTransaction(t);
    setDescription(t.description);
    setAmount(t.amount.toString());
    setCategory(t.category);
    setWalletId(t.walletId || '');
    setTxDate(formatDateInput(new Date(t.timestamp)));
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingId(null);
    setOriginalTransaction(null);
    setDescription('');
    setAmount('');
    setCategory(CATEGORY_OPTIONS[0]);
    setWalletId('');
    setTxDate(formatDateInput(new Date()));
  };

  // Compute filtered transactions (profile visibility is enforced by the sync runtime)
  const { rows: filteredTransactions, counts, total } = useMemo(
    () => summarizeTransactions(transactions, profileFilter, selectedCategoryFilter),
    [transactions, profileFilter, selectedCategoryFilter],
  );
  const filterProfileOptions = profiles.filter(p => allowedActorProfileIds.includes(p.id));
  const unknownProfileIds = Array.from(new Set(
    transactions
      .map(t => t.profileId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0 && !profileMap[id])
  ));
  const hasUnassigned = transactions.some(t => !t.profileId);

  return (
    <div className="space-y-6 select-none font-sans">
      
      {/* Title Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-display font-bold text-text-primary">Giro de Caixa</h1>
          <p className="text-text-muted text-sm mt-1">Histórico de registos de entradas e saídas associadas a carteiras.</p>
        </div>
        <Button onClick={openNewModal}>
          <Plus className="w-5 h-5 mr-2" />
          {type === 'expenses' ? 'Registar Gasto' : 'Registar Ganho'}
        </Button>
      </div>

      {actionError && (
        <div className="p-3 rounded-xl bg-error/10 border border-error/20 text-sm text-error-text flex items-center justify-between gap-3" role="alert">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError('')} className="text-xs underline shrink-0">Fechar</button>
        </div>
      )}

      {/* Tabs navigation list */}
      <div className="bg-surface border border-border-subtle p-1.5 rounded-xl max-w-sm">
        <div className="relative flex">
          <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1/2 rounded-lg border shadow-sm transition-[translate,background-color,border-color] duration-200 ease-out ${type === 'incomes' ? 'bg-success/20 border-success/30' : 'translate-x-full bg-expense/20 border-expense/30'}`} />
          <Link
            to="/incomes"
            aria-current={type === 'incomes' ? 'page' : undefined}
            className={`relative flex-1 py-1.5 text-center text-xs font-bold tracking-wide uppercase rounded-lg border border-transparent transition-colors ${type === 'incomes' ? 'text-success-text font-extrabold' : 'text-text-muted hover:text-text-primary hover:bg-surface-variant'}`}
          >
            Entradas (Ganhos)
          </Link>
          <Link
            to="/expenses"
            aria-current={type === 'expenses' ? 'page' : undefined}
            className={`relative flex-1 py-1.5 text-center text-xs font-bold tracking-wide uppercase rounded-lg border border-transparent transition-colors ${type === 'expenses' ? 'text-expense font-extrabold' : 'text-text-muted hover:text-text-primary hover:bg-surface-variant'}`}
          >
            Saídas (Gastos)
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-text-muted font-semibold uppercase tracking-wider">Perfil:</span>
        <select
          value={profileFilter}
          onChange={e => setProfileFilter(e.target.value)}
          className="bg-surface border border-border-subtle rounded-lg px-3 py-2 text-text-primary focus:outline-none focus:border-accent"
          aria-label="Filtrar por perfil"
        >
          <option value="all">Todos os perfis visíveis</option>
          {filterProfileOptions.map(p => (
            <option key={p.id} value={p.id}>
              {p.name}{p.role === 'admin' ? ' (admin)' : ''}{p.id === profile?.id ? ' (eu)' : ''}{p.deleted ? ' (apagado)' : !p.active ? ' (desativado)' : ''}
            </option>
          ))}
          {unknownProfileIds.map(id => (
            <option key={id} value={id}>Perfil desconhecido</option>
          ))}
          {hasUnassigned && <option value="__none__">Sem perfil</option>}
        </select>
        <span className="text-[11px] text-text-muted">
          {isAdmin
            ? 'Administrador: pode editar/apagar transferências. Nas restantes transações aplica-se a autoria e o prazo de 1 hora.'
            : 'Só pode editar/apagar as suas transações durante 1 hora. Transferências só podem ser alteradas pelo administrador.'}
        </span>
      </div>

      {/* Wallets & Balances Widget Section */}
      <div className="space-y-3 bg-surface/30 p-5 rounded-2xl border border-border-subtle/80">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-accent" />
            <h2 className="text-sm font-display font-bold uppercase tracking-wider text-text-primary">Minhas Carteiras</h2>
          </div>
          <div className="flex gap-2">
            <button 
              onClick={() => setIsTransferModalOpen(true)}
              className="text-xs bg-info/20 hover:bg-info/30 text-info-text font-semibold px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" /> Transferir
            </button>
            {isAdmin && (
              <button 
                onClick={() => setIsWalletModalOpen(true)}
                className="text-xs bg-primary/25 hover:bg-primary/40 text-accent font-semibold px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Adicionar Carteira
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          {wallets.length === 0 ? (
            <div className="col-span-full p-6 text-center text-xs text-text-muted border border-dashed border-border-subtle/60 rounded-xl">
              Nenhuma carteira configurada. {isAdmin ? 'Crie uma carteira para rastrear os saldos da família.' : 'O administrador ainda não criou carteiras.'}
            </div>
          ) : (
            wallets.map(w => (
              <div 
                key={w.id} 
                className="p-4 bg-surface border border-border-subtle rounded-xl flex flex-col justify-between relative group hover:border-accent/40 transition-all shadow-sm"
              >
                <div>
                  <div className="flex justify-between items-start gap-1">
                    <p className="text-xs font-semibold text-text-primary truncate max-w-[80%]" title={w.name}>
                      {w.name}
                    </p>
                    {isAdmin && (
                      <button 
                        onClick={() => handleDeleteWallet(w.id)} 
                        className="opacity-0 group-hover:opacity-100 hover:text-error-text text-text-muted transition-all p-1.5" 
                        title="Apagar Carteira"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-lg font-bold text-info-text font-mono mt-1.5">
                    MT {w.currentBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-border-subtle">
                  <button 
                    onClick={() => {
                      setDepositWalletId(w.id);
                      setIsDepositModalOpen(true);
                    }}
                    className="w-full text-xs bg-success/10 hover:bg-success/20 text-success-text font-bold py-1.5 rounded-lg transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3 h-3" /> Depositar / Carregar
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Category Filtration Bar */}
      <div className="bg-surface/30 p-4 rounded-xl border border-border-subtle space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-text-muted uppercase tracking-wider">
          <Filter className="w-3.5 h-3.5 text-accent" />
          <span>Filtrar por categoria</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            aria-pressed={selectedCategoryFilter === null}
            onClick={() => setSelectedCategoryFilter(null)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${selectedCategoryFilter === null ? 'bg-primary/20 text-text-primary border border-accent/43' : 'bg-surface-variant/20 border border-transparent text-text-muted hover:text-text-primary hover:bg-surface-variant'}`}
          >
            Todas
          </button>
          {allTransactionsCategories.map(opt => {
            const count = counts.get(opt) ?? 0;
            return (
              <button
                key={opt}
                aria-pressed={selectedCategoryFilter === opt}
                onClick={() => setSelectedCategoryFilter(opt)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${selectedCategoryFilter === opt ? 'bg-primary/30 text-accent border border-accent/40' : 'bg-surface-variant/20 border border-border-subtle/40 text-text-muted hover:text-text-primary hover:bg-surface-variant'} ${count === 0 ? 'opacity-40' : ''}`}
              >
                {opt} {count > 0 && <span className="ml-1 text-[10px] opacity-75 font-mono">({count})</span>}
              </button>
            );
          })}
        </div>
        <div role="status" aria-atomic="true" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border-subtle pt-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text-primary break-words">
              {selectedCategoryFilter ?? 'Todas as categorias'}
            </p>
            <p className="text-xs text-text-muted">
              {filteredTransactions.length} {filteredTransactions.length === 1 ? 'movimento' : 'movimentos'}
            </p>
          </div>
          <div className="sm:text-right">
            <p className="text-xs text-text-muted">Total de {type === 'expenses' ? 'saídas' : 'entradas'}</p>
            <p className={`text-xl font-bold tabular-nums ${color}`}>
              MT {total.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
        </div>
      </div>

      {/* Core Table */}
      <Card className="overflow-hidden border border-border-subtle">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-surface text-text-muted border-b border-border-subtle">
              <tr>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-text-muted">Descrição</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-text-muted">Categoria</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-text-muted">Carteira</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-text-muted">Perfil</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-text-muted">Data</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-text-muted text-right">Valor</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-text-muted text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle bg-transparent">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-text-muted italic">
                    Nenhum registo encontrado para {type === 'expenses' ? 'Gastos' : 'Ganhos'}{selectedCategoryFilter !== null ? ` em ${selectedCategoryFilter}` : ''}.
                  </td>
                </tr>
              ) : (
                [...filteredTransactions].sort((a,b) => b.timestamp - a.timestamp).map((t) => {
                  const wName = t.walletId ? wallets.find(w => w.id === t.walletId)?.name || 'Outra' : '-';
                  const loan = isLoanMovement(t.id);
                  const mutate = canMutate(t);
                  return (
                    <tr key={t.id} className="hover:bg-surface-variant/30 transition-colors">
                      <td className="px-6 py-4 text-text-primary font-semibold">{t.description}</td>
                      <td className="px-6 py-4">
                        <span className="bg-surface text-text-muted px-2.5 py-1 rounded-md text-xs border border-border-subtle font-medium">
                          {t.category}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-info-text font-medium text-xs">
                          {wName}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center gap-1 bg-surface text-text-muted px-2.5 py-1 rounded-md text-xs border border-border-subtle">
                          {profileLabel(profileMap, t.profileId)}
                          {t.profileId === profile?.id ? ' (eu)' : ''}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-text-muted font-mono text-xs">
                        <div className="flex items-center gap-1.5 flex-col items-start justify-center">
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-accent" />
                            {format(new Date(t.timestamp), 'dd/MM/yyyy HH:mm')}
                          </div>
                          {(t as any).source && (
                             <span className="text-[10px] ml-5 px-1.5 py-0.5 rounded-sm bg-surface-variant text-text-muted border border-border-subtle uppercase tracking-wider">
                               VIA {(t as any).source}
                             </span>
                          )}
                        </div>
                      </td>
                      <td className={`px-6 py-4 text-right font-black font-mono ${color}`}>
                        {type === 'expenses' ? '-' : '+'}MT {t.amount.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-6 py-4 text-right">
                        {loan ? (
                          <Link to="/debts" className="text-xs font-semibold text-accent hover:underline">Ver em Dívidas</Link>
                        ) : (
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openEditModal(t)}
                            disabled={!mutate.allowed}
                            className="p-2 text-text-muted hover:text-accent transition-colors disabled:opacity-30 disabled:hover:text-text-muted disabled:cursor-not-allowed"
                            title={mutate.allowed ? 'Editar' : mutate.reason || 'Não editável'}
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(t.id)}
                            disabled={!mutate.allowed}
                            className="p-2 text-text-muted hover:text-error-text transition-colors disabled:opacity-30 disabled:hover:text-text-muted disabled:cursor-not-allowed"
                            title={mutate.allowed ? 'Apagar' : mutate.reason || 'Não editável'}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Transaction Addition Modal */}
      {isModalOpen && (
        <div className="dialog-layer fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border border-border-subtle bg-surface shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-6">
              {transfer ? 'Editar transferência' : editingId !== null ? `Editar ${title.slice(0, -1)}` : `Nova ${title.slice(0, -1)}`}
            </h2>
            {actionError && <p className="mb-4 text-sm text-error-text">{actionError}</p>}
            <form onSubmit={handleSubmit} className="space-y-4">
              {changeNotice && <p className="text-sm text-text-muted">{changeNotice}</p>}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-muted">Descrição</label>
                <input 
                  type="text" 
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary placeholder:text-text-muted/60 focus:outline-none focus:border-accent transition-colors"
                  placeholder="Ex: Supermercado"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-muted">Valor (MT)</label>
                <input 
                  type="number" 
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary placeholder:text-text-muted/60 focus:outline-none focus:border-accent transition-colors font-mono"
                  placeholder="0.00"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-muted">Data</label>
                <input
                  type="date"
                  value={txDate}
                  onChange={e => setTxDate(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent transition-colors"
                  required
                />
                <p className="text-xs text-text-muted">Podes indicar uma data anterior para lançamentos retroativos.</p>
              </div>

              {!transfer && (
                <>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-text-muted">Categoria</label>
                    <CategorySelect
                      value={category}
                      onChange={setCategory}
                      expenses={type === 'expenses' ? transactions as Expense[] : []}
                      incomes={type === 'incomes' ? transactions as Income[] : []}
                      budgets={[]}
                      recurrents={[]}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-text-muted">Carteira de Destino</label>
                    <select
                      value={walletId}
                      onChange={e => setWalletId(e.target.value)}
                      className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent transition-colors"
                    >
                      <option value="">Nenhuma / Sem Carteira</option>
                      {wallets.map(w => (
                        <option key={w.id} value={w.id}>
                          {w.name} (Saldo: MT {w.currentBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })})
                        </option>
                      ))}
                    </select>
                  </div>

                </>
              )}

              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={closeModal}>Cancelar</Button>
                <Button type="submit">Guardar</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Wallet Addition Modal */}
      {isWalletModalOpen && (
        <div className="dialog-layer fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border border-border-subtle bg-surface shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-6">Criar Nova Carteira</h2>
            <form onSubmit={handleCreateWallet} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-muted">Nome da Carteira</label>
                <input 
                  type="text" 
                  value={walletName}
                  onChange={e => setWalletName(e.target.value)}
                  placeholder="Ex: Conta M-Pesa, Carteira Caixa"
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent placeholder:text-text-muted/50"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-muted">Saldo Inicial (MT)</label>
                <input 
                  type="number" 
                  step="0.01"
                  value={walletBalance}
                  onChange={e => setWalletBalance(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent font-mono placeholder:text-text-muted/50"
                  required
                />
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={() => setIsWalletModalOpen(false)}>Cancelar</Button>
                <Button type="submit">Criar Carteira</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Deposit Modal */}
      {isDepositModalOpen && depositWalletId && (
        <div className="dialog-layer fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-sm p-6 border border-border-subtle bg-surface shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-6">Carregar Carteira</h2>
            <form onSubmit={handleDeposit} className="space-y-4">
              <div className="p-3 bg-surface-variant rounded-xl border border-border-subtle mb-2">
                <p className="text-xs text-text-muted">Carteira de Destino:</p>
                <p className="text-sm font-semibold text-text-primary mt-0.5">{wallets.find(w => w.id === depositWalletId)?.name}</p>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-muted">Valor a Depositar (MT)</label>
                <input 
                  type="number" 
                  step="0.01"
                  min="0.01"
                  value={depositAmount}
                  onChange={e => setDepositAmount(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary placeholder:text-text-muted/60 focus:outline-none focus:border-success transition-colors font-mono"
                  placeholder="0.00"
                  required
                  autoFocus
                />
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={() => setIsDepositModalOpen(false)}>Cancelar</Button>
                <Button type="submit" className="bg-success hover:bg-success/80 text-on-success">Confirmar</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Transfer Wallet Modal */}
      {isTransferModalOpen && (
        <div className="dialog-layer fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border border-border-subtle bg-surface shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-6">Transferência Entre Carteiras</h2>
            <form onSubmit={handleTransfer} className="space-y-4">
              {transferError && (
                <div className="bg-error/15 border border-error/30 text-error-text p-3 rounded-xl text-xs font-semibold">
                  {transferError}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-muted">Carteira de Origem</label>
                <select 
                  value={transferFromWalletId}
                  onChange={e => setTransferFromWalletId(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                  required
                >
                  <option value="">Selecione a origem</option>
                  {wallets.map(w => (
                    <option key={w.id} value={w.id}>
                      {w.name} (Saldo: MT {w.currentBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-muted">Carteira de Destino</label>
                <select 
                  value={transferToWalletId}
                  onChange={e => setTransferToWalletId(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                  required
                >
                  <option value="">Selecione o destino</option>
                  {wallets.map(w => (
                    <option key={w.id} value={w.id}>
                      {w.name} (Saldo: MT {w.currentBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-muted">Valor a Transferir (MT)</label>
                <input 
                  type="number" 
                  step="0.01"
                  min="0.01"
                  value={transferAmount}
                  onChange={e => setTransferAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary placeholder:text-text-muted/60 focus:outline-none focus:border-accent font-mono"
                  required
                />
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={() => {
                  setIsTransferModalOpen(false);
                  setTransferFromWalletId('');
                  setTransferToWalletId('');
                  setTransferAmount('');
                  setTransferError('');
                }}>Cancelar</Button>
                <Button type="submit" className="bg-primary hover:bg-primary/80 text-white border-0">Transferir</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
      
      {/* Delete Confirmation Modal */}
      {deleteConfirmId && (
        <div className="dialog-layer fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-sm p-5 border border-error/20 bg-surface shadow-2xl">
            <h3 className="text-xl font-bold text-text-primary mb-2 font-display">Confirmar Remoção</h3>
            <p className="text-sm text-text-muted mb-5 leading-relaxed">
              {transfer
                ? 'Anular a transferência? A entrada e a saída serão removidas e os dois saldos serão repostos.'
                : originType === 'debt.amortize'
                  ? 'Anular este movimento? O saldo da carteira e o valor em aberto da dívida serão recalculados.'
                  : originType === 'goal.deposit'
                    ? 'Anular este depósito? A carteira e o valor poupado serão atualizados.'
                    : 'Remover este registo? O saldo da carteira será recalculado automaticamente.'}
            </p>
            <div className="flex justify-end gap-3">
              <Button type="button" variant="secondary" onClick={() => setDeleteConfirmId(null)}>Cancelar</Button>
              <Button type="button" onClick={executeDelete} className="bg-error hover:bg-error/80 text-white border-0">Remover</Button>
            </div>
          </Card>
        </div>
      )}

    </div>
  );
}
