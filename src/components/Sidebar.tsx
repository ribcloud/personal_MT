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
  MoreVertical,
  LogOut,
  UserCircle,
  X
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { subscribeToList } from '../lib/api';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';
import type { Expense, Income, Debt } from '../types';

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export function Sidebar({ isOpen = false, onClose }: SidebarProps) {
  const location = useLocation();
  const { currentUser, activeProfile, profile, familyName } = useAuth();
  const [isPlanningOpen, setIsPlanningOpen] = useState(true);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);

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
    signOut(auth);
  };

  // Helper to get initials
  const getInitials = (nameStr: string) => {
    if (!nameStr) return 'U';
    return nameStr.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
  };

  const nickname = profile?.name?.split(/\s+/)[0] || activeProfile?.nickname || 'Utilizador';
  const fullName = profile?.name || activeProfile?.name || 'Conta';
  const displayHandle = profile ? `@${profile.username}` : 'Sessão local';

  const escapeCsv = (value: unknown) => {
    const raw = String(value ?? '');
    // Prevent CSV formula injection when the file is opened in Excel/LibreOffice.
    const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const handleDownloadReport = () => {
    const rows: (string | number)[][] = [
      ["Relatório Finanças MT"],
      ["Conta", fullName, displayHandle, familyName],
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

      <div className={`flex flex-col w-64 bg-[#1B110E] border-r border-[#3B2721] h-screen fixed md:sticky top-0 left-0 bottom-0 font-sans select-none z-50 md:z-30 transition-transform duration-300 ease-in-out md:translate-x-0 ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        {/* Sidebar Header Logo */}
        <div className="p-6 flex items-center justify-between border-b border-[#3B2721]/60">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-[#932C17]/35 rounded-lg">
              <svg className="w-5 h-5 text-[#E8927A] drop-shadow-[0_0_8px_rgba(232,146,122,0.8)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <rect x="2" y="5" width="20" height="14" rx="2" ry="2" />
                <line x1="2" y1="10" x2="22" y2="10" />
              </svg>
            </div>
            <span className="font-display font-bold text-lg text-[#FFF8F6] tracking-wide">
              Finanças <span className="text-[#E8927A]">MT</span>
            </span>
          </div>
          {onClose && (
            <button 
              onClick={onClose}
              className="p-1.5 hover:bg-[#2A1B16] rounded-md text-[#D8C8C1] transition-colors md:hidden"
            >
              <svg className="w-5 h-5 text-[#D8C8C1] hover:text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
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
                ? 'bg-[#932C17]/30 text-[#FFF8F6] font-medium border-l-3 border-[#E8927A]'
                : 'text-[#D8C8C1] hover:text-white hover:bg-[#2A1B16]'
            }`}
          >
            <div className="flex items-center gap-3">
              <Home className={`w-5 h-5 ${location.pathname === '/' ? 'text-[#E8927A]' : 'text-[#D8C8C1] group-hover:text-[#FFF8F6]'}`} />
              <span className="text-sm tracking-wide">Início</span>
            </div>
          </Link>

          {/* Giro de Caixa */}
          <Link
            to="/expenses"
            onClick={() => onClose?.()}
            className={`group flex items-center justify-between px-3.5 py-3 rounded-lg transition-all duration-200 ${
              location.pathname === '/expenses' || location.pathname === '/incomes'
                ? 'bg-[#932C17]/30 text-[#FFF8F6] font-medium border-l-3 border-[#E8927A]'
                : 'text-[#D8C8C1] hover:text-white hover:bg-[#2A1B16]'
            }`}
          >
            <div className="flex items-center gap-3">
              <RefreshCw className={`w-5 h-5 ${location.pathname === '/expenses' || location.pathname === '/incomes' ? 'text-[#E8927A]' : 'text-[#D8C8C1] group-hover:text-[#FFF8F6]'}`} />
              <span className="text-sm tracking-wide">Giro de Caixa</span>
            </div>
          </Link>

        {/* Planeamento (Dropdown Section) */}
        <div>
          <button
            onClick={() => setIsPlanningOpen(!isPlanningOpen)}
            className="w-full flex items-center justify-between px-3.5 py-3 rounded-lg text-[#D8C8C1] hover:text-white hover:bg-[#2A1B16] transition-colors"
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
            {isPlanningOpen ? <ChevronDown className="w-4 h-4 text-[#D8C8C1]" /> : <ChevronUp className="w-4 h-4 text-[#D8C8C1]" />}
          </button>

          {isPlanningOpen && (
            <div className="pl-8 pr-2 mt-1 space-y-1 transition-all">
              {/* Recorrentes */}
              <Link
                to="/recurrents"
                onClick={() => onClose?.()}
                className={`group flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm transition-colors ${
                  location.pathname === '/recurrents'
                    ? 'bg-[#932C17]/30 text-[#FFF8F6] font-medium'
                    : 'text-[#D8C8C1] hover:text-white hover:bg-[#2A1B16]'
                }`}
              >
                <Receipt className={`w-4 h-4 ${location.pathname === '/recurrents' ? 'text-[#E8927A]' : 'text-[#D8C8C1] group-hover:text-[#FFF8F6]'}`} />
                <span>Recorrentes</span>
              </Link>

              {/* Orçamentos */}
              <Link
                to="/budgets"
                onClick={() => onClose?.()}
                className={`group flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm transition-colors ${
                  location.pathname === '/budgets'
                    ? 'bg-[#932C17]/30 text-[#FFF8F6] font-medium'
                    : 'text-[#D8C8C1] hover:text-white hover:bg-[#2A1B16]'
                }`}
              >
                <PieChart className={`w-4 h-4 ${location.pathname === '/budgets' ? 'text-[#E8927A]' : 'text-[#D8C8C1] group-hover:text-[#FFF8F6]'}`} />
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
              ? 'bg-[#932C17]/30 text-[#FFF8F6] font-medium border-l-3 border-[#E8927A]'
              : 'text-[#D8C8C1] hover:text-white hover:bg-[#2A1B16]'
          }`}
        >
          <CreditCard className={`w-5 h-5 ${location.pathname === '/debts' ? 'text-[#E8927A]' : 'text-[#D8C8C1] group-hover:text-[#FFF8F6]'}`} />
          <span className="text-sm tracking-wide">Dívidas</span>
        </Link>

        {/* Objetivos */}
        <Link
          to="/goals"
          onClick={() => onClose?.()}
          className={`group flex items-center gap-3 px-3.5 py-3 rounded-lg transition-colors ${
            location.pathname === '/goals'
              ? 'bg-[#932C17]/30 text-[#FFF8F6] font-medium border-l-3 border-[#E8927A]'
              : 'text-[#D8C8C1] hover:text-white hover:bg-[#2A1B16]'
          }`}
        >
          <Target className={`w-5 h-5 ${location.pathname === '/goals' ? 'text-[#E8927A]' : 'text-[#D8C8C1] group-hover:text-[#FFF8F6]'}`} />
          <span className="text-sm tracking-wide">Objetivos</span>
        </Link>

        {/* Relatórios */}
        <button
          onClick={() => setIsReportOpen(true)}
          className="group w-full flex items-center gap-3 px-3.5 py-3 rounded-lg text-[#D8C8C1] hover:text-white hover:bg-[#2A1B16] transition-colors"
        >
          <FileText className="w-5 h-5 text-[#D8C8C1] group-hover:text-[#FFF8F6]" />
          <span className="text-sm tracking-wide">Relatórios</span>
        </button>
      </nav>

      {/* Quick Summary Box: Resumo rápido (exactly matches the image) */}
      <div className="mx-4 my-2 p-4 bg-[#2A1B16] border border-[#3B2721] rounded-xl space-y-3.5">
        <h3 className="text-xs font-semibold text-[#D8C8C1] uppercase tracking-wider">
          Resumo rápido
        </h3>
        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#D8C8C1]">Ganhos (mês)</span>
            <span className="font-semibold text-[#7CC7A8] font-mono">
              MT {monthlyIncome.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#D8C8C1]">Gastos (mês)</span>
            <span className="font-semibold text-[#E8927A] font-mono">
              MT {monthlyExpense.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#D8C8C1]">Saldo líquido</span>
            <span className="font-semibold text-[#7FC7D1] font-mono">
              MT {monthlyBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#D8C8C1]">Dívida ativa</span>
            <span className="font-semibold text-[#F0B35A] font-mono">
              MT {totalDebt.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}
            </span>
          </div>
        </div>
      </div>

      {/* Account Footer */}
      <div className="p-4 border-t border-[#3B2721] mt-auto relative bg-[#1B110E]">
        <div 
          onClick={() => setShowProfileMenu(!showProfileMenu)}
          className="flex items-center justify-between hover:bg-[#2A1B16]/80 p-2 rounded-xl cursor-pointer transition-all duration-200"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[#932C17] text-[#FFF8F6] flex items-center justify-center font-bold font-display shadow-[0_0_10px_rgba(232,146,122,0.4)] text-sm">
              {getInitials(fullName)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-[#FFF8F6] truncate font-display">
                {fullName}
              </p>
              <p className="text-xs text-[#D8C8C1] truncate">
                {displayHandle}
              </p>
            </div>
          </div>
          <MoreVertical className="w-4 h-4 text-[#D8C8C1] shrink-0" />
        </div>

        {/* Account Menu Popover */}
        {showProfileMenu && (
          <div className="absolute bottom-16 left-4 right-4 bg-[#2A1B16] border border-[#3B2721] rounded-xl py-2 shadow-2xl z-40 animate-in fade-in slide-in-from-bottom-2 duration-150">
            <p className="px-3.5 py-1 text-[10px] font-bold text-[#D8C8C1] uppercase tracking-wider">
              Conta
            </p>
            <div className="px-3.5 py-2">
              <p className="text-xs font-semibold text-[#FFF8F6] truncate">{fullName}</p>
              <p className="text-[11px] text-[#D8C8C1] truncate mt-0.5">{displayHandle} · {familyName}</p>
            </div>
            <div className="border-t border-[#3B2721] mt-2 pt-1.5 px-1">
              <Link 
                to="/account"
                onClick={() => {
                  setShowProfileMenu(false);
                  onClose?.();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs text-[#D8C8C1] hover:text-white hover:bg-[#32201A] transition-colors"
              >
                <UserCircle className="w-4 h-4 text-[#E8927A]" />
                <span>Minha Conta</span>
              </Link>
              <button
                onClick={() => {
                  handleLogout();
                  onClose?.();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs text-[#D8C8C1] hover:text-white hover:bg-[#32201A] transition-colors text-left"
              >
                <LogOut className="w-4 h-4 text-[#D8C8C1]" />
                <span>Sair da Conta</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>

      {isReportOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#1B110E]/90 backdrop-blur-sm">
          <div className="w-full max-w-md p-8 rounded-xl border-2 border-[#3B2721] bg-[#2A1B16] shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display font-semibold text-xl text-[#FFF8F6]">Relatório de Visão Geral</h3>
                <p className="text-xs text-[#D8C8C1] mt-1">Resumo de {familyName} ({nickname}) e exportação em CSV.</p>
              </div>
              <button
                type="button"
                onClick={() => setIsReportOpen(false)}
                className="p-1.5 rounded-lg text-[#D8C8C1] hover:text-white hover:bg-[#32201A] transition-colors"
                aria-label="Fechar relatório"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="border-t border-[#3B2721] mt-5 pt-4 space-y-2 text-sm text-[#FFF0EE]/90 font-mono">
              <div className="flex justify-between"><span>Ganhos totais:</span><span className="text-[#7CC7A8]">MT {totalIncome.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}</span></div>
              <div className="flex justify-between"><span>Gastos totais:</span><span className="text-[#E8927A]">MT {totalExpense.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}</span></div>
              <div className="flex justify-between"><span>Dívida ativa:</span><span className="text-[#F0B35A]">MT {totalDebt.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}</span></div>
              <div className="flex justify-between border-t border-[#3B2721]/60 pt-2 font-bold"><span>Saldo líquido:</span><span className="text-[#7FC7D1]">MT {balance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}</span></div>
            </div>

            <div className="flex gap-3 justify-end mt-6">
              <button
                type="button"
                onClick={() => setIsReportOpen(false)}
                className="px-5 py-2.5 rounded-lg bg-[#32201A] text-[#FFF8F6] hover:bg-[#32201A]/80 text-sm font-medium"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={handleDownloadReport}
                className="px-5 py-2.5 rounded-lg bg-[#932C17] text-[#FFF8F6] hover:bg-[#932C17]/90 text-sm font-medium"
              >
                Descarregar CSV
              </button>
            </div>
          </div>
        </div>
      )}

  </>
);
}
