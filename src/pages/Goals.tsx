import React, { useState, useEffect } from 'react';
import { Plus, Trash2, Edit2, Target } from 'lucide-react';
import { format } from 'date-fns';
import { useSaveFeedback } from '../components/SaveFeedback';
import { useAuth } from '../contexts/AuthContext';
import { subscribeToList, createGoal, updateGoal, deleteGoal, depositToGoal } from '../lib/api';
import { Card, Button } from '../components/ui';
import { Goal, Wallet } from '../types';

export default function Goals() {
  const { currentUser, activeProfile, profile, profiles, allowedActorProfileIds } = useAuth();
  const saved = useSaveFeedback();
  const [profileFilter, setProfileFilter] = useState('all');

  const [goals, setGoals] = useState<Goal[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('');
  const [deadlineString, setDeadlineString] = useState('');

  // Fund addition modal state
  const [isFundModalOpen, setIsFundModalOpen] = useState(false);
  const [fundGoalId, setFundGoalId] = useState<string | null>(null);
  const [fundAmount, setFundAmount] = useState('');
  const [fundSourceWalletId, setFundSourceWalletId] = useState('');
  const profileMap = Object.fromEntries(profiles.map((p) => [p.id, p]));
  const visibleGoals = goals.filter((g) => profileFilter === 'all' || g.profileId === profileFilter);
  const filterProfiles = profiles.filter((p) => allowedActorProfileIds.includes(p.id));

  useEffect(() => {
    if (!currentUser) return;
    const unsubGoals = subscribeToList<Goal>(currentUser.uid, 'goals', setGoals);
    const unsubWallets = subscribeToList<Wallet>(currentUser.uid, 'wallets', setWallets);
    return () => {
      unsubGoals();
      unsubWallets();
    };
  }, [currentUser]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    const payload = {
      title,
      targetAmount: parseFloat(targetAmount),
      currentAmount: parseFloat(currentAmount) || 0,
      deadlineMillis: new Date(deadlineString).getTime(),
      profileId: activeProfile?.id || null,
    };

    if (editingId !== null) {
      await updateGoal(currentUser.uid, editingId, payload);
    } else {
      await createGoal(currentUser.uid, payload);
    }
    saved('Objetivo guardado');
    closeModal();
  };

  const handleDelete = async (id: string) => {
    if (!currentUser) return;
    await deleteGoal(currentUser.uid, id);
  };

  const openEditModal = (g: Goal) => {
    setEditingId(g.id);
    setTitle(g.title);
    setTargetAmount(g.targetAmount.toString());
    setCurrentAmount(g.currentAmount.toString());
    setDeadlineString(format(new Date(g.deadlineMillis), 'yyyy-MM-dd'));
    setIsModalOpen(true);
  };

  const openAddAmountModal = (g: Goal) => {
    setFundGoalId(g.id);
    setFundAmount('');
    setFundSourceWalletId('');
    setIsFundModalOpen(true);
  };

  const handleFundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !fundGoalId) return;

    const g = goals.find(x => x.id === fundGoalId);
    if (!g) return;

    const parsedAmount = parseFloat(fundAmount.replace(',', '.'));
    if (isNaN(parsedAmount) || parsedAmount <= 0) return;

    const sourceWallet = fundSourceWalletId
      ? wallets.find(x => x.id === fundSourceWalletId)
      : undefined;
    if (sourceWallet && sourceWallet.currentBalance < parsedAmount) {
      alert("Aviso: A carteira não tem saldo suficiente. A ação continuará com saldo negativo.");
    }

    await depositToGoal(currentUser.uid, {
      goalId: g.id,
      goalTitle: g.title,
      amount: parsedAmount,
      walletId: sourceWallet ? sourceWallet.id : null,
      profileId: activeProfile?.id || null,
      timestamp: Date.now(),
    });

    saved('Reforço registado');
    setIsFundModalOpen(false);
    setFundGoalId(null);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingId(null);
    setTitle('');
    setTargetAmount('');
    setCurrentAmount('');
    setDeadlineString('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-display font-bold text-text-primary">Objetivos de Poupança</h1>
        <div className="flex min-w-0 items-center gap-3 max-[430px]:flex-col max-[430px]:items-stretch">
          <select
            value={profileFilter}
            onChange={(e) => setProfileFilter(e.target.value)}
            className="min-w-0 max-w-full truncate bg-surface-variant border border-border-subtle rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent"
            aria-label="Filtrar objetivos por perfil"
          >
            <option value="all">Todos os objetivos visíveis</option>
            {filterProfiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}{p.id === profile?.id ? ' (eu)' : ''}
              </option>
            ))}
          </select>
          <Button onClick={() => setIsModalOpen(true)}>
            <Plus className="w-5 h-5 mr-2" />
            Novo Objetivo
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {visibleGoals.map((g) => {
          const progress = Math.min(100, Math.max(0, (g.currentAmount / g.targetAmount) * 100));
          const isCompleted = g.currentAmount >= g.targetAmount;
          
          return (
            <Card key={g.id} className={`p-6 border ${isCompleted ? 'border-info/50 shadow-[0_0_15px_rgba(0,88,105,0.15)] bg-surface-variant' : 'border-border-subtle'} `}>
              <div className="flex justify-between items-start mb-6">
                <div>
                  <h3 className="font-semibold text-xl text-text-primary mb-1">{g.title}</h3>
                  <p className="text-sm text-text-muted flex items-center gap-1.5">
                    <Target className="w-4 h-4" /> 
                    Alvo: {format(new Date(g.deadlineMillis), 'MMMM yyyy')} · {profileMap[g.profileId || '']?.name || 'Sem perfil'}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => openEditModal(g)} className="p-1.5 text-text-muted hover:text-accent transition-colors" title="Editar">
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button onClick={() => handleDelete(g.id)} className="p-1.5 text-text-muted hover:text-error-text transition-colors" title="Apagar">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex justify-between items-end">
                  <span className="text-3xl font-display font-bold text-info-text">
                    MT {g.currentAmount.toLocaleString('pt-PT', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                  </span>
                  <span className="text-text-muted font-medium mb-1">
                    de MT {g.targetAmount.toLocaleString('pt-PT', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                  </span>
                </div>
                
                <div className="h-3 w-full bg-surface-variant/80 rounded-full overflow-hidden border border-border-subtle">
                  <div 
                    className={`h-full progress-fill ${isCompleted ? 'bg-success shadow-[0_0_8px_rgba(29,106,81,0.8)]' : 'bg-info shadow-[0_0_8px_rgba(0,88,105,0.5)]'}`}
                    style={{ width: `${progress}%` }}
                  />
                </div>
                
                <div className="flex justify-between items-center text-sm pt-2">
                  <span className={isCompleted ? 'text-success-text font-medium' : 'text-text-muted'}>
                    {progress.toFixed(1)}% concluído
                  </span>
                  {!isCompleted && (
                    <button 
                      onClick={() => openAddAmountModal(g)}
                      className="text-accent hover:text-accent font-medium underline-offset-4 hover:underline transition-all"
                    >
                      Depositar Valor
                    </button>
                  )}
                </div>
              </div>
            </Card>
          );
        })}

        {visibleGoals.length === 0 && (
          <div className="col-span-full py-16 text-center">
            <Target className="w-16 h-16 text-text-muted mx-auto mb-4 opacity-50" />
            <h3 className="text-lg font-medium text-text-primary mb-1">Sem metas definidas</h3>
            <p className="text-text-muted">Crie uma nova meta para começar a poupar focadamente.</p>
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="dialog-layer fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-6">
              {editingId !== null ? 'Editar Meta' : 'Nova Meta'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Título do Objetivo</label>
                <input 
                  type="text" 
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                  placeholder="Ex: Fundo de Emergência"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-secondary">Objetivo Final (MT)</label>
                  <input 
                    type="number" 
                    step="0.01"
                    min="0.01"
                    value={targetAmount}
                    onChange={e => setTargetAmount(e.target.value)}
                    className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                    placeholder="5000.00"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-secondary">Valor Atual (MT)</label>
                  <input 
                    type="number" 
                    step="0.01"
                    min="0"
                    value={currentAmount}
                    onChange={e => setCurrentAmount(e.target.value)}
                    className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                    placeholder="0.00"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Data Alvo</label>
                <input 
                  type="date" 
                  value={deadlineString}
                  onChange={e => setDeadlineString(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                  required
                />
              </div>
              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={closeModal}>Cancelar</Button>
                <Button type="submit">Guardar</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Fund / Deposit Modal */}
      {isFundModalOpen && (
        <div className="dialog-layer fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-6">
              Depositar Valor no Objetivo
            </h2>
            <form onSubmit={handleFundSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Valor a Depositar (MT)</label>
                <input 
                  type="number" 
                  step="0.01"
                  value={fundAmount}
                  onChange={e => setFundAmount(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                  placeholder="Ex: 500"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Retirar da Carteira (Opcional)</label>
                <select 
                  value={fundSourceWalletId}
                  onChange={e => setFundSourceWalletId(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base focus:outline-none focus:border-accent transition-colors"
                >
                  <option value="">Nenhuma Carteira (Apenas atualizar meta)</option>
                  {wallets.map(w => (
                    <option key={w.id} value={w.id}>
                      {w.name} (Saldo: MT {w.currentBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })})
                    </option>
                  ))}
                </select>
                <p className="text-xs text-text-muted">Se selecionar uma carteira, o valor será deduzido dela.</p>
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={() => setIsFundModalOpen(false)}>Cancelar</Button>
                <Button type="submit">Confirmar Depósito</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
