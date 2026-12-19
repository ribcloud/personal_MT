import React, { useState, useEffect } from 'react';
import { Plus, Trash2, Edit2, CreditCard, CheckCircle, Circle } from 'lucide-react';
import { format } from 'date-fns';
import { useAuth } from '../contexts/AuthContext';
import { subscribeToList, createDebt, updateDebt, deleteDebt, amortizeDebt } from '../lib/api';
import { Card, Button } from '../components/ui';
import { Debt, Wallet } from '../types';

export default function Debts() {
  const { currentUser, activeProfile, profile, profiles, allowedActorProfileIds } = useAuth();
  const [profileFilter, setProfileFilter] = useState('all');

  const [debts, setDebts] = useState<Debt[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [dueDateString, setDueDateString] = useState('');
  const [isCompleted, setIsCompleted] = useState(false);

  // Amortization modal state
  const [isAmortizeModalOpen, setIsAmortizeModalOpen] = useState(false);
  const [amortizeDebtId, setAmortizeDebtId] = useState<string | null>(null);
  const [amortizeAmount, setAmortizeAmount] = useState('');
  const [amortizeSourceWalletId, setAmortizeSourceWalletId] = useState('');
  const profileMap = Object.fromEntries(profiles.map((p) => [p.id, p]));
  const visibleDebts = debts.filter((d) => profileFilter === 'all' || d.profileId === profileFilter);
  const filterProfiles = profiles.filter((p) => allowedActorProfileIds.includes(p.id));

  useEffect(() => {
    if (!currentUser) return;
    const unsubDebts = subscribeToList<Debt>(currentUser.uid, 'debts', setDebts);
    const unsubWallets = subscribeToList<Wallet>(currentUser.uid, 'wallets', setWallets);
    return () => {
      unsubDebts();
      unsubWallets();
    };
  }, [currentUser]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    const payload = {
      title,
      totalAmount: parseFloat(totalAmount),
      paidAmount: parseFloat(paidAmount) || 0,
      dueDateMillis: new Date(dueDateString).getTime(),
      isCompleted: isCompleted || (parseFloat(paidAmount) >= parseFloat(totalAmount)),
      profileId: activeProfile?.id || null,
    };

    if (editingId !== null) {
      await updateDebt(currentUser.uid, editingId, payload);
    } else {
      await createDebt(currentUser.uid, payload);
    }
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
    setIsModalOpen(true);
  };

  const openAmortizeModal = (d: Debt) => {
    setAmortizeDebtId(d.id);
    setAmortizeAmount('');
    setAmortizeSourceWalletId('');
    setIsAmortizeModalOpen(true);
  };

  const handleAmortizeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !amortizeDebtId) return;

    const d = debts.find(x => x.id === amortizeDebtId);
    if (!d) return;

    const parsedAmount = parseFloat(amortizeAmount.replace(',', '.'));
    if (isNaN(parsedAmount) || parsedAmount <= 0) return;

    const sourceWallet = amortizeSourceWalletId
      ? wallets.find(x => x.id === amortizeSourceWalletId)
      : undefined;
    if (sourceWallet && sourceWallet.currentBalance < parsedAmount) {
      alert("Aviso: A carteira não tem saldo suficiente para esta amortização. Ficará com saldo negativo.");
    }

    await amortizeDebt(currentUser.uid, {
      debtId: d.id,
      debtTitle: d.title,
      amount: parsedAmount,
      walletId: sourceWallet ? sourceWallet.id : null,
      profileId: activeProfile?.id || null,
      timestamp: Date.now(),
    });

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
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-display font-bold text-text-primary">Gestão de Dívidas</h1>
        <div className="flex items-center gap-3">
          <select
            value={profileFilter}
            onChange={(e) => setProfileFilter(e.target.value)}
            className="bg-surface-variant border border-border-subtle rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent"
            aria-label="Filtrar dívidas por perfil"
          >
            <option value="all">Todas as dívidas visíveis</option>
            {filterProfiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}{p.id === profile?.id ? ' (eu)' : ''}
              </option>
            ))}
          </select>
          <Button onClick={() => setIsModalOpen(true)}>
            <Plus className="w-5 h-5 mr-2" />
            Nova Dívida
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {visibleDebts.map((d) => (
          <Card key={d.id} className={`p-6 flex flex-col ${d.isCompleted ? 'opacity-60 border-success/30' : 'border-border-subtle hover:border-accent/50'} transition-all`}>
            <div className="flex justify-between items-start mb-4">
              <div>
                <h3 className={`font-semibold text-lg ${d.isCompleted ? 'line-through text-text-muted' : 'text-text-primary'}`}>{d.title}</h3>
                <p className="text-xs text-text-muted mt-1">
                  Vencimento: {format(new Date(d.dueDateMillis), 'dd/MM/yyyy')} · {profileMap[d.profileId || '']?.name || 'Sem perfil'}
                </p>
              </div>
              <button 
                onClick={() => toggleComplete(d)} 
                className={`p-1 rounded-full transition-colors ${d.isCompleted ? 'text-success-text' : 'text-text-muted hover:text-success-text'}`}
                title={d.isCompleted ? "Marcar como pendente" : "Marcar como concluída"}
              >
                {d.isCompleted ? <CheckCircle className="w-6 h-6" /> : <Circle className="w-6 h-6" />}
              </button>
            </div>

            <div className="mt-auto space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-text-muted">Progresso</span>
                <span className="font-semibold text-text-primary">
                  MT {d.paidAmount.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} / MT {d.totalAmount.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}
                </span>
              </div>
              
              <div className="h-2 w-full bg-surface-variant rounded-full overflow-hidden">
                <div 
                  className={`h-full transition-all duration-500 ${d.isCompleted ? 'bg-success' : 'bg-primary'}`}
                  style={{ width: `${Math.min(100, Math.max(0, (d.paidAmount / d.totalAmount) * 100))}%` }}
                />
              </div>

              <div className="flex justify-between items-center pt-3 border-t border-border-subtle mt-4">
                <span className={`text-sm font-medium ${d.isCompleted ? 'text-success-text' : 'text-error-text'}`}>
                  {d.isCompleted ? 'Concluída' : `MT ${(d.totalAmount - d.paidAmount).toLocaleString('pt-PT', { minimumFractionDigits: 2 })} pendentes`}
                </span>
                <div className="flex items-center gap-2">
                  {!d.isCompleted && (
                    <button
                      onClick={() => openAmortizeModal(d)}
                      className="text-xs bg-primary/20 hover:bg-primary/30 text-text-primary font-medium px-2.5 py-1.5 rounded-lg transition-colors"
                      title="Amortizar Dívida"
                    >
                      Amortizar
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
        ))}

        {visibleDebts.length === 0 && (
          <div className="col-span-full py-12 text-center text-text-muted">
            <CreditCard className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p className="text-lg">Não existem dívidas registadas.</p>
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-6">
              {editingId !== null ? 'Editar Dívida' : 'Nova Dívida'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Título</label>
                <input 
                  type="text" 
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                  placeholder="Ex: Empréstimo Carro"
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
              </div>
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
              {editingId !== null && (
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
              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={closeModal}>Cancelar</Button>
                <Button type="submit">Guardar</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Amortize / Deposit Modal */}
      {isAmortizeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-6">
              Amortizar Dívida
            </h2>
            <form onSubmit={handleAmortizeSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Valor a Amortizar (MT)</label>
                <input 
                  type="number" 
                  step="0.01"
                  value={amortizeAmount}
                  onChange={e => setAmortizeAmount(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                  placeholder="Ex: 500"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Retirar da Carteira (Opcional)</label>
                <select 
                  value={amortizeSourceWalletId}
                  onChange={e => setAmortizeSourceWalletId(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base focus:outline-none focus:border-accent transition-colors"
                >
                  <option value="">Nenhuma Carteira (Apenas atualizar dívida)</option>
                  {wallets.map(w => (
                    <option key={w.id} value={w.id}>
                      {w.name} (Saldo: MT {w.currentBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })})
                    </option>
                  ))}
                </select>
                <p className="text-xs text-text-muted">Se selecionar uma carteira, o valor será deduzido dela.</p>
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={() => setIsAmortizeModalOpen(false)}>Cancelar</Button>
                <Button type="submit">Confirmar Amortização</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
