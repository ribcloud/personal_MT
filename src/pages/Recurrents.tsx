import React, { useState, useEffect } from 'react';
import { Plus, Trash2, Edit2, Receipt, ArrowDownRight, ArrowUpRight, Play } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  subscribeToList,
  createRecurring,
  updateRecurring,
  deleteRecurring,
  recordExpense,
  recordIncome,
} from '../lib/api';
import { Card, Button } from '../components/ui';
import { CategorySelect } from '../components/CategorySelect';
import { RecurringTransaction } from '../types';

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

export default function Recurrents() {
  const { currentUser, activeProfile, profile, profiles, allowedActorProfileIds } = useAuth();
  const [profileFilter, setProfileFilter] = useState('all');

  const [recurrents, setRecurrents] = useState<RecurringTransaction[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(CATEGORY_OPTIONS[0]);
  const [isExpense, setIsExpense] = useState(true);
  const [recurrenceType, setRecurrenceType] = useState('Mensal');
  const profileMap = Object.fromEntries(profiles.map((p) => [p.id, p]));
  const visibleRecurrents = recurrents.filter((r) => profileFilter === 'all' || r.profileId === profileFilter);
  const filterProfiles = profiles.filter((p) => allowedActorProfileIds.includes(p.id));

  useEffect(() => {
    if (!currentUser) return;
    const unsub = subscribeToList<RecurringTransaction>(currentUser.uid, 'recurrents', setRecurrents);
    return () => unsub();
  }, [currentUser]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    const payload = {
      description,
      amount: parseFloat(amount),
      category: category || 'Geral',
      isExpense,
      recurrenceType,
      profileId: activeProfile?.id || null,
    };

    if (editingId !== null) {
      await updateRecurring(currentUser.uid, editingId, payload);
    } else {
      await createRecurring(currentUser.uid, payload);
    }
    closeModal();
  };

  const handleDelete = async (id: string) => {
    if (!currentUser) return;
    await deleteRecurring(currentUser.uid, id);
  };

  const handleLaunchManual = async (t: RecurringTransaction) => {
    if (!currentUser) return;
    try {
      const pId = activeProfile?.id || null;
      const common = {
        description: t.description,
        amount: t.amount,
        category: t.category,
        timestamp: Date.now(),
        profileId: pId,
      };
      if (t.isExpense) {
        await recordExpense(currentUser.uid, common);
        alert(`Transação de MT ${t.amount.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} para Despesa lançada com sucesso!`);
      } else {
        await recordIncome(currentUser.uid, common);
        alert(`Transação de MT ${t.amount.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} para Receita lançada com sucesso!`);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const openEditModal = (t: RecurringTransaction) => {
    setEditingId(t.id);
    setDescription(t.description);
    setAmount(t.amount.toString());
    setCategory(t.category);
    setIsExpense(t.isExpense);
    setRecurrenceType(t.recurrenceType);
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
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-display font-bold text-text-primary">Transações Recorrentes</h1>
        <div className="flex items-center gap-3">
          <select
            value={profileFilter}
            onChange={(e) => setProfileFilter(e.target.value)}
            className="bg-surface-variant border border-border-subtle rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent"
            aria-label="Filtrar recorrências por perfil"
          >
            <option value="all">Todas as recorrências visíveis</option>
            {filterProfiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}{p.id === profile?.id ? ' (eu)' : ''}
              </option>
            ))}
          </select>
          <Button onClick={() => setIsModalOpen(true)}>
            <Plus className="w-5 h-5 mr-2" />
            Adicionar
          </Button>
        </div>
      </div>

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
                visibleRecurrents.map((t) => (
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
                    <td className="px-6 py-4 text-text-primary font-medium">
                      {t.description}
                      <div className="text-xs text-text-muted font-normal">
                        {profileMap[t.profileId || '']?.name || 'Sem perfil'}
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
                    <td className="px-6 py-4 text-right flex items-center justify-end gap-1.5">
                      <button 
                        onClick={() => handleLaunchManual(t)} 
                        className="p-1 px-2.5 bg-primary/10 hover:bg-primary/20 rounded text-xs font-semibold text-accent transition-colors flex items-center gap-1"
                        title="Acionar transação manualmente"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Lançar
                      </button>
                      <button onClick={() => openEditModal(t)} className="p-2 text-text-muted hover:text-accent transition-colors" title="Editar">
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button onClick={() => handleDelete(t.id)} className="p-2 text-text-muted hover:text-error-text transition-colors" title="Apagar">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 shadow-2xl">
            <h2 className="text-xl font-display font-semibold mb-6">
              {editingId !== null ? 'Editar Recorrente' : 'Nova Recorrente'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex gap-4 mb-4">
                <label className="flex items-center gap-2 text-sm text-text-primary cursor-pointer">
                  <input type="radio" checked={isExpense} onChange={() => setIsExpense(true)} className="text-accent focus:ring-accent bg-surface-variant border-border-subtle" />
                  Despesa
                </label>
                <label className="flex items-center gap-2 text-sm text-text-primary cursor-pointer">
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
                <label className="text-sm font-medium text-text-secondary">Categoria</label>
                <CategorySelect 
                  value={category}
                  onChange={setCategory}
                  expenses={[]}
                  incomes={[]}
                  recurrents={recurrents}
                />
              </div>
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
