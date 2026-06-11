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
  AlertOctagon
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { subscribeToList } from '../lib/api';
import { signOut } from 'firebase/auth';
import { auth, db } from '../lib/firebase';
import { ref, set } from 'firebase/database';
import type { Expense, Income, Debt } from '../types';

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export function Sidebar({ isOpen = false, onClose }: SidebarProps) {
  const location = useLocation();
  const { currentUser, activeProfile, profiles, selectProfile } = useAuth();
  const [isPlanningOpen, setIsPlanningOpen] = useState(true);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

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

  // Aggregate values - default to exactly the mockup screenshot values when there's no data
  const calculatedIncome = incomes.reduce((sum, item) => sum + item.amount, 0);
  const calculatedExpense = expenses.reduce((sum, item) => sum + item.amount, 0);
  const calculatedDebt = debts.filter(d => !d.isCompleted).reduce((sum, d) => sum + (d.totalAmount - d.paidAmount), 0);

  const totalIncome = calculatedIncome;
  const totalExpense = calculatedExpense;
  const balance = totalIncome - totalExpense;
  const totalDebt = calculatedDebt;

  const handleLogout = () => {
    signOut(auth);
  };

  const handleWipeData = async () => {
    if (!currentUser) return;
    const confirmDelete = window.confirm("ATENÇÃO: Você está prestes a apagar TODOS os seus dados da aplicação permanentemente (online e offline). Esta ação é irreversível. Deseja continuar?");
    if (!confirmDelete) return;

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
    if (!nameStr) return 'JM';
    return nameStr.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
  };

  const nickname = activeProfile?.nickname || 'João';
  const fullName = activeProfile?.name || 'João Manuel';
  const displayEmail = currentUser?.email || 'joao@email.com';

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
          onClick={() => {
            // Smoothly alert report is generated, download simulated
            const container = document.createElement('div');
            container.className = "fixed inset-0 bg-background/80 backdrop-blur-md z-50 flex items-center justify-center p-4";
            container.innerHTML = `
              <div class="bg-[#13152C] border-2 border-[#1D203D] p-8 rounded-xl max-w-md w-full text-center space-y-6">
                <div class="w-16 h-16 bg-[#7E3FF2]/20 text-[#7E3FF2] flex items-center justify-center rounded-full mx-auto">
                  <svg class="w-8 h-8" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                </div>
                <div>
                  <h3 class="font-display font-semibold text-xl text-white">Relatório de Visão Geral</h3>
                  <p class="text-xs text-[#94A3B8] mt-2">Exportação do perfil de ${nickname} gerada com sucesso.</p>
                </div>
                <div class="border-t border-[#1D203D] pt-4 text-left space-y-2 text-sm text-[#F1F5F9]/90 font-mono">
                  <div class="flex justify-between"><span>Ganhos Totais:</span><span class="text-[#00D28A]">MT ${totalIncome.toLocaleString()}</span></div>
                  <div class="flex justify-between"><span>Gastos Totais:</span><span class="text-[#FF2E93]">MT ${totalExpense.toLocaleString()}</span></div>
                  <div class="flex justify-between border-t border-[#1D203D]/60 pt-2 font-bold"><span>Saldo Líquido:</span><span class="text-[#00C4FF]">MT ${balance.toLocaleString()}</span></div>
                </div>
                <div class="flex gap-3 justify-center">
                  <button id="close-modal-btn" class="px-5 py-2.5 rounded-lg bg-[#1B1D39] text-white hover:bg-[#1B1D39]/80 text-sm font-medium">Fechar</button>
                  <button id="download-modal-btn" class="px-5 py-2.5 rounded-lg bg-[#7E3FF2] text-white hover:bg-[#7E3FF2]/90 text-sm font-medium flex items-center gap-1.5">
                    Descargar XLS
                  </button>
                </div>
              </div>
            `;
            document.body.appendChild(container);
            container.querySelector('#close-modal-btn')?.addEventListener('click', () => {
              container.remove();
            });
            container.querySelector('#download-modal-btn')?.addEventListener('click', () => {
              alert('O download das finanças do período foi iniciado!');
              container.remove();
            });
          }}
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
              MT {totalIncome.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#94A3B8]">Gastos (mês)</span>
            <span className="font-semibold text-[#FF2E93] font-mono">
              MT {totalExpense.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#94A3B8]">Saldo líquido</span>
            <span className="font-semibold text-[#00C4FF] font-mono">
              MT {balance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })}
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
                    selectProfile(p);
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
  </>
);
}
