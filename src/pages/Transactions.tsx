import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Trash2, Edit2, Calendar, CreditCard, Filter, ToggleLeft, ToggleRight, ArrowLeftRight } from 'lucide-react';
import { format } from 'date-fns';
import { Link, useLocation } from 'react-router-dom';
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

export default function Transactions({ type }: TransactionsProps) {
  const { currentUser, activeProfile, profile, profiles, allowedActorProfileIds } = useAuth();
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
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');

  const title = type === 'expenses' ? 'Despesas' : 'Receitas';
  const color = type === 'expenses' ? 'text-expense' : 'text-success';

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
    const common = {
      description,
      amount: parsedAmount,
      category: category || CATEGORY_OPTIONS[0],
      timestamp: editingId !== null && originalTransaction
        ? originalTransaction.timestamp
        : Date.now(),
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
  };

  // Compute filtered transactions (profile visibility is enforced by the sync runtime)
  const profileFiltered = profileFilter === 'all'
    ? transactions
    : profileFilter === '__none__'
      ? transactions.filter(t => !t.profileId)
      : transactions.filter(t => t.profileId === profileFilter);
  const filteredTransactions = selectedCategoryFilter === 'all'
    ? profileFiltered
    : profileFiltered.filter(t => t.category === selectedCategoryFilter);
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
          <p className="text-[#7A6862] text-sm mt-1">Histórico de registos de entradas e saídas associadas a carteiras.</p>
        </div>
        <Button onClick={() => setIsModalOpen(true)}>
          <Plus className="w-5 h-5 mr-2" />
          {type === 'expenses' ? 'Registar Gasto' : 'Registar Ganho'}
        </Button>
      </div>

      {actionError && (
        <div className="p-3 rounded-xl bg-error/10 border border-error/20 text-sm text-error flex items-center justify-between gap-3" role="alert">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError('')} className="text-xs underline shrink-0">Fechar</button>
        </div>
      )}

      {/* Tabs navigation list */}
      <div className="flex bg-[#FFF0EE] border border-[#E8D5CF] p-1.5 rounded-xl max-w-sm">
        <Link 
          to="/incomes" 
          className={`flex-1 py-1.5 text-center text-xs font-bold tracking-wide uppercase rounded-lg transition-all ${type === 'incomes' ? 'bg-[#1D6A51]/20 text-[#1D6A51] border border-[#1D6A51]/30 font-extrabold shadow-sm' : 'text-[#7A6862] hover:text-[#241916] hover:bg-[#FFF8F6]'}`}
        >
          Entradas (Ganhos)
        </Link>
        <Link 
          to="/expenses" 
          className={`flex-1 py-1.5 text-center text-xs font-bold tracking-wide uppercase rounded-lg transition-all ${type === 'expenses' ? 'bg-[#932C17]/20 text-[#932C17] border border-[#932C17]/30 font-extrabold shadow-sm' : 'text-[#7A6862] hover:text-[#241916] hover:bg-[#FFF8F6]'}`}
        >
          Saídas (Gastos)
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-[#7A6862] font-semibold uppercase tracking-wider">Perfil:</span>
        <select
          value={profileFilter}
          onChange={e => setProfileFilter(e.target.value)}
          className="bg-[#FFF0EE] border border-[#E8D5CF] rounded-lg px-3 py-2 text-[#241916] focus:outline-none focus:border-[#932C17]"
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
        <span className="text-[11px] text-[#7A6862]">
          {isAdmin
            ? 'Administrador: pode editar/apagar transferências. Nas restantes transações aplica-se a autoria e o prazo de 1 hora.'
            : 'Só pode editar/apagar as suas transações durante 1 hora. Transferências só podem ser alteradas pelo administrador.'}
        </span>
      </div>

      {/* Wallets & Balances Widget Section */}
      <div className="space-y-3 bg-[#FFF0EE]/30 p-5 rounded-2xl border border-[#E8D5CF]/80">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#932C17]" />
            <h2 className="text-sm font-display font-bold uppercase tracking-wider text-[#241916]">Minhas Carteiras</h2>
          </div>
          <div className="flex gap-2">
            <button 
              onClick={() => setIsTransferModalOpen(true)}
              className="text-xs bg-[#005869]/20 hover:bg-[#005869]/30 text-[#005869] font-semibold px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" /> Transferir
            </button>
            {isAdmin && (
              <button 
                onClick={() => setIsWalletModalOpen(true)}
                className="text-xs bg-[#932C17]/25 hover:bg-[#932C17]/40 text-[#932C17] font-semibold px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Adicionar Carteira
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          {wallets.length === 0 ? (
            <div className="col-span-full p-6 text-center text-xs text-[#7A6862] border border-dashed border-[#E8D5CF]/60 rounded-xl">
              Nenhuma carteira configurada. {isAdmin ? 'Crie uma carteira para rastrear os saldos da família.' : 'O administrador ainda não criou carteiras.'}
            </div>
          ) : (
            wallets.map(w => (
              <div 
                key={w.id} 
                className="p-4 bg-[#FFF0EE] border border-[#E8D5CF] rounded-xl flex flex-col justify-between relative group hover:border-[#932C17]/40 transition-all shadow-sm"
              >
                <div>
                  <div className="flex justify-between items-start gap-1">
                    <p className="text-xs font-semibold text-[#241916] truncate max-w-[80%]" title={w.name}>
                      {w.name}
                    </p>
                    {isAdmin && (
                      <button 
                        onClick={() => handleDeleteWallet(w.id)} 
                        className="opacity-0 group-hover:opacity-100 hover:text-red-400 text-[#7A6862] transition-all p-1.5" 
                        title="Apagar Carteira"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-lg font-bold text-[#005869] font-mono mt-1.5">
                    MT {w.currentBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-[#E8D5CF]">
                  <button 
                    onClick={() => {
                      setDepositWalletId(w.id);
                      setIsDepositModalOpen(true);
                    }}
                    className="w-full text-xs bg-[#1D6A51]/10 hover:bg-[#1D6A51]/20 text-[#1D6A51] font-bold py-1.5 rounded-lg transition-colors flex items-center justify-center gap-1.5"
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
      <div className="bg-[#FFF0EE]/30 p-4 rounded-xl border border-[#E8D5CF] space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#7A6862] uppercase tracking-wider">
          <Filter className="w-3.5 h-3.5 text-[#932C17]" />
          <span>Filtro Rápido por Categoria:</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setSelectedCategoryFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${selectedCategoryFilter === 'all' ? 'bg-[#932C17]/20 text-[#241916] border border-[#932C17]/43' : 'bg-surface-variant/20 border border-transparent text-[#7A6862] hover:text-[#241916] hover:bg-[#FFF8F6]'}`}
          >
            Todas
          </button>
          {allTransactionsCategories.map(opt => {
            const count = profileFiltered.filter(t => t.category === opt).length;
            return (
              <button
                key={opt}
                onClick={() => setSelectedCategoryFilter(opt)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${selectedCategoryFilter === opt ? 'bg-[#932C17]/30 text-[#932C17] border border-[#932C17]/40' : 'bg-surface-variant/20 border border-[#E8D5CF]/40 text-[#7A6862] hover:text-[#241916] hover:bg-[#FFF8F6]'} ${count === 0 ? 'opacity-40' : ''}`}
              >
                {opt} {count > 0 && <span className="ml-1 text-[10px] opacity-75 font-mono">({count})</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* Core Table */}
      <Card className="overflow-hidden border border-[#E8D5CF]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-[#FFF0EE] text-text-muted border-b border-[#E8D5CF]">
              <tr>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-[#7A6862]">Descrição</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-[#7A6862]">Categoria</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-[#7A6862]">Carteira</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-[#7A6862]">Perfil</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-[#7A6862]">Data</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-[#7A6862] text-right">Valor</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-[#7A6862] text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8D5CF] bg-transparent">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-text-muted italic">
                    Nenhum registo encontrado para {type === 'expenses' ? 'Gastos' : 'Ganhos'}{selectedCategoryFilter !== 'all' ? ` em ${selectedCategoryFilter}` : ''}.
                  </td>
                </tr>
              ) : (
                [...filteredTransactions].sort((a,b) => b.timestamp - a.timestamp).map((t) => {
                  const wName = t.walletId ? wallets.find(w => w.id === t.walletId)?.name || 'Outra' : '-';
                  const mutate = canMutate(t);
                  return (
                    <tr key={t.id} className="hover:bg-[#FFF8F6]/30 transition-colors">
                      <td className="px-6 py-4 text-text-primary font-semibold">{t.description}</td>
                      <td className="px-6 py-4">
                        <span className="bg-[#FFF0EE] text-[#7A6862] px-2.5 py-1 rounded-md text-xs border border-[#E8D5CF] font-medium">
                          {t.category}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-[#005869] font-medium text-xs">
                          {wName}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center gap-1 bg-[#FFF0EE] text-[#7A6862] px-2.5 py-1 rounded-md text-xs border border-[#E8D5CF]">
                          {profileLabel(profileMap, t.profileId)}
                          {t.profileId === profile?.id ? ' (eu)' : ''}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-text-muted font-mono text-xs">
                        <div className="flex items-center gap-1.5 flex-col items-start justify-center">
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-[#932C17]" />
                            {format(new Date(t.timestamp), 'dd/MM/yyyy HH:mm')}
                          </div>
                          {(t as any).source && (
                             <span className="text-[10px] ml-5 px-1.5 py-0.5 rounded-sm bg-[#FFF8F6] text-[#7A6862] border border-[#E8D5CF] uppercase tracking-wider">
                               VIA {(t as any).source}
                             </span>
                          )}
                        </div>
                      </td>
                      <td className={`px-6 py-4 text-right font-black font-mono ${color}`}>
                        {type === 'expenses' ? '-' : '+'}MT {t.amount.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openEditModal(t)}
                            disabled={!mutate.allowed}
                            className="p-2 text-[#7A6862] hover:text-[#932C17] transition-colors disabled:opacity-30 disabled:hover:text-[#7A6862] disabled:cursor-not-allowed"
                            title={mutate.allowed ? 'Editar' : mutate.reason || 'Não editável'}
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(t.id)}
                            disabled={!mutate.allowed}
                            className="p-2 text-[#7A6862] hover:text-red-400 transition-colors disabled:opacity-30 disabled:hover:text-[#7A6862] disabled:cursor-not-allowed"
                            title={mutate.allowed ? 'Apagar' : mutate.reason || 'Não editável'}
                          >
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

      {/* Transaction Addition Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1B110E]/55 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border border-[#E8D5CF] bg-[#FFF0EE] shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-6">
              {editingId !== null ? `Editar ${title.slice(0, -1)}` : `Nova ${title.slice(0, -1)}`}
            </h2>
            {actionError && <p className="mb-4 text-sm text-error">{actionError}</p>}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#7A6862]">Descrição</label>
                <input 
                  type="text" 
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="w-full bg-[#FFF8F6] border border-[#E8D5CF] rounded-xl px-4 py-2.5 text-[#241916] placeholder-[#7A6862]/60 focus:outline-none focus:border-[#932C17] transition-colors"
                  placeholder="Ex: Supermercado"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#7A6862]">Valor (MT)</label>
                <input 
                  type="number" 
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  className="w-full bg-[#FFF8F6] border border-[#E8D5CF] rounded-xl px-4 py-2.5 text-[#241916] placeholder-[#7A6862]/60 focus:outline-none focus:border-[#932C17] transition-colors font-mono"
                  placeholder="0.00"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#7A6862]">Categoria</label>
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
                <label className="text-sm font-medium text-[#7A6862]">Carteira de Destino</label>
                <select 
                  value={walletId}
                  onChange={e => setWalletId(e.target.value)}
                  className="w-full bg-[#FFF8F6] border border-[#E8D5CF] rounded-xl px-4 py-2.5 text-[#241916] focus:outline-none focus:border-[#932C17] transition-colors"
                >
                  <option value="">Nenhuma / Sem Carteira</option>
                  {wallets.map(w => (
                    <option key={w.id} value={w.id}>
                      {w.name} (Saldo: MT {w.currentBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })})
                    </option>
                  ))}
                </select>
              </div>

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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1B110E]/55 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border border-[#E8D5CF] bg-[#FFF0EE] shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-6">Criar Nova Carteira</h2>
            <form onSubmit={handleCreateWallet} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#7A6862]">Nome da Carteira</label>
                <input 
                  type="text" 
                  value={walletName}
                  onChange={e => setWalletName(e.target.value)}
                  placeholder="Ex: Conta M-Pesa, Carteira Caixa"
                  className="w-full bg-[#FFF8F6] border border-[#E8D5CF] rounded-xl px-4 py-2.5 text-[#241916] focus:outline-none focus:border-[#932C17] placeholder-[#7A6862]/50"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#7A6862]">Saldo Inicial (MT)</label>
                <input 
                  type="number" 
                  step="0.01"
                  value={walletBalance}
                  onChange={e => setWalletBalance(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-[#FFF8F6] border border-[#E8D5CF] rounded-xl px-4 py-2.5 text-[#241916] focus:outline-none focus:border-[#932C17] font-mono placeholder-[#7A6862]/50"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1B110E]/55 backdrop-blur-sm">
          <Card className="w-full max-w-sm p-6 border border-[#E8D5CF] bg-[#FFF0EE] shadow-2xl animate-fade-in">
            <h2 className="text-xl font-display font-semibold mb-6">Carregar Carteira</h2>
            <form onSubmit={handleDeposit} className="space-y-4">
              <div className="p-3 bg-[#FFF8F6] rounded-xl border border-[#E8D5CF] mb-2">
                <p className="text-xs text-[#7A6862]">Carteira de Destino:</p>
                <p className="text-sm font-semibold text-[#241916] mt-0.5">{wallets.find(w => w.id === depositWalletId)?.name}</p>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#7A6862]">Valor a Depositar (MT)</label>
                <input 
                  type="number" 
                  step="0.01"
                  min="0.01"
                  value={depositAmount}
                  onChange={e => setDepositAmount(e.target.value)}
                  className="w-full bg-[#FFF8F6] border border-[#E8D5CF] rounded-xl px-4 py-2.5 text-[#241916] placeholder-[#7A6862]/60 focus:outline-none focus:border-[#1D6A51] transition-colors font-mono"
                  placeholder="0.00"
                  required
                  autoFocus
                />
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={() => setIsDepositModalOpen(false)}>Cancelar</Button>
                <Button type="submit" className="bg-[#1D6A51] hover:bg-[#1D6A51]/80 text-[#FFF0EE]">Confirmar</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Transfer Wallet Modal */}
      {isTransferModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1B110E]/55 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border border-[#E8D5CF] bg-[#FFF0EE] shadow-2xl animate-fade-in">
            <h2 className="text-xl font-display font-semibold mb-6">Transferência Entre Carteiras</h2>
            <form onSubmit={handleTransfer} className="space-y-4">
              {transferError && (
                <div className="bg-red-500/15 border border-red-500/30 text-red-400 p-3 rounded-xl text-xs font-semibold">
                  {transferError}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#7A6862]">Carteira de Origem</label>
                <select 
                  value={transferFromWalletId}
                  onChange={e => setTransferFromWalletId(e.target.value)}
                  className="w-full bg-[#FFF8F6] border border-[#E8D5CF] rounded-xl px-4 py-2.5 text-[#241916] focus:outline-none focus:border-[#932C17]"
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
                <label className="text-sm font-medium text-[#7A6862]">Carteira de Destino</label>
                <select 
                  value={transferToWalletId}
                  onChange={e => setTransferToWalletId(e.target.value)}
                  className="w-full bg-[#FFF8F6] border border-[#E8D5CF] rounded-xl px-4 py-2.5 text-[#241916] focus:outline-none focus:border-[#932C17]"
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
                <label className="text-sm font-medium text-[#7A6862]">Valor a Transferir (MT)</label>
                <input 
                  type="number" 
                  step="0.01"
                  min="0.01"
                  value={transferAmount}
                  onChange={e => setTransferAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-[#FFF8F6] border border-[#E8D5CF] rounded-xl px-4 py-2.5 text-[#241916] placeholder-[#7A6862]/60 focus:outline-none focus:border-[#932C17] font-mono"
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
                <Button type="submit" className="bg-[#932C17] hover:bg-[#932C17]/80 text-white border-0">Transferir</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
      
      {/* Delete Confirmation Modal */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#1B110E]/55 backdrop-blur-sm">
          <Card className="w-full max-w-sm p-5 border border-red-500/20 bg-[#FFF0EE] shadow-2xl">
            <h3 className="text-xl font-bold text-[#241916] mb-2 font-display">Confirmar Remoção</h3>
            <p className="text-sm text-[#7A6862] mb-5 leading-relaxed">
              Tem certeza que deseja remover este registo? O saldo associado da carteira será recalculado automaticamente.
            </p>
            <div className="flex justify-end gap-3">
              <Button type="button" variant="secondary" onClick={() => setDeleteConfirmId(null)}>Cancelar</Button>
              <Button type="button" onClick={executeDelete} className="bg-red-500 hover:bg-red-600 text-[#241916] border-0">Remover</Button>
            </div>
          </Card>
        </div>
      )}

    </div>
  );
}
