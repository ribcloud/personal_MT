import React, { useState, useEffect } from 'react';
import { Plus, Trash2, Edit2, PieChart } from 'lucide-react';
import { useSaveFeedback } from '../components/SaveFeedback';
import { useAuth } from '../contexts/AuthContext';
import { subscribeToList, createBudget, updateBudget, deleteBudget } from '../lib/api';
import { Card, Button } from '../components/ui';
import { CategorySelect } from '../components/CategorySelect';
import { CategoryBudget, Expense } from '../types';
import { currentMonthBudgetSpent, findDuplicateBudget } from '../lib/budget-utils';

const CATEGORY_OPTIONS = [
  "Alimentação",
  "Casa",
  "Lazer",
  "Família",
  "Trabalho",
  "Saúde",
  "Combustível",
  "Transporte",
  "Outros"
];

export default function Budgets() {
  const { currentUser, activeProfile, profile, profiles, allowedActorProfileIds } = useAuth();
  const saved = useSaveFeedback();
  const [profileFilter, setProfileFilter] = useState('all');

  const [budgets, setBudgets] = useState<CategoryBudget[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  
  const [category, setCategory] = useState(CATEGORY_OPTIONS[0]);
  const [limitAmount, setLimitAmount] = useState('');
  const [formError, setFormError] = useState('');
  const profileMap = Object.fromEntries(profiles.map((p) => [p.id, p]));
  const visibleBudgets = budgets.filter((b) => profileFilter === 'all' || b.profileId === profileFilter);
  const filterProfiles = profiles.filter((p) => allowedActorProfileIds.includes(p.id));

  useEffect(() => {
    if (!currentUser) return;
    const unsubBudgets = subscribeToList<CategoryBudget>(currentUser.uid, 'budgets', setBudgets);
    const unsubExpenses = subscribeToList<Expense>(currentUser.uid, 'expenses', setExpenses);
    
    return () => {
      unsubBudgets();
      unsubExpenses();
    };
  }, [currentUser]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setFormError('');

    const limitValue = parseFloat(limitAmount);
    if (!category.trim() || !(limitValue > 0)) {
      setFormError('Indique uma categoria e um limite válido.');
      return;
    }
    const profileId = activeProfile?.id || null;
    if (findDuplicateBudget(budgets, category, profileId, editingId)) {
      setFormError('Já existe um orçamento para esta categoria e perfil.');
      return;
    }

    const payload = {
      category: category.trim(),
      limitAmount: limitValue,
      profileId,
    };

    try {
      if (editingId !== null) {
        await updateBudget(currentUser.uid, editingId, payload);
      } else {
        await createBudget(currentUser.uid, payload);
      }
      saved('Orçamento guardado');
      closeModal();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Não foi possível guardar o orçamento.');
    }
  };

  const handleDelete = async (id: string) => {
    if (!currentUser) return;
    await deleteBudget(currentUser.uid, id);
  };

  const openNewModal = () => {
    setEditingId(null);
    setCategory(CATEGORY_OPTIONS[0]);
    setLimitAmount('');
    setFormError('');
    setIsModalOpen(true);
  };

  const openEditModal = (b: CategoryBudget) => {
    setEditingId(b.id);
    setCategory(b.category);
    setLimitAmount(b.limitAmount.toString());
    setFormError('');
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingId(null);
    setCategory(CATEGORY_OPTIONS[0]);
    setLimitAmount('');
    setFormError('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-display font-bold text-text-primary">Orçamentos por Categoria</h1>
        <div className="flex min-w-0 items-center gap-3 max-[430px]:flex-col max-[430px]:items-stretch">
          <select
            value={profileFilter}
            onChange={(e) => setProfileFilter(e.target.value)}
            className="min-w-0 max-w-full truncate bg-surface-variant border border-border-subtle rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent"
            aria-label="Filtrar orçamentos por perfil"
          >
            <option value="all">Todos os orçamentos visíveis</option>
            {filterProfiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}{p.id === profile?.id ? ' (eu)' : ''}
              </option>
            ))}
          </select>
          <Button onClick={openNewModal}>
            <Plus className="w-5 h-5 mr-2" />
            Novo Orçamento
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {visibleBudgets.map((b) => {
          const currentSpent = currentMonthBudgetSpent(b, expenses);
          const progress = Math.min(100, Math.max(0, (currentSpent / b.limitAmount) * 100));
          const isOverLimit = currentSpent > b.limitAmount;

          return (
            <Card key={b.id} className={`p-6 border transition-all ${isOverLimit ? 'border-error shadow-[0_0_15px_rgba(186,26,26,0.1)]' : 'border-border-subtle hover:border-accent/50'}`}>
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="font-semibold text-lg text-text-primary">{b.category}</h3>
                  <p className="text-xs text-text-muted">{profileMap[b.profileId || '']?.name || 'Sem perfil'}</p>
                </div>
                <div className="flex gap-1.5">
                  <button onClick={() => openEditModal(b)} className="p-1.5 text-text-muted hover:text-accent transition-colors" title="Editar">
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button onClick={() => handleDelete(b.id)} className="p-1.5 text-text-muted hover:text-error-text transition-colors" title="Apagar">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-sm items-end pb-1">
                  <span className="font-medium text-text-primary">Gasto (mês atual)</span>
                  <span className={`font-semibold ${isOverLimit ? 'text-error-text' : 'text-text-muted'}`}>
                    MT {currentSpent.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / MT {b.limitAmount.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                
                <div className="h-2 w-full bg-surface-variant rounded-full overflow-hidden">
                  <div 
                    className={`h-full progress-fill shadow-sm ${isOverLimit ? 'bg-error' : progress > 80 ? 'bg-warning' : 'bg-primary'}`}
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className="text-right">
                   <span className="text-xs text-text-muted font-medium">
                     {progress > 0 ? `${progress.toFixed(1)}%` : '0%'}
                   </span>
                </div>
              </div>
            </Card>
          );
        })}

        {visibleBudgets.length === 0 && (
          <div className="col-span-full py-16 text-center">
            <PieChart className="w-16 h-16 text-text-muted mx-auto mb-4 opacity-50" />
            <h3 className="text-lg font-medium text-text-primary mb-1">Sem orçamentos definidos</h3>
            <p className="text-text-muted">Crie limites para controlar melhor os seus gastos mensais.</p>
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="dialog-layer fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-6">
              {editingId !== null ? 'Editar Orçamento' : 'Novo Orçamento'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Categoria</label>
                <CategorySelect 
                  value={category}
                  onChange={setCategory}
                  expenses={expenses}
                  incomes={[]}
                  budgets={budgets}
                />
                <p className="text-xs text-text-muted">Selecione a categoria para controlar os gastos.</p>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary">Limite Mensal (MT)</label>
                <input 
                  type="number" 
                  step="0.01"
                  min="0.01"
                  value={limitAmount}
                  onChange={e => setLimitAmount(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                  placeholder="300.00"
                  required
                />
              </div>
              {formError && <p className="text-sm text-error-text">{formError}</p>}
              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={closeModal}>Cancelar</Button>
                <Button type="submit">Guardar</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
