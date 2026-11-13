import React, { useState, useEffect } from 'react';
import { Plus, Trash2, Edit2, Calendar, CreditCard, Filter, ToggleLeft, ToggleRight, ArrowLeftRight } from 'lucide-react';
import { format } from 'date-fns';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { subscribeToList, addEntity, updateEntity, deleteEntity, generateUUID } from '../lib/api';
import { Card, Button } from '../components/ui';
import { CategorySelect } from '../components/CategorySelect';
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
  const { currentUser, activeProfile, profiles } = useAuth();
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
  const [walletProfileId, setWalletProfileId] = useState('');

  // Wallet deposit parameters
  const [isDepositModalOpen, setIsDepositModalOpen] = useState(false);
  const [depositWalletId, setDepositWalletId] = useState<string | null>(null);
  const [depositAmount, setDepositAmount] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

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

  // Transaction Save/Submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    const parsedAmount = parseFloat(amount);
    const payload = {
      id: editingId !== null ? editingId : generateUUID(),
      description,
      amount: parsedAmount,
      category: category || CATEGORY_OPTIONS[0],
      timestamp: editingId !== null && originalTransaction 
        ? originalTransaction.timestamp 
        : Date.now(),
      profileId: activeProfile?.id || null,
      walletId: walletId || null,
      isDeleted: false,
      updatedAt: Date.now()
    };

    if (editingId !== null && originalTransaction) {
      // Revert previous wallet impact
      if (originalTransaction.walletId) {
        const oldWallet = wallets.find(w => w.id === originalTransaction.walletId);
        if (oldWallet) {
          const revertBalance = type === 'expenses'
            ? oldWallet.currentBalance + originalTransaction.amount
            : oldWallet.currentBalance - originalTransaction.amount;
          
          oldWallet.currentBalance = revertBalance;
          await updateEntity(currentUser.uid, 'wallets', {
            ...oldWallet,
            currentBalance: revertBalance,
            updatedAt: Date.now()
          });
        }
      }

      // Add actual updated transaction
      await updateEntity(currentUser.uid, type, payload);

      // Apply new wallet impact
      if (walletId) {
        const newWallet = wallets.find(w => w.id === walletId);
        if (newWallet) {
          const appliedBalance = type === 'expenses'
            ? newWallet.currentBalance - parsedAmount
            : newWallet.currentBalance + parsedAmount;
          await updateEntity(currentUser.uid, 'wallets', {
            ...newWallet,
            currentBalance: appliedBalance,
            updatedAt: Date.now()
          });
        }
      }
    } else {
      // Create new transaction
      await addEntity(currentUser.uid, type, payload);

      // Apply wallet impact
      if (walletId) {
        const targetWallet = wallets.find(w => w.id === walletId);
        if (targetWallet) {
          const appliedBalance = type === 'expenses'
            ? targetWallet.currentBalance - parsedAmount
            : targetWallet.currentBalance + parsedAmount;
          await updateEntity(currentUser.uid, 'wallets', {
            ...targetWallet,
            currentBalance: appliedBalance,
            updatedAt: Date.now()
          });
        }
      }
    }
    closeModal();
  };

  // Transaction delete with dynamic reversion
  const handleDelete = (id: string) => {
    setDeleteConfirmId(id);
  };

  const executeDelete = async () => {
    if (!currentUser || !deleteConfirmId) return;
    const tToDelete = transactions.find(t => t.id === deleteConfirmId);
    if (tToDelete && tToDelete.walletId) {
      const targetWallet = wallets.find(w => w.id === tToDelete.walletId);
      if (targetWallet) {
        const revertBalance = type === 'expenses'
          ? targetWallet.currentBalance + tToDelete.amount
          : targetWallet.currentBalance - tToDelete.amount;
        await updateEntity(currentUser.uid, 'wallets', {
          ...targetWallet,
          currentBalance: revertBalance,
          updatedAt: Date.now()
        });
      }
    }
    await deleteEntity(currentUser.uid, type, deleteConfirmId);
    setDeleteConfirmId(null);
  };

  // Wallet creation
  const handleCreateWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    const newWallet: Wallet = {
      id: generateUUID(),
      name: walletName,
      currentBalance: parseFloat(walletBalance) || 0,
      profileId: walletProfileId || activeProfile?.id || null,
      isDeleted: false,
      updatedAt: Date.now()
    };

    await addEntity(currentUser.uid, 'wallets', newWallet);
    setWalletName('');
    setWalletBalance('');
    setWalletProfileId('');
    setIsWalletModalOpen(false);
  };

  // Wallet soft-deletion
  const handleDeleteWallet = async (id: string) => {
    if (!currentUser) return;
    await deleteEntity(currentUser.uid, 'wallets', id);
  };

  // Wallet deposit
  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !depositWalletId) return;

    const parsedAmount = parseFloat(depositAmount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) return;

    const targetWallet = wallets.find(w => w.id === depositWalletId);
    if (targetWallet) {
      // 1. Create income transaction
      const payload: Income = {
        id: generateUUID(),
        description: `Depósito em ${targetWallet.name}`,
        amount: parsedAmount,
        category: 'Outros',
        timestamp: Date.now(),
        profileId: activeProfile?.id || null,
        walletId: targetWallet.id,
        isDeleted: false,
        updatedAt: Date.now()
      };
      await addEntity(currentUser.uid, 'incomes', payload);

      // 2. Update wallet balance
      await updateEntity(currentUser.uid, 'wallets', {
        ...targetWallet,
        currentBalance: targetWallet.currentBalance + parsedAmount,
        updatedAt: Date.now()
      });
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

    // Prepare objects
    const updatedSource = {
      ...sourceWallet,
      currentBalance: sourceWallet.currentBalance - parsedAmount,
      updatedAt: Date.now()
    };

    const updatedDest = {
      ...destWallet,
      currentBalance: destWallet.currentBalance + parsedAmount,
      updatedAt: Date.now()
    };

    const expensePayload: Expense = {
      id: generateUUID(),
      description: `Transf. saída para ${destWallet.name}`,
      amount: parsedAmount,
      category: 'Transferência',
      timestamp: Date.now(),
      profileId: activeProfile?.id || null,
      walletId: sourceWallet.id,
      isDeleted: false,
      updatedAt: Date.now(),
      source: 'web',
      isTransfer: true
    };

    const incomePayload: Income = {
      id: generateUUID(),
      description: `Transf. entrada de ${sourceWallet.name}`,
      amount: parsedAmount,
      category: 'Transferência',
      timestamp: Date.now(),
      profileId: activeProfile?.id || null,
      walletId: destWallet.id,
      isDeleted: false,
      updatedAt: Date.now(),
      source: 'web',
      isTransfer: true
    };

    try {
      await updateEntity(currentUser.uid, 'wallets', updatedSource);
      await updateEntity(currentUser.uid, 'wallets', updatedDest);
      await addEntity(currentUser.uid, 'expenses', expensePayload);
      await addEntity(currentUser.uid, 'incomes', incomePayload);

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

  const openEditModal = (t: Expense | Income) => {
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

  // Compute filtered transactions
  const filteredTransactions = selectedCategoryFilter === 'all'
    ? transactions
    : transactions.filter(t => t.category === selectedCategoryFilter);

  return (
    <div className="space-y-6 select-none font-sans">
      
      {/* Title Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-display font-bold text-text-primary">Giro de Caixa</h1>
          <p className="text-[#94A3B8] text-sm mt-1">Histórico de registos de entradas e saídas associadas a carteiras.</p>
        </div>
        <Button onClick={() => setIsModalOpen(true)}>
          <Plus className="w-5 h-5 mr-2" />
          {type === 'expenses' ? 'Registar Gasto' : 'Registar Ganho'}
        </Button>
      </div>

      {/* Tabs navigation list */}
      <div className="flex bg-[#13152C] border border-[#1D203D] p-1.5 rounded-xl max-w-sm">
        <Link 
          to="/incomes" 
          className={`flex-1 py-1.5 text-center text-xs font-bold tracking-wide uppercase rounded-lg transition-all ${type === 'incomes' ? 'bg-[#00D28A]/20 text-[#00D28A] border border-[#00D28A]/30 font-extrabold shadow-sm' : 'text-[#94A3B8] hover:text-white hover:bg-[#1B1D39]'}`}
        >
          Entradas (Ganhos)
        </Link>
        <Link 
          to="/expenses" 
          className={`flex-1 py-1.5 text-center text-xs font-bold tracking-wide uppercase rounded-lg transition-all ${type === 'expenses' ? 'bg-[#FF2E93]/20 text-[#FF2E93] border border-[#FF2E93]/30 font-extrabold shadow-sm' : 'text-[#94A3B8] hover:text-white hover:bg-[#1B1D39]'}`}
        >
          Saídas (Gastos)
        </Link>
      </div>

      {/* Wallets & Balances Widget Section */}
      <div className="space-y-3 bg-[#13152C]/30 p-5 rounded-2xl border border-[#1D203D]/80">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#7E3FF2]" />
            <h2 className="text-sm font-display font-bold uppercase tracking-wider text-white">Minhas Carteiras</h2>
          </div>
          <div className="flex gap-2">
            <button 
              onClick={() => setIsTransferModalOpen(true)}
              className="text-xs bg-[#00C4FF]/20 hover:bg-[#00C4FF]/30 text-[#00C4FF] font-semibold px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" /> Transferir
            </button>
            <button 
              onClick={() => setIsWalletModalOpen(true)}
              className="text-xs bg-[#7E3FF2]/25 hover:bg-[#7E3FF2]/40 text-[#a855f7] font-semibold px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Adicionar Carteira
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          {wallets.length === 0 ? (
            <div className="col-span-full p-6 text-center text-xs text-[#94A3B8] border border-dashed border-[#1D203D]/60 rounded-xl">
              Nenhuma carteira configurada. Crie uma carteira para rastrear seus saldos de transações!
            </div>
          ) : (
            wallets.map(w => (
              <div 
                key={w.id} 
                className="p-4 bg-[#13152C] border border-[#1D203D] rounded-xl flex flex-col justify-between relative group hover:border-[#7E3FF2]/40 transition-all shadow-sm"
              >
                <div>
                  <div className="flex justify-between items-start gap-1">
                    <p className="text-xs font-semibold text-white truncate max-w-[80%]" title={w.name}>
                      {w.name}
                    </p>
                    <button 
                      onClick={() => handleDeleteWallet(w.id)} 
                      className="opacity-0 group-hover:opacity-100 hover:text-red-400 text-[#94A3B8] transition-all p-1.5" 
                      title="Apagar Carteira"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-lg font-bold text-[#00C4FF] font-mono mt-1.5">
                    MT {w.currentBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                </div>
                {w.profileId && (
                  <p className="text-[9.5px] text-[#94A3B8] mt-2 italic">
                    Titular: {profiles.find(p => p.id === w.profileId)?.nickname || 'Geral'}
                  </p>
                )}
                <div className="mt-4 pt-3 border-t border-[#1D203D]">
                  <button 
                    onClick={() => {
                      setDepositWalletId(w.id);
                      setIsDepositModalOpen(true);
                    }}
                    className="w-full text-xs bg-[#00D28A]/10 hover:bg-[#00D28A]/20 text-[#00D28A] font-bold py-1.5 rounded-lg transition-colors flex items-center justify-center gap-1.5"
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
      <div className="bg-[#13152C]/30 p-4 rounded-xl border border-[#1D203D] space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#94A3B8] uppercase tracking-wider">
          <Filter className="w-3.5 h-3.5 text-[#a855f7]" />
          <span>Filtro Rápido por Categoria:</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setSelectedCategoryFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${selectedCategoryFilter === 'all' ? 'bg-[#7E3FF2]/20 text-white border border-[#7E3FF2]/43' : 'bg-surface-variant/20 border border-transparent text-[#94A3B8] hover:text-white hover:bg-[#1B1D39]'}`}
          >
            Todas
          </button>
          {allTransactionsCategories.map(opt => {
            const count = transactions.filter(t => t.category === opt).length;
            return (
              <button
                key={opt}
                onClick={() => setSelectedCategoryFilter(opt)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${selectedCategoryFilter === opt ? 'bg-[#7E3FF2]/30 text-[#a855f7] border border-[#a855f7]/40' : 'bg-surface-variant/20 border border-[#1d203d]/40 text-[#94A3B8] hover:text-white hover:bg-[#1B1D39]'} ${count === 0 ? 'opacity-40' : ''}`}
              >
                {opt} {count > 0 && <span className="ml-1 text-[10px] opacity-75 font-mono">({count})</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* Core Table */}
      <Card className="overflow-hidden border border-[#1D203D]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-[#13152C] text-text-muted border-b border-[#1D203D]">
              <tr>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-[#94A3B8]">Descrição</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-[#94A3B8]">Categoria</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-[#94A3B8]">Carteira</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-[#94A3B8]">Data</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-[#94A3B8] text-right">Valor</th>
                <th className="px-6 py-4 font-semibold text-xs uppercase tracking-wider text-[#94A3B8] text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D203D] bg-transparent">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-text-muted italic">
                    Nenhum registo encontrado para {type === 'expenses' ? 'Gastos' : 'Ganhos'}{selectedCategoryFilter !== 'all' ? ` em ${selectedCategoryFilter}` : ''}.
                  </td>
                </tr>
              ) : (
                filteredTransactions.sort((a,b) => b.timestamp - a.timestamp).map((t) => {
                  const wName = t.walletId ? wallets.find(w => w.id === t.walletId)?.name || 'Outra' : '-';
                  return (
                    <tr key={t.id} className="hover:bg-[#1B1D39]/30 transition-colors">
                      <td className="px-6 py-4 text-text-primary font-semibold">{t.description}</td>
                      <td className="px-6 py-4">
                        <span className="bg-[#13152C] text-[#94A3B8] px-2.5 py-1 rounded-md text-xs border border-[#1D203D] font-medium">
                          {t.category}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-[#00C4FF] font-medium text-xs">
                          {wName}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-text-muted font-mono text-xs">
                        <div className="flex items-center gap-1.5 flex-col items-start justify-center">
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-[#7E3FF2]" />
                            {format(new Date(t.timestamp), 'dd/MM/yyyy HH:mm')}
                          </div>
                          {(t as any).source && (
                             <span className="text-[10px] ml-5 px-1.5 py-0.5 rounded-sm bg-[#1B1D39] text-[#94A3B8] border border-[#1D203D] uppercase tracking-wider">
                               VIA {(t as any).source}
                             </span>
                          )}
                        </div>
                      </td>
                      <td className={`px-6 py-4 text-right font-black font-mono ${color}`}>
                        {type === 'expenses' ? '-' : '+'}MT {t.amount.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-6 py-4 text-right">
                        {activeProfile?.isAdmin ? (
                          <div className="flex items-center justify-end gap-1">
                            <button onClick={() => openEditModal(t)} className="p-2 text-[#94A3B8] hover:text-[#7E3FF2] transition-colors" title="Editar">
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button onClick={() => handleDelete(t.id)} className="p-2 text-[#94A3B8] hover:text-red-400 transition-colors" title="Apagar">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-text-muted italic">Sem permissão</span>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/85 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border border-[#1D203D] bg-[#13152C] shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-6">
              {editingId !== null ? `Editar ${title.slice(0, -1)}` : `Nova ${title.slice(0, -1)}`}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#94A3B8]">Descrição</label>
                <input 
                  type="text" 
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="w-full bg-[#1B1D39] border border-[#1D203D] rounded-xl px-4 py-2.5 text-white placeholder-[#94A3B8]/60 focus:outline-none focus:border-[#7E3FF2] transition-colors"
                  placeholder="Ex: Supermercado"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#94A3B8]">Valor (MT)</label>
                <input 
                  type="number" 
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  className="w-full bg-[#1B1D39] border border-[#1D203D] rounded-xl px-4 py-2.5 text-white placeholder-[#94A3B8]/60 focus:outline-none focus:border-[#7E3FF2] transition-colors font-mono"
                  placeholder="0.00"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#94A3B8]">Categoria</label>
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
                <label className="text-sm font-medium text-[#94A3B8]">Carteira de Destino</label>
                <select 
                  value={walletId}
                  onChange={e => setWalletId(e.target.value)}
                  className="w-full bg-[#1B1D39] border border-[#1D203D] rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-[#7E3FF2] transition-colors"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/85 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border border-[#1D203D] bg-[#13152C] shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-6">Criar Nova Carteira</h2>
            <form onSubmit={handleCreateWallet} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#94A3B8]">Nome da Carteira</label>
                <input 
                  type="text" 
                  value={walletName}
                  onChange={e => setWalletName(e.target.value)}
                  placeholder="Ex: Conta M-Pesa, Carteira Caixa"
                  className="w-full bg-[#1B1D39] border border-[#1D203D] rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-[#7E3FF2] placeholder-[#94A3B8]/50"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#94A3B8]">Saldo Inicial (MT)</label>
                <input 
                  type="number" 
                  step="0.01"
                  value={walletBalance}
                  onChange={e => setWalletBalance(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-[#1B1D39] border border-[#1D203D] rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-[#7E3FF2] font-mono placeholder-[#94A3B8]/50"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#94A3B8]">Titular (Membro de Família)</label>
                <select 
                  value={walletProfileId} 
                  onChange={e => setWalletProfileId(e.target.value)}
                  className="w-full bg-[#1B1D39] border border-[#1D203D] rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-[#7E3FF2]"
                >
                  <option value="">Geral / Toda a Família</option>
                  {profiles.map(p => (
                    <option key={p.id} value={p.id}>{p.nickname} ({p.name})</option>
                  ))}
                </select>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/85 backdrop-blur-sm">
          <Card className="w-full max-w-sm p-6 border border-[#1D203D] bg-[#13152C] shadow-2xl animate-fade-in">
            <h2 className="text-xl font-display font-semibold mb-6">Carregar Carteira</h2>
            <form onSubmit={handleDeposit} className="space-y-4">
              <div className="p-3 bg-[#1B1D39] rounded-xl border border-[#1D203D] mb-2">
                <p className="text-xs text-[#94A3B8]">Carteira de Destino:</p>
                <p className="text-sm font-semibold text-white mt-0.5">{wallets.find(w => w.id === depositWalletId)?.name}</p>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#94A3B8]">Valor a Depositar (MT)</label>
                <input 
                  type="number" 
                  step="0.01"
                  min="0.01"
                  value={depositAmount}
                  onChange={e => setDepositAmount(e.target.value)}
                  className="w-full bg-[#1B1D39] border border-[#1D203D] rounded-xl px-4 py-2.5 text-white placeholder-[#94A3B8]/60 focus:outline-none focus:border-[#00D28A] transition-colors font-mono"
                  placeholder="0.00"
                  required
                  autoFocus
                />
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={() => setIsDepositModalOpen(false)}>Cancelar</Button>
                <Button type="submit" className="bg-[#00D28A] hover:bg-[#00D28A]/80 text-[#13152C]">Confirmar</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Transfer Wallet Modal */}
      {isTransferModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/85 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border border-[#1D203D] bg-[#13152C] shadow-2xl animate-fade-in">
            <h2 className="text-xl font-display font-semibold mb-6">Transferência Entre Carteiras</h2>
            <form onSubmit={handleTransfer} className="space-y-4">
              {transferError && (
                <div className="bg-red-500/15 border border-red-500/30 text-red-400 p-3 rounded-xl text-xs font-semibold">
                  {transferError}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#94A3B8]">Carteira de Origem</label>
                <select 
                  value={transferFromWalletId}
                  onChange={e => setTransferFromWalletId(e.target.value)}
                  className="w-full bg-[#1B1D39] border border-[#1D203D] rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-[#7E3FF2]"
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
                <label className="text-sm font-medium text-[#94A3B8]">Carteira de Destino</label>
                <select 
                  value={transferToWalletId}
                  onChange={e => setTransferToWalletId(e.target.value)}
                  className="w-full bg-[#1B1D39] border border-[#1D203D] rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-[#7E3FF2]"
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
                <label className="text-sm font-medium text-[#94A3B8]">Valor a Transferir (MT)</label>
                <input 
                  type="number" 
                  step="0.01"
                  min="0.01"
                  value={transferAmount}
                  onChange={e => setTransferAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-[#1B1D39] border border-[#1D203D] rounded-xl px-4 py-2.5 text-white placeholder-[#94A3B8]/60 focus:outline-none focus:border-[#7E3FF2] font-mono"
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
                <Button type="submit" className="bg-[#7E3FF2] hover:bg-[#7E3FF2]/80 text-white border-0">Transferir</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
      
      {/* Delete Confirmation Modal */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-background/85 backdrop-blur-sm">
          <Card className="w-full max-w-sm p-5 border border-red-500/20 bg-[#13152C] shadow-2xl">
            <h3 className="text-xl font-bold text-white mb-2 font-display">Confirmar Remoção</h3>
            <p className="text-sm text-[#94A3B8] mb-5 leading-relaxed">
              Tem certeza que deseja remover este registo? O saldo associado da carteira será recalculado automaticamente.
            </p>
            <div className="flex justify-end gap-3">
              <Button type="button" variant="secondary" onClick={() => setDeleteConfirmId(null)}>Cancelar</Button>
              <Button type="button" onClick={executeDelete} className="bg-red-500 hover:bg-red-600 text-white border-0">Remover</Button>
            </div>
          </Card>
        </div>
      )}

    </div>
  );
}
