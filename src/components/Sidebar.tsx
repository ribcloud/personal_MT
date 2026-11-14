import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { 
  Home, 
  RefreshCw, 
  ChevronDown, 
  ChevronUp, 
  Receipt, 
  PieChart, 
  CreditCard, 
  Target, 
  FileText, 
  Menu, 
  MoreVertical, 
  LogOut, 
  UserCircle,
  AlertOctagon,
  Lock,
  X
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { subscribeToList } from '../lib/api';
import { signOut } from 'firebase/auth';
import { auth, db } from '../lib/firebase';
import { ref, set } from 'firebase/database';
import type { Expense, Income, Debt, UserProfile } from '../types';

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export function Sidebar({ isOpen = false, onClose }: SidebarProps) {
  const location = useLocation();
  const { currentUser, activeProfile, profiles, selectProfile } = useAuth();
  const [isPlanningOpen, setIsPlanningOpen] = useState(true);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [pinProfile, setPinProfile] = useState<UserProfile | null>(null);
  const [pinValue, setPinValue] = useState('');
  const [pinError, setPinError] = useState('');

  // States to calculate actual user totals for the "Resumo rápido" panel
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);

  useEffect(() => {
    if (!currentUser) return;
    const unsubExp = subscribeToList<Expense>(currentUser.uid, 'expenses', setExpenses);
    const unsubInc = subscribeToList<Income>(currentUser.uid, 'incomes', setIncomes);
    const unsubDebt = subscribeToList<Debt>(currentUser.uid, 'debts', setDebts);

    return () => {
      unsubExp();
      unsubInc();
      unsubDebt();
    };
  }, [currentUser]);

  // Aggregate values. The quick summary is monthly; the CSV/report uses
  // all-time totals so the labels match the exported data.
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const nextMonthStart = new Date(monthStart);
  nextMonthStart.setMonth(nextMonthStart.getMonth() + 1);
  const inCurrentMonth = (timestamp: number) =>
    timestamp >= monthStart.getTime() && timestamp < nextMonthStart.getTime();

  const monthlyIncome = incomes
    .filter(item => inCurrentMonth(item.timestamp) && !item.isTransfer && item.category !== 'Transferência')
    .reduce((sum, item) => sum + item.amount, 0);
  const monthlyExpense = expenses
    .filter(item => inCurrentMonth(item.timestamp) && !item.isTransfer && item.category !== 'Transferência')
    .reduce((sum, item) => sum + item.amount, 0);

  const calculatedIncome = incomes.reduce((sum, item) => sum + item.amount, 0);
  const calculatedExpense = expenses.reduce((sum, item) => sum + item.amount, 0);
  const calculatedDebt = debts.filter(d => !d.isCompleted).reduce((sum, d) => sum + (d.totalAmount - d.paidAmount), 0);

  const totalIncome = calculatedIncome;
  const totalExpense = calculatedExpense;
  const balance = totalIncome - totalExpense;
  const monthlyBalance = monthlyIncome - monthlyExpense;
  const totalDebt = calculatedDebt;

  const handleLogout = () => {
    localStorage.removeItem('activeProfileId');
    signOut(auth);
  };

  const handleWipeData = async () => {
    if (!currentUser) return;
    const confirmation = window.prompt(
      "ATENÇÃO: esta ação apaga TODOS os dados da conta (online e offline) de forma irreversível.\n\nPara confirmar, escreva APAGAR:"
    );
    if (confirmation !== "APAGAR") return;

    try {
        // Clear Firebase data
        const userRef = ref(db, `users/${currentUser.uid}`);
        await set(userRef, null);

        // Clear LocalStorage cache
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && key.startsWith(`financas_local_${currentUser.uid}`)) {
                keysToRemove.push(key);
            }
        }
        keysToRemove.forEach(key => localStorage.removeItem(key));
        localStorage.removeItem('activeProfileId');
        
        alert("Todos os dados foram apagados com sucesso.");
        window.location.reload();
    } catch(err) {
        alert("Erro ao apagar os dados.");
        console.error(err);
    }
  };

  // Helper to get initials
  const getInitials = (nameStr: string) => {
    if (!nameStr) return 'U';
    return nameStr.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
  };

  const nickname = activeProfile?.nickname || 'Utilizador';
  const fullName = activeProfile?.name || 'Conta';
  const displayEmail = currentUser?.email || 'Sessão local';

  const escapeCsv = (value: unknown) => {
    const raw = String(value ?? '');
    // Prevent CSV formula injection when the file is opened in Excel/LibreOffice.
    const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const handleDownloadReport = () => {
    const rows: (string | number)[][] = [
      ["Relatório Finanças MT"],
      ["Perfil", nickname, fullName],
      ["Gerado em", new Date().toLocaleString('pt-PT')],
      [],
      ["Resumo"],
      ["Ganhos totais (MT)", totalIncome.toFixed(2)],
      ["Gastos totais (MT)", totalExpense.toFixed(2)],
      ["Saldo líquido (MT)", balance.toFixed(2)],
      ["Dívida ativa (MT)", totalDebt.toFixed(2)],
      [],
      ["Despesas"],
      ["Data", "Descrição", "Categoria", "Valor (MT)"],
      ...expenses.map((item) => [
        new Date(item.timestamp).toLocaleDateString('pt-PT'),
        item.description,
        item.category,
        item.amount.toFixed(2),
      ]),
      [],
      ["Receitas"],
      ["Data", "Descrição", "Categoria", "Valor (MT)"],
      ...incomes.map((item) => [
        new Date(item.timestamp).toLocaleDateString('pt-PT'),
        item.description,
        item.category,
        item.amount.toFixed(2),
      ]),
      [],
      ["Dívidas"],
      ["Título", "Total (MT)", "Pago (MT)", "Em falta (MT)", "Vencimento", "Estado"],
      ...debts.map((item) => [
        item.title,
        item.totalAmount.toFixed(2),
        item.paidAmount.toFixed(2),
        Math.max(0, item.totalAmount - item.paidAmount).toFixed(2),
        new Date(item.dueDateMillis).toLocaleDateString('pt-PT'),
        item.isCompleted ? 'Paga' : 'Em aberto',
      ]),
    ];

    const csv = "\uFEFF" + rows.map((row) => row.map(escapeCsv).join(';')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `financas-mt-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setIsReportOpen(false);
  };

  return (
    <>
      {/* Mobile background overlay */}
      {isOpen && (
        <div 
          onClick={onClose}
          className="fixed inset-0 bg-[#000]/60 backdrop-blur-xs z-45 md:hidden pointer-events-auto transition-opacity duration-300"
        />
      )}

      <div className={`flex flex-col w-64 bg-[#090A1A] border-r border-[#1D203D] h-screen fixed md:sticky top-0 left-0 bottom-0 font-sans select-none z-50 md:z-30 transition-transform duration-300 ease-in-out md:translate-x-0 ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        {/* Sidebar Header Logo */}
        <div className="p-6 flex items-center justify-between border-b border-[#1D203D]/60">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-[#7E3FF2]/20 rounded-lg">
              <svg className="w-5 h-5 text-[#7E3FF2] drop-shadow-[0_0_8px_rgba(126,63,242,0.8)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <rect x="2" y="5" width="20" height="14" rx="2" ry="2" />
                <line x1="2" y1="10" x2="22" y2="10" />
              </svg>
            </div>
            <span className="font-display font-bold text-lg text-white tracking-wide">
              Finanças <span className="text-[#7E3FF2]">MT</span>
            </span>
          </div>
          {onClose && (
            <button 
              onClick={onClose}
              className="p-1.5 hover:bg-[#13152C] rounded-md text-[#94A3B8] transition-colors md:hidden"
            >
              <svg className="w-5 h-5 text-[#94A3B8] hover:text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>

        {/* Navigation List */}
        <nav className="flex-1 px-4 py-6 space-y-1.5 overflow-y-auto scrollbar-thin scrollbar-thumb-surface">
          {/* Início */}
          <Link
            to="/"
            onClick={() => onClose?.()}
            className={`group flex items-center justify-between px-3.5 py-3 rounded-lg transition-all duration-200 ${
              location.pathname === '/'
                ? 'bg-[#7E3FF2]/10 text-white font-medium border-l-3 border-[#7E3FF2]'
                : 'text-[#94A3B8] hover:text-white hover:bg-[#13152C]'
            }`}
          >
            <div className="flex items-center gap-3">
              <Home className={`w-5 h-5 ${location.pathname === '/' ? 'text-[#7E3FF2]' : 'text-[#94A3B8] group-hover:text-white'}`} />
              <span className="text-sm tracking-wide">Início</span>
            </div>
          </Link>

          {/* Giro de Caixa */}
          <Link
            to="/expenses"
            onClick={() => onClose?.()}
            className={`group flex items-center justify-between px-3.5 py-3 rounded-lg transition-all duration-200 ${
              location.pathname === '/expenses' || location.pathname === '/incomes'
                ? 'bg-[#7E3FF2]/10 text-white font-medium border-l-3 border-[#7E3FF2]'
                : 'text-[#94A3B8] hover:text-white hover:bg-[#13152C]'
            }`}
          >
            <div className="flex items-center gap-3">
              <RefreshCw className={`w-5 h-5 ${location.pathname === '/expenses' || location.pathname === '/incomes' ? 'text-[#7E3FF2]' : 'text-[#94A3B8] group-hover:text-white'}`} />
              <span className="text-sm tracking-wide">Giro de Caixa</span>
            </div>
          </Link>

        {/* Planeamento (Dropdown Section) */}
        <div>
          <button
            onClick={() => setIsPlanningOpen(!isPlanningOpen)}
            className="w-full flex items-center justify-between px-3.5 py-3 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#13152C] transition-colors"
          >
            <div className="flex items-center gap-3">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
              <span className="text-sm tracking-wide">Planeamento</span>
            </div>
            {isPlanningOpen ? <ChevronDown className="w-4 h-4 text-[#94A3B8]" /> : <ChevronUp className="w-4 h-4 text-[#94A3B8]" />}
          </button>

          {isPlanningOpen && (
            <div className="pl-8 pr-2 mt-1 space-y-1 transition-all">
              {/* Recorrentes */}
              <Link
                to="/recurrents"
                onClick={() => onClose?.()}
                className={`group flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm transition-colors ${
                  location.pathname === '/recurrents'
                    ? 'bg-[#7E3FF2]/10 text-white font-medium'
                    : 'text-[#94A3B8] hover:text-white hover:bg-[#13152C]'
                }`}
              >
                <Receipt className={`w-4 h-4 ${location.pathname === '/recurrents' ? 'text-[#7E3FF2]' : 'text-[#94A3B8] group-hover:text-white'}`} />
                <span>Recorrentes</span>
              </Link>

              {/* Orçamentos */}
              <Link
                to="/budgets"
                onClick={() => onClose?.()}
                className={`group flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm transition-colors ${
                  location.pathname === '/budgets'
                    ? 'bg-[#7E3FF2]/10 text-white font-medium'
                    : 'text-[#94A3B8] hover:text-white hover:bg-[#13152C]'
                }`}
              >
                <PieChart className={`w-4 h-4 ${location.pathname === '/budgets' ? 'text-[#7E3FF2]' : 'text-[#94A3B8] group-hover:text-white'}`} />
                <span>Orçamentos</span>
              </Link>
            </div>
          )}
        </div>

        {/* Dívidas */}
        <Link
          to="/debts"
          onClick={() => onClose?.()}
          className={`group flex items-center gap-3 px-3.5 py-3 rounded-lg transition-colors ${
            location.pathname === '/debts'
              ? 'bg-[#7E3FF2]/10 text-white font-medium border-l-3 border-[#7E3FF2]'
              : 'text-[#94A3B8] hover:text-white hover:bg-[#13152C]'
          }`}
        >
          <CreditCard className={`w-5 h-5 ${location.pathname === '/debts' ? 'text-[#7E3FF2]' : 'text-[#94A3B8] group-hover:text-white'}`} />
          <span className="text-sm tracking-wide">Dívidas</span>
        </Link>

        {/* Objetivos */}
        <Link
          to="/goals"
          onClick={() => onClose?.()}
          className={`group flex items-center gap-3 px-3.5 py-3 rounded-lg transition-colors ${
            location.pathname === '/goals'
              ? 'bg-[#7E3FF2]/10 text-white font-medium border-l-3 border-[#7E3FF2]'
              : 'text-[#94A3B8] hover:text-white hover:bg-[#13152C]'
          }`}
        >
          <Target className={`w-5 h-5 ${location.pathname === '/goals' ? 'text-[#7E3FF2]' : 'text-[#94A3B8] group-hover:text-white'}`} />
          <span className="text-sm tracking-wide">Objetivos</span>
        </Link>

        {/* Relatórios */}
        <button
          onClick={() => setIsReportOpen(true)}
          className="group w-full flex items-center gap-3 px-3.5 py-3 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#13152C] transition-colors"
        >
          <FileText className="w-5 h-5 text-[#94A3B8] group-hover:text-white" />
          <span className="text-sm tracking-wide">Relatórios</span>
        </button>
      </nav>

      {/* Quick Summary Box: Resumo rápido (exactly matches the image) */}
      <div className="mx-4 my-2 p-4 bg-[#13152C] border border-[#1D203D] rounded-xl space-y-3.5">
        <h3 className="text-xs font-semibold text-[#94A3B8] uppercase tracking-wider">
          Resumo rápido
        </h3>
        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#94A3B8]">Ganhos (mês)</span>
            <span className="font-semibold text-[#00D28A] font-mono">
              MT {monthlyIncome.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#94A3B8]">Gastos (mês)</span>
            <span className="font-semibold text-[#FF2E93] font-mono">
              MT {monthlyExpense.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#94A3B8]">Saldo líquido</span>
            <span className="font-semibold text-[#00C4FF] font-mono">
              MT {monthlyBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#94A3B8]">Dívida ativa</span>
            <span className="font-semibold text-[#FFB300] font-mono">
              MT {totalDebt.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}
            </span>
          </div>
        </div>
      </div>

      {/* Profile Footer Selector */}
      <div className="p-4 border-t border-[#1D203D] mt-auto relative bg-[#090A1A]">
        <div 
          onClick={() => setShowProfileMenu(!showProfileMenu)}
          className="flex items-center justify-between hover:bg-[#13152C]/60 p-2 rounded-xl cursor-pointer transition-all duration-200"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[#7E3FF2] text-white flex items-center justify-center font-bold font-display shadow-[0_0_10px_rgba(126,63,242,0.4)] text-sm">
              {getInitials(fullName)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-white truncate font-display">
                {fullName}
              </p>
              <p className="text-xs text-[#94A3B8] truncate">
                {displayEmail}
              </p>
            </div>
          </div>
          <MoreVertical className="w-4 h-4 text-[#94A3B8] shrink-0" />
        </div>

        {/* Floating Switcher Popover */}
        {showProfileMenu && (
          <div className="absolute bottom-16 left-4 right-4 bg-[#13152C] border border-[#1D203D] rounded-xl py-2 shadow-2xl z-40 animate-in fade-in slide-in-from-bottom-2 duration-150">
            <p className="px-3.5 py-1 text-[10px] font-bold text-[#94A3B8] uppercase tracking-wider">
              Alternar Perfil
            </p>
            <div className="max-h-36 overflow-y-auto mt-1 space-y-0.5">
              {profiles.map(p => (
                <button
                  key={p.id}
                  onClick={() => {
                    if (p.requirePin && p.pin) {
                      setPinProfile(p);
                      setPinValue('');
                      setPinError('');
                    } else {
                      selectProfile(p);
                    }
                    setShowProfileMenu(false);
                  }}
                  className={`w-full text-left px-3.5 py-2 text-xs flex items-center justify-between transition-colors ${
                    activeProfile?.id === p.id 
                      ? 'bg-[#7E3FF2]/10 text-white font-medium' 
                      : 'text-[#94A3B8] hover:text-white hover:bg-[#1B1D39]'
                  }`}
                >
                  <span className="truncate">{p.nickname} ({p.name})</span>
                  {activeProfile?.id === p.id && <span className="w-1.5 h-1.5 rounded-full bg-[#7E3FF2]" />}
                </button>
              ))}
            </div>
            <div className="border-t border-[#1D203D] mt-2 pt-1.5 px-1">
              <Link 
                to="/profiles" 
                onClick={() => {
                  setShowProfileMenu(false);
                  onClose?.();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs text-[#94A3B8] hover:text-white hover:bg-[#1B1D39] transition-colors"
              >
                <UserCircle className="w-4 h-4 text-[#7E3FF2]" />
                <span>Gerir Perfis</span>
              </Link>
              <button
                onClick={() => {
                  handleLogout();
                  onClose?.();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs text-[#94A3B8] hover:text-white hover:bg-[#1B1D39] transition-colors text-left"
              >
                <LogOut className="w-4 h-4 text-[#94A3B8]" />
                <span>Sair da Conta</span>
              </button>
              <button
                onClick={() => {
                  handleWipeData();
                  setShowProfileMenu(false);
                  onClose?.();
                }}
                className="w-full flex items-center gap-2.5 mt-2 px-3 py-1.5 rounded-lg text-xs text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-colors text-left"
              >
                <AlertOctagon className="w-4 h-4" />
                <span>Apagar Todos os Dados</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>

      {isReportOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#090A1A]/90 backdrop-blur-sm">
          <div className="w-full max-w-md p-8 rounded-xl border-2 border-[#1D203D] bg-[#13152C] shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display font-semibold text-xl text-white">Relatório de Visão Geral</h3>
                <p className="text-xs text-[#94A3B8] mt-1">Resumo do perfil {nickname} e exportação em CSV.</p>
              </div>
              <button
                type="button"
                onClick={() => setIsReportOpen(false)}
                className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1B1D39] transition-colors"
                aria-label="Fechar relatório"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="border-t border-[#1D203D] mt-5 pt-4 space-y-2 text-sm text-[#F1F5F9]/90 font-mono">
              <div className="flex justify-between"><span>Ganhos totais:</span><span className="text-[#00D28A]">MT {totalIncome.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}</span></div>
              <div className="flex justify-between"><span>Gastos totais:</span><span className="text-[#FF2E93]">MT {totalExpense.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}</span></div>
              <div className="flex justify-between"><span>Dívida ativa:</span><span className="text-[#FFB300]">MT {totalDebt.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}</span></div>
              <div className="flex justify-between border-t border-[#1D203D]/60 pt-2 font-bold"><span>Saldo líquido:</span><span className="text-[#00C4FF]">MT {balance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}</span></div>
            </div>

            <div className="flex gap-3 justify-end mt-6">
              <button
                type="button"
                onClick={() => setIsReportOpen(false)}
                className="px-5 py-2.5 rounded-lg bg-[#1B1D39] text-white hover:bg-[#1B1D39]/80 text-sm font-medium"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={handleDownloadReport}
                className="px-5 py-2.5 rounded-lg bg-[#7E3FF2] text-white hover:bg-[#7E3FF2]/90 text-sm font-medium"
              >
                Descarregar CSV
              </button>
            </div>
          </div>
        </div>
      )}

      {pinProfile && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#090A1A]/90 backdrop-blur-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (selectProfile(pinProfile, pinValue)) {
                setPinProfile(null);
                setPinValue('');
                setPinError('');
              } else {
                setPinError('PIN incorreto. Tente novamente.');
              }
            }}
            className="w-full max-w-sm p-6 rounded-xl border-2 border-[#1D203D] bg-[#13152C] shadow-2xl"
          >
            <div className="flex items-center gap-3 text-white mb-3">
              <Lock className="w-6 h-6 text-[#7E3FF2]" />
              <h3 className="text-xl font-display font-bold">Perfil protegido</h3>
            </div>
            <p className="text-sm text-[#94A3B8] mb-5">
              Introduza o PIN de <strong className="text-white">{pinProfile.nickname}</strong>.
            </p>
            {pinError && (
              <div className="mb-4 p-3 rounded-lg bg-[#FF2E93]/10 border border-[#FF2E93]/30 text-sm text-[#FF2E93]">
                {pinError}
              </div>
            )}
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]{4}"
              maxLength={4}
              autoFocus
              value={pinValue}
              onChange={(e) => setPinValue(e.target.value.replace(/\D/g, ''))}
              className="w-full bg-[#1B1D39] border border-[#1D203D] rounded-lg px-4 py-2.5 text-white placeholder-[#94A3B8]/60 focus:outline-none focus:border-[#7E3FF2] transition-colors tracking-widest text-center text-xl font-mono"
              placeholder="••••"
              required
            />
            <div className="flex justify-end gap-3 pt-5">
              <button
                type="button"
                onClick={() => setPinProfile(null)}
                className="px-4 py-2 rounded-lg bg-[#1B1D39] text-white hover:bg-[#1B1D39]/80 text-sm font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#7E3FF2] text-white hover:bg-[#7E3FF2]/90 text-sm font-medium"
              >
                Acessar perfil
              </button>
            </div>
          </form>
        </div>
      )}
  </>
);
}
