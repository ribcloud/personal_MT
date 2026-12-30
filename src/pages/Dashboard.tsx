import React, { useEffect, useState, useRef } from 'react';
import { format } from 'date-fns';
import { 
  Plus, 
  ArrowUpRight, 
  ArrowDownRight, 
  Briefcase, 
  Calendar, 
  ChevronDown, 
  ChevronLeft,
  ChevronRight,
  Bell, 
  Percent, 
  Target, 
  CreditCard, 
  AlertCircle, 
  CheckCircle, 
  TrendingUp, 
  TrendingDown, 
  PieChart, 
  Receipt,
  UtensilsCrossed,
  Bus,
  PartyPopper,
  Stethoscope,
  GraduationCap
} from 'lucide-react';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  Cell,
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip,
  AreaChart,
  Area,
  Legend
} from 'recharts';

import { useSaveFeedback } from '../components/SaveFeedback';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import {
  subscribeToList,
  recordExpense,
  recordIncome,
  createRecurring,
  createBudget,
  createDebt,
  createGoal,
} from '../lib/api';
import { Card, Button } from '../components/ui';
import { CategorySelect } from '../components/CategorySelect';
import type { Expense, Income, Goal, Debt, RecurringTransaction, CategoryBudget, Wallet } from '../types';
import { currentMonthBudgetSpent } from '../lib/budget-utils';
import { parseDateOnly } from '../lib/recurring-schedule';

export default function Dashboard() {
  const { currentUser, activeProfile, profile, profiles, allowedActorProfileIds } = useAuth();
  const saved = useSaveFeedback();
  const navigate = useNavigate();
  
  // Real database states
  const [allExpenses, setExpenses] = useState<Expense[]>([]);
  const [allIncomes, setIncomes] = useState<Income[]>([]);
  const [allGoals, setGoals] = useState<Goal[]>([]);
  const [allDebts, setDebts] = useState<Debt[]>([]);
  const [allRecurrents, setRecurrents] = useState<RecurringTransaction[]>([]);
  const [allBudgets, setBudgets] = useState<CategoryBudget[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [profileFilter, setProfileFilter] = useState('all');

  // Controls UI overlays
  const [selectedPeriod, setSelectedPeriod] = useState('Este Mês');
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isAiInsightsOpen, setIsAiInsightsOpen] = useState(false);

  // Quick Action Modal states
  const [activeModal, setActiveModal] = useState<
    'expense' | 'income' | 'recurrent' | 'budget' | 'debt' | 'goal' | null
  >(null);

  // Generic Form states
  const [formDesc, setFormDesc] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formCategory, setFormCategory] = useState('Alimentação');
  const [formWalletId, setFormWalletId] = useState('');
  const [formIsExpense, setFormIsExpense] = useState(true);
  const [formRecurrenceType, setFormRecurrenceType] = useState('Mensal');
  const [formTotalAmt, setFormTotalAmt] = useState('');
  const [formPaidAmt, setFormPaidAmt] = useState('');
  const [formDueDate, setFormDueDate] = useState('');
  const [formTargetAmt, setFormTargetAmt] = useState('');
  const [formCurrentAmt, setFormCurrentAmt] = useState('');
  const [formDeadline, setFormDeadline] = useState('');

  // Feed actual realtime data
  useEffect(() => {
    if (!currentUser) return;
    const uid = currentUser.uid;

    const unsubExp = subscribeToList<Expense>(uid, 'expenses', setExpenses);
    const unsubInc = subscribeToList<Income>(uid, 'incomes', setIncomes);
    const unsubGoal = subscribeToList<Goal>(uid, 'goals', setGoals);
    const unsubDebt = subscribeToList<Debt>(uid, 'debts', setDebts);
    const unsubRecur = subscribeToList<RecurringTransaction>(uid, 'recurrents', setRecurrents);
    const unsubBud = subscribeToList<CategoryBudget>(uid, 'budgets', setBudgets);
    const unsubWal = subscribeToList<Wallet>(uid, 'wallets', setWallets);

    return () => {
      unsubExp();
      unsubInc();
      unsubGoal();
      unsubDebt();
      unsubRecur();
      unsubBud();
      unsubWal();
    };
  }, [currentUser]);

  const matchesProfile = (item: { profileId: string | null }) =>
    profileFilter === 'all' || item.profileId === profileFilter;
  const expenses = React.useMemo(
    () => allExpenses.filter(matchesProfile),
    [allExpenses, profileFilter]
  );
  const incomes = React.useMemo(
    () => allIncomes.filter(matchesProfile),
    [allIncomes, profileFilter]
  );
  const goals = React.useMemo(() => allGoals.filter(matchesProfile), [allGoals, profileFilter]);
  const debts = React.useMemo(() => allDebts.filter(matchesProfile), [allDebts, profileFilter]);
  const recurrents = React.useMemo(
    () => allRecurrents.filter(matchesProfile),
    [allRecurrents, profileFilter]
  );
  const budgets = React.useMemo(
    () => allBudgets.filter(matchesProfile),
    [allBudgets, profileFilter]
  );
  const filterProfileOptions = profiles.filter((item) =>
    allowedActorProfileIds.includes(item.id)
  );

  // Carousel state
  const [chartSlideIndex, setChartSlideIndex] = useState(0);
  const [lineChartPeriod, setLineChartPeriod] = useState('Mensal');

  // Drag to scroll logic for chart
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [isDraggingChart, setIsDraggingChart] = useState(false);
  const [chartStartX, setChartStartX] = useState(0);
  const [chartScrollLeft, setChartScrollLeft] = useState(0);
  const [visibleStartIndex, setVisibleStartIndex] = useState(0);
  const [visibleEndIndex, setVisibleEndIndex] = useState(0);

  const handleChartMouseDown = (e: React.MouseEvent) => {
    if (!scrollContainerRef.current) return;
    setIsDraggingChart(true);
    setChartStartX(e.pageX - scrollContainerRef.current.offsetLeft);
    setChartScrollLeft(scrollContainerRef.current.scrollLeft);
  };

  const handleChartMouseLeave = () => {
    setIsDraggingChart(false);
  };

  const handleChartMouseUp = () => {
    setIsDraggingChart(false);
  };

  const handleChartMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingChart || !scrollContainerRef.current) return;
    e.preventDefault();
    const x = e.pageX - scrollContainerRef.current.offsetLeft;
    const walk = (x - chartStartX) * 1.5; // Drag speed
    scrollContainerRef.current.scrollLeft = chartScrollLeft - walk;
  };

  // Scroll to the end by default when dataset changes
  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollLeft = scrollContainerRef.current.scrollWidth;
    }
  }, [lineChartPeriod]);

  // Calculations & Fallbacks based on active mode
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const previousMonthStart = new Date(monthStart);
  previousMonthStart.setMonth(previousMonthStart.getMonth() - 1);

  const isInMonth = (timestamp: number, start: Date) => {
    const next = new Date(start);
    next.setMonth(next.getMonth() + 1);
    return timestamp >= start.getTime() && timestamp < next.getTime();
  };

  const monthIncomes = incomes.filter(
    (item) => isInMonth(item.timestamp, monthStart) && !item.isTransfer && item.category !== 'Transferência'
  );
  const monthExpenses = expenses.filter(
    (item) => isInMonth(item.timestamp, monthStart) && !item.isTransfer && item.category !== 'Transferência'
  );
  const previousMonthIncomes = incomes.filter(
    (item) => isInMonth(item.timestamp, previousMonthStart) && !item.isTransfer && item.category !== 'Transferência'
  );
  const previousMonthExpenses = expenses.filter(
    (item) => isInMonth(item.timestamp, previousMonthStart) && !item.isTransfer && item.category !== 'Transferência'
  );

  const calculatedIncome = monthIncomes.reduce((sum, item) => sum + item.amount, 0);
  const calculatedExpense = monthExpenses.reduce((sum, item) => sum + item.amount, 0);
  const previousIncome = previousMonthIncomes.reduce((sum, item) => sum + item.amount, 0);
  const previousExpense = previousMonthExpenses.reduce((sum, item) => sum + item.amount, 0);
  const calculatedDebt = debts.filter(d => !d.isCompleted && d.direction !== 'owed').reduce((sum, d) => sum + (d.totalAmount - d.paidAmount), 0);

  const totalIncome = calculatedIncome;
  const totalExpense = calculatedExpense;
  const balance = totalIncome - totalExpense;
  const previousBalance = previousIncome - previousExpense;
  const totalDebt = calculatedDebt;

  const percentChange = (current: number, previous: number): number | null => {
    if (previous === 0) return null;
    return ((current - previous) / Math.abs(previous)) * 100;
  };

  const incomeChange = percentChange(totalIncome, previousIncome);
  const expenseChange = percentChange(totalExpense, previousExpense);
  const balanceChange = percentChange(balance, previousBalance);
  const activeDebtCount = debts.filter(d => !d.isCompleted && d.direction !== 'owed').length;

  // Percentage positive status
  const relativeGainsPercentage = totalIncome > 0 ? ((balance / totalIncome) * 100).toFixed(1) : '0.0';

  // Notifications dropdown messages
  const notificationAlerts = React.useMemo(() => {
    const alerts = [];
    const savingsRate = totalIncome > 0 ? (balance / totalIncome) * 100 : 0;
    if (savingsRate < 15 && totalIncome > 0) {
      alerts.push({ title: "Taxa de poupança baixa!", desc: `A taxa de poupança de ${savingsRate.toFixed(1)}% está abaixo da recomendação.`, time: "Recente", type: "error" });
    } else if (totalIncome > 0) {
      alerts.push({ title: "Bom trabalho!", desc: "A sua taxa de poupança está saudável e acima do pretendido.", time: "Recente", type: "info" });
    }

    const urgentDebts = debts.filter(d => !d.isCompleted && d.direction !== 'owed' && (d.dueDateMillis - Date.now()) < 86400000 * 30);
    if (urgentDebts.length > 0) {
      alerts.push({ title: "Vencimento em breve!", desc: `Você tem ${urgentDebts.length} dívida(s) próxima(s) do vencimento. Priorize o pagamento.`, time: "Recente", type: "warning" });
    }

    if (goals.length > 0) {
      alerts.push({ title: "Meta em progresso", desc: `Você tem ${goals.length} objetivos financeiros ativos. Mantenha o foco.`, time: "Recente", type: "info" });
    }
    
    if (alerts.length === 0) {
      alerts.push({ title: "Tudo em dia!", desc: "Sem alertas novos para a sua conta.", time: "Recente", type: "info" });
    }

    return alerts;
  }, [totalIncome, balance, debts, goals]);

  // Quick Action form submissions
  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    const uid = currentUser.uid;
    const pId = profile?.id || activeProfile?.id || null;

    try {
      if (activeModal === 'expense') {
        const timestamp = formDueDate ? parseDateOnly(formDueDate)?.getTime() : Date.now();
        if (timestamp == null) {
          alert('Indique uma data válida.');
          return;
        }
        await recordExpense(uid, {
          description: formDesc || 'Gasto Geral',
          amount: parseFloat(formAmount) || 0,
          category: formCategory || 'Alimentação',
          timestamp,
          profileId: pId,
          walletId: formWalletId || null,
        });
      }
      else if (activeModal === 'income') {
        const timestamp = formDueDate ? parseDateOnly(formDueDate)?.getTime() : Date.now();
        if (timestamp == null) {
          alert('Indique uma data válida.');
          return;
        }
        await recordIncome(uid, {
          description: formDesc || 'Rendimento Geral',
          amount: parseFloat(formAmount) || 0,
          category: formCategory || 'Alimentação',
          timestamp,
          profileId: pId,
          walletId: formWalletId || null,
        });
      }
      else if (activeModal === 'recurrent') {
        const walletId = formWalletId || wallets[0]?.id || '';
        if (!walletId) {
          alert('Crie primeiro uma carteira em Caixa para associar ao recorrente.');
          return;
        }
        if (!formDueDate) {
          alert('Indique o primeiro vencimento.');
          return;
        }
        await createRecurring(uid, {
          description: formDesc,
          amount: parseFloat(formAmount) || 0,
          category: formCategory || 'Geral',
          isExpense: formIsExpense,
          recurrenceType: formRecurrenceType,
          profileId: pId,
          walletId,
          startDate: formDueDate,
          autoLaunch: false,
        });
      }
      else if (activeModal === 'budget') {
        await createBudget(uid, {
          category: formCategory || 'Alimentação',
          limitAmount: parseFloat(formAmount) || 0,
          profileId: pId,
        });
      }
      else if (activeModal === 'debt') {
        await createDebt(uid, {
          direction: 'owe',
          kind: 'money',
          walletId: formWalletId,
          title: formDesc || 'Dívida',
          totalAmount: parseFloat(formTotalAmt) || 0,
          paidAmount: parseFloat(formPaidAmt) || 0,
          dueDateMillis: formDueDate ? new Date(formDueDate).getTime() : Date.now() + 86400000 * 30,
          isCompleted: (parseFloat(formPaidAmt) || 0) >= (parseFloat(formTotalAmt) || 0),
          profileId: pId,
        });
      }
      else if (activeModal === 'goal') {
        await createGoal(uid, {
          title: formDesc || 'Objetivo',
          targetAmount: parseFloat(formTargetAmt) || 0,
          currentAmount: parseFloat(formCurrentAmt) || 0,
          deadlineMillis: formDeadline ? new Date(formDeadline).getTime() : Date.now() + 86400000 * 90,
          profileId: pId,
        });
      }

      saved('Registo guardado');
      closeModal();
    } catch (err) {
      console.error("Error saving quick action:", err);
    }
  };

  const closeModal = () => {
    setActiveModal(null);
    setFormDesc('');
    setFormAmount('');
    setFormCategory('Alimentação');
    setFormWalletId('');
    setFormTotalAmt('');
    setFormPaidAmt('');
    setFormDueDate('');
    setFormTargetAmt('');
    setFormCurrentAmt('');
    setFormDeadline('');
  };

  // Triggers one recurring transaction directly into active user inputs/outputs
  const handleLaunchRecurringNow = async (title: string, amt: number, category: string, isExpense: boolean) => {
    if (!currentUser) return;
    const uid = currentUser.uid;
    const pId = profile?.id || activeProfile?.id || null;

    try {
      const common = {
        description: title,
        amount: amt,
        category,
        timestamp: Date.now(),
        profileId: pId,
      };
      if (isExpense) {
        await recordExpense(uid, common);
        alert(`Sucesso! Despesa de MT ${amt.toLocaleString()} lançada para ${title}.`);
      } else {
        await recordIncome(uid, common);
        alert(`Sucesso! Receita de MT ${amt.toLocaleString()} lançada para ${title}.`);
      }
    } catch (err) {
      console.error("Failed launching recurring item:", err);
    }
  };

  // Bar chart rendering data matching visual mock layout
  const barChartData = [
    { name: 'Entradas', valor: totalIncome, fill: 'var(--color-success-text)' },
    { name: 'Saídas', valor: totalExpense, fill: 'var(--color-expense)' }
  ];

  // Daily evolution chart real data
  const lineChartData = React.useMemo(() => {
    const result = [];

    if (lineChartPeriod === 'Semanal') {
      const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
      for (let i = 20; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        d.setHours(0, 0, 0, 0);
        const nextD = new Date(d);
        nextD.setDate(d.getDate() + 1);

        const ganhos = incomes
          .filter(inc => !inc.isTransfer && inc.category !== 'Transferência' && inc.timestamp < nextD.getTime())
          .reduce((sum, item) => sum + item.amount, 0);

        const gastos = expenses
          .filter(exp => !exp.isTransfer && exp.category !== 'Transferência' && exp.timestamp < nextD.getTime())
          .reduce((sum, item) => sum + item.amount, 0);

        result.push({
          name: i < 7 ? days[d.getDay()] : format(d, 'dd/MM'), // use short format for older days
          ganhos,
          gastos,
        });
      }
    } else if (lineChartPeriod === 'Mensal') {
      // Create data for the last 90 days, brush defaults to last 30 days
      for (let i = 89; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        d.setHours(0, 0, 0, 0);
        
        const nextD = new Date(d);
        nextD.setDate(d.getDate() + 1);

        const ganhos = incomes
          .filter(inc => !inc.isTransfer && inc.category !== 'Transferência' && inc.timestamp < nextD.getTime())
          .reduce((sum, item) => sum + item.amount, 0);

        const gastos = expenses
          .filter(exp => !exp.isTransfer && exp.category !== 'Transferência' && exp.timestamp < nextD.getTime())
          .reduce((sum, item) => sum + item.amount, 0);

        result.push({
          name: format(d, 'dd/MM'),
          ganhos,
          gastos,
        });
      }
    } else if (lineChartPeriod === 'Anual') {
      const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
      for (let i = 35; i >= 0; i--) {
        const d = new Date();
        d.setMonth(d.getMonth() - i);
        d.setDate(1);
        d.setHours(0, 0, 0, 0);
        
        const nextD = new Date(d);
        nextD.setMonth(nextD.getMonth() + 1);

        const ganhos = incomes
          .filter(inc => !inc.isTransfer && inc.category !== 'Transferência' && inc.timestamp >= d.getTime() && inc.timestamp < nextD.getTime())
          .reduce((sum, item) => sum + item.amount, 0);

        const gastos = expenses
          .filter(exp => !exp.isTransfer && exp.category !== 'Transferência' && exp.timestamp >= d.getTime() && exp.timestamp < nextD.getTime())
          .reduce((sum, item) => sum + item.amount, 0);

        result.push({
          name: `${months[d.getMonth()]} ${d.getFullYear().toString().substr(-2)}`,
          ganhos,
          gastos,
        });
      }
    }

    return result;
  }, [incomes, expenses, lineChartPeriod]);

  // Handle scrolling to calculate visible items
  const handleScroll = () => {
    if (!scrollContainerRef.current) return;
    const { scrollLeft, clientWidth, scrollWidth } = scrollContainerRef.current;
    
    // Total chart width matches scrollWidth. We have lineChartData.length items.
    // So itemWidth = scrollWidth / lineChartData.length
    const itemWidth = scrollWidth / lineChartData.length;
    if (itemWidth === 0) return;

    const start = Math.max(0, Math.floor(scrollLeft / itemWidth));
    const end = Math.min(lineChartData.length - 1, Math.ceil((scrollLeft + clientWidth) / itemWidth));
    
    setVisibleStartIndex(start);
    setVisibleEndIndex(end);
  };

  // Setup initial visible index on data load
  useEffect(() => {
    let defaultWindow = 7;
    if (lineChartPeriod === 'Semanal') defaultWindow = 7;
    if (lineChartPeriod === 'Mensal') defaultWindow = 30;
    if (lineChartPeriod === 'Anual') defaultWindow = 12;

    const start = Math.max(0, lineChartData.length - defaultWindow);
    const end = lineChartData.length - 1;

    setVisibleStartIndex(start);
    setVisibleEndIndex(end);
  }, [lineChartData, lineChartPeriod]);

  // Viewport calculated data based on scroll position
  const chartViewportData = React.useMemo(() => {
    return lineChartData.slice(visibleStartIndex, visibleEndIndex + 1);
  }, [lineChartData, visibleStartIndex, visibleEndIndex]);

  const accumulatedPeriod = lineChartPeriod === 'Semanal' || lineChartPeriod === 'Mensal';
  const periodGanhos = accumulatedPeriod
    ? chartViewportData[chartViewportData.length - 1]?.ganhos ?? 0
    : chartViewportData.reduce((acc, v) => acc + v.ganhos, 0);
  const periodGastos = accumulatedPeriod
    ? chartViewportData[chartViewportData.length - 1]?.gastos ?? 0
    : chartViewportData.reduce((acc, v) => acc + v.gastos, 0);

  // Format Currency
  const formatMT = (value: number) => {
    return "MT " + value.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const nickname = profile?.name?.split(/\s+/)[0] || activeProfile?.nickname || 'Utilizador';

  return (
    <div className="space-y-6 pb-20 select-none font-sans text-text-primary">
      {/* HEADER BAR */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold tracking-tight">Visão Geral</h1>
          <div className="flex flex-wrap items-center gap-2.5 mt-1">
            <p className="text-text-muted text-sm">Bem-vindo de volta, {nickname}! 👋</p>
            <div className="hidden sm:block h-4 w-px bg-border-subtle" />
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide uppercase bg-surface text-text-muted border border-border-subtle">
              <span className="w-1.5 h-1.5 rounded-full bg-success" />
              Dados Reais Sincronizados
            </div>
          </div>
        </div>

        {/* Action Widgets */}
        <div className="flex items-center gap-3 self-start md:self-auto">
          {/* Custom period dropdown selector */}
          <div className="relative">
            <button 
              onClick={() => setSelectedPeriod(selectedPeriod === 'Este Mês' ? 'Este Ano' : 'Este Mês')}
              className="flex items-center gap-2 bg-surface border border-border-subtle hover:border-accent/50 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors"
            >
              <span>{selectedPeriod}</span>
              <ChevronDown className="w-4 h-4 text-text-muted" />
            </button>
          </div>

          {/* Profile visibility filter */}
          <div className="flex items-center gap-2 bg-surface border border-border-subtle px-3 py-2 rounded-xl">
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Perfil</span>
            <select
              value={profileFilter}
              onChange={(e) => setProfileFilter(e.target.value)}
              className="bg-transparent text-sm font-medium text-text-primary focus:outline-none max-w-[170px]"
              aria-label="Filtrar dashboard por perfil"
            >
              <option value="all" className="bg-surface">Toda a família visível</option>
              {filterProfileOptions.map((item) => (
                <option key={item.id} value={item.id} className="bg-surface">
                  {item.name}{item.role === 'admin' ? ' (admin)' : ''}{item.id === profile?.id ? ' (eu)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Notification bell widget */}
          <div className="relative">
            <button 
              onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
              className="relative p-3 bg-surface border border-border-subtle hover:border-accent/50 hover:bg-surface-variant rounded-xl transition-all cursor-pointer"
            >
              <Bell className="w-4 h-4 text-text-primary" />
              <span className="absolute -top-1 -right-1 w-5 h-5 bg-expense-bg text-[10px] text-white font-bold rounded-full flex items-center justify-center shadow-lg shadow-expense-bg/30">
                3
              </span>
            </button>

            {/* Notification Dropdown panel */}
            {isNotificationsOpen && (
              <div className="absolute right-0 mt-2.5 w-80 bg-surface border border-border-subtle rounded-xl p-4 shadow-2xl z-40 menu-popover from-top">
                <div className="flex items-center justify-between pb-3 border-b border-border-subtle mb-3">
                  <span className="text-xs font-bold text-text-primary uppercase tracking-wider">Notificações</span>
                  <button onClick={() => setIsNotificationsOpen(false)} className="text-[10px] text-accent hover:underline font-semibold">Marcar lidas</button>
                </div>
                <div className="space-y-3">
                  {notificationAlerts.map((n, i) => (
                    <div key={i} className="text-xs space-y-1 hover:bg-surface-variant/30 p-1.5 rounded-lg transition-colors">
                      <div className="flex items-center justify-between font-bold">
                        <span className={n.type === 'error' ? 'text-expense' : n.type === 'warning' ? 'text-warning-text' : 'text-info-text'}>{n.title}</span>
                        <span className="text-[9px] text-text-muted">{n.time}</span>
                      </div>
                      <p className="text-text-muted leading-normal">{n.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Generator reports button */}
          <Button 
            onClick={() => {
              alert("A compilar todos os orçamentos, rendimentos, despesas e dados consolidados...");
              setTimeout(() => {
                alert("PDF do relatório de Auditoria MT gerado com sucesso! A iniciar download do relatório...");
              }, 1200);
            }} 
            className="bg-info hover:bg-info text-white font-medium px-5 py-2.5 rounded-xl text-sm flex items-center gap-2 shadow-lg shadow-info/25 border-0"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
            Gerar Relatório
          </Button>
        </div>
      </div>

      {/* ROW 1: Fluxo do Período / Evolução + Conselheiro IA */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Fluxo / Evolução Carrocel */}
        <div className="lg:col-span-2">
          <Card className="p-6 h-full flex flex-col justify-between relative overflow-hidden group">
            {chartSlideIndex === 0 ? (
              // SLIDE 0: Original Bar chart
              <div key="flow" className="flex flex-col h-full chart-panel previous">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-lg font-display font-bold text-text-primary tracking-wide">Fluxo do Período</h2>
                    <p className="text-text-muted text-xs">Entradas vs Saídas</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button aria-label="Ver evolução" onClick={() => setChartSlideIndex(1)} className="p-2 border border-border-subtle hover:border-accent/50 hover:text-text-primary rounded-full bg-surface transition-colors text-text-muted">
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Incomes vs Expenses side display blocks with central positive badge */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center mb-6">
                  <div>
                    <span className="text-success-text text-xs font-semibold block uppercase tracking-wider mb-1">Entradas</span>
                    <span className="text-[22px] font-semibold font-mono">{formatMT(totalIncome)}</span>
                  </div>
                  <div className="text-center rounded-xl bg-surface border border-border-subtle px-4 py-2 flex flex-col justify-center items-center">
                    <span className="text-text-muted text-[10px] font-semibold uppercase tracking-wider mb-0.5">Saldo Líquido</span>
                    <span className={`text-[22px] font-semibold font-mono ${(totalIncome - totalExpense) >= 0 ? 'text-success-text' : 'text-expense'}`}>
                      {(totalIncome - totalExpense) >= 0 ? '+' : ''}{formatMT(totalIncome - totalExpense)}
                    </span>
                    <span className={`inline-block px-2 mt-1 py-0.5 rounded-full text-[10px] font-bold ${(totalIncome - totalExpense) >= 0 ? 'bg-success/15 text-success-text' : 'bg-expense/15 text-expense'}`}>
                      {relativeGainsPercentage}% { (totalIncome - totalExpense) >= 0 ? 'positivo' : 'negativo'}
                    </span>
                  </div>
                  <div className="text-right md:text-right">
                    <span className="text-expense text-xs font-semibold block uppercase tracking-wider mb-1">Saídas</span>
                    <span className="text-[22px] font-semibold font-mono">{formatMT(totalExpense)}</span>
                  </div>
                </div>

                {/* Custom Barchart visually representing exact columns from mockup */}
                <div className="h-56 w-full text-xs">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                    <BarChart data={barChartData} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="5 5" stroke="var(--color-border-subtle)" vertical={false} />
                      <XAxis dataKey="name" stroke="var(--color-text-muted)" tickLine={false} axisLine={false} dy={8} />
                      <YAxis 
                        stroke="var(--color-text-muted)" 
                        tickLine={false} 
                        axisLine={false} 
                        tickFormatter={(v) => v >= 1000 ? `${v / 1000}k` : v}
                      />
                      <Tooltip animationDuration={100}
                        cursor={{ fill: 'var(--color-border-subtle)', fillOpacity: 0.25 }}
                        contentStyle={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border-subtle)', color: 'var(--color-text-primary)', borderRadius: '12px' }}
                        formatter={(v) => [formatMT(Number(v ?? 0)), 'Total']}
                      />
                      <Bar animationDuration={280} animationEasing="ease-out" dataKey="valor" radius={[8, 8, 0, 0]} maxBarSize={90}>
                        {barChartData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : (
              // SLIDE 1: Evolução Diária Chart (Area Chart)
              <div key="trend" className="flex flex-col h-full chart-panel">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-lg font-display font-bold text-text-primary tracking-wide">Análise de Desempenho</h2>
                    <p className="text-text-muted text-xs">Gráfico Comparativo de Fluxo</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button aria-label="Ver fluxo do período" onClick={() => setChartSlideIndex(0)} className="p-2 border border-border-subtle hover:border-accent/50 hover:text-text-primary rounded-full bg-surface transition-colors text-text-muted">
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <div className="p-2 border border-border-subtle rounded-full bg-surface-variant text-accent">
                      <TrendingUp className="w-4 h-4" />
                    </div>
                  </div>
                </div>

                {/* Period Selector Toggle */}
                <div className="flex bg-surface-variant border border-border-subtle rounded-full p-1 max-w-fit mb-5">
                  {['Semanal', 'Mensal', 'Anual'].map((p) => (
                    <button 
                      key={p}
                      onClick={() => setLineChartPeriod(p)}
                      className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${lineChartPeriod === p ? 'bg-primary text-white shadow-md' : 'text-text-muted hover:text-text-primary'}`}
                    >
                      {p}
                    </button>
                  ))}
                </div>

                <div className="flex justify-between items-center mb-6">
                  <div>
                    <span className="text-success-text text-xs font-semibold block mb-0.5">
                      {accumulatedPeriod ? 'Ganhos Acumulados' : 'Ganhos do Período'}
                    </span>
                    <span className="text-[22px] font-semibold font-mono">{formatMT(periodGanhos)}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-expense text-xs font-semibold block mb-0.5">
                      {accumulatedPeriod ? 'Gastos Acumulados' : 'Gastos do Período'}
                    </span>
                    <span className="text-[22px] font-semibold font-mono">{formatMT(periodGastos)}</span>
                  </div>
                </div>

                <div 
                  className="h-60 w-full text-[10px] overflow-x-auto overflow-y-hidden cursor-grab active:cursor-grabbing pb-2"
                  ref={scrollContainerRef}
                  onMouseDown={handleChartMouseDown}
                  onMouseLeave={handleChartMouseLeave}
                  onMouseUp={handleChartMouseUp}
                  onMouseMove={handleChartMouseMove}
                  onScroll={handleScroll}
                  style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                >
                  <style dangerouslySetInnerHTML={{__html: `
                    ::-webkit-scrollbar { display: none; }
                  `}} />
                  <div style={{ width: Math.max(500, lineChartData.length * 50), height: '100%' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={lineChartData} margin={{ top: 5, right: 0, left: 10, bottom: 20 }}>
                        <defs>
                          <linearGradient id="colorGanhos" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="var(--color-success-text)" stopOpacity={0.3}/>
                            <stop offset="95%" stopColor="var(--color-success-text)" stopOpacity={0}/>
                          </linearGradient>
                          <linearGradient id="colorGastos" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="var(--color-expense)" stopOpacity={0.3}/>
                            <stop offset="95%" stopColor="var(--color-expense)" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <XAxis dataKey="name" stroke="var(--color-text-muted)" tickLine={false} axisLine={false} dy={10} />
                        <YAxis stroke="var(--color-text-muted)" tickLine={false} axisLine={false} tick={false} width={0} />
                        <Tooltip animationDuration={100}
                          contentStyle={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border-subtle)', color: 'var(--color-text-primary)', borderRadius: '12px' }}
                          itemStyle={{ fontSize: '11px', fontWeight: 'bold' }}
                        />
                        <Legend 
                          iconType="circle" 
                          wrapperStyle={{ fontSize: '11px', paddingTop: '15px' }}
                        />
                        <Area animationDuration={280} animationEasing="ease-out" type="monotone" dataKey="ganhos" name={accumulatedPeriod ? 'Ganhos acumulados' : 'Ganhos'} stroke="var(--color-success-text)" strokeWidth={3} fillOpacity={1} fill="url(#colorGanhos)" dot={{ stroke: 'var(--color-surface)', strokeWidth: 2, r: 4, fill: 'var(--color-success-text)' }} activeDot={{ r: 6 }} />
                        <Area animationDuration={280} animationEasing="ease-out" type="monotone" dataKey="gastos" name={accumulatedPeriod ? 'Gastos acumulados' : 'Gastos'} stroke="var(--color-expense)" strokeWidth={3} fillOpacity={1} fill="url(#colorGastos)" dot={{ stroke: 'var(--color-surface)', strokeWidth: 2, r: 4, fill: 'var(--color-expense)' }} activeDot={{ r: 6 }} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            )}
          </Card>
        </div>

        {/* Conselheiro Financeiro IA */}
        <div>
          <Card className="p-6 h-full flex flex-col justify-between">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-display font-bold text-text-primary tracking-wide">Conselheiro Financeiro</h2>
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold text-text-primary bg-gradient-to-r from-primary to-primary-dark tracking-wider uppercase">
                  IA
                </span>
              </div>
            </div>

            {/* Insight recommendations details */}
            <div className="space-y-4">
              {notificationAlerts.map((alert, i) => {
                let Icon = CheckCircle;
                let colorClass = "bg-success/15 text-success-text";
                
                if (alert.type === 'error') {
                  Icon = AlertCircle;
                  colorClass = "bg-expense/15 text-expense";
                } else if (alert.type === 'warning') {
                  Icon = Calendar;
                  colorClass = "bg-warning/15 text-warning-text";
                } else if (alert.title.includes("Meta")) {
                  Icon = Target;
                  colorClass = "bg-info/15 text-info-text";
                }

                return (
                  <div key={i} className="flex items-start gap-3">
                    <div className={`p-1.5 rounded-lg mt-0.5 ${colorClass}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-semibold text-text-primary">{alert.title}</h4>
                      <p className="text-text-muted text-xs leading-relaxed mt-0.5">
                        {alert.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom Insight links triggers simulated expand box popup */}
            <div className="pt-2 border-t border-border-subtle mt-4 flex items-center justify-between text-xs text-accent">
              <button 
                onClick={() => {
                  setIsAiInsightsOpen(!isAiInsightsOpen);
                  if(!isAiInsightsOpen){
                    alert("A carregar Auditoria Financeira Personalizada de IA baseada na sua carteira de MT...");
                  }
                }}
                className="hover:underline font-semibold flex items-center gap-1 cursor-pointer"
              >
                Ver todas as análises <span>→</span>
              </button>
            </div>
          </Card>
        </div>
      </div>

      {/* ROW 2: Horizontal Row of Micro KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Gains */}
        <Card className="p-4 flex items-center gap-4 hover:border-accent/40 transition-colors">
          <div className="p-3 bg-success/10 text-success-text rounded-xl">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs text-text-muted block">Ganhos do mês</span>
            <span className="text-[22px] font-semibold font-mono mt-0.5 block">{formatMT(totalIncome)}</span>
            <span className="text-[10px] text-success-text font-semibold flex items-center gap-0.5 mt-1">
              {incomeChange === null ? '—' : `${incomeChange >= 0 ? '↗' : '↘'} ${Math.abs(incomeChange).toFixed(1)}%`}{' '}
              <span className="text-text-muted font-normal">vs mês anterior</span>
            </span>
          </div>
        </Card>

        {/* KPI 2: Expenses */}
        <Card className="p-4 flex items-center gap-4 hover:border-accent/40 transition-colors">
          <div className="p-3 bg-expense/10 text-expense rounded-xl">
            <TrendingDown className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs text-text-muted block">Gastos do mês</span>
            <span className="text-[22px] font-semibold font-mono mt-0.5 block">{formatMT(totalExpense)}</span>
            <span className="text-[10px] text-expense font-semibold flex items-center gap-0.5 mt-1">
              {expenseChange === null ? '—' : `${expenseChange >= 0 ? '↗' : '↘'} ${Math.abs(expenseChange).toFixed(1)}%`}{' '}
              <span className="text-text-muted font-normal">vs mês anterior</span>
            </span>
          </div>
        </Card>

        {/* KPI 3: Net Liquid Balance */}
        <Card className="p-4 flex items-center gap-4 hover:border-accent/40 transition-colors">
          <div className="p-2.5 bg-info/10 text-info-text rounded-xl">
            <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="5" width="20" height="14" rx="2" ry="2" /><line x1="2" y1="10" x2="22" y2="10" /></svg>
          </div>
          <div>
            <span className="text-xs text-text-muted block">Saldo Líquido</span>
            <span className="text-[22px] font-semibold font-mono mt-0.5 block">{formatMT(balance)}</span>
            <span className="text-[10px] text-success-text font-semibold flex items-center gap-0.5 mt-1">
              {balanceChange === null ? '—' : `${balanceChange >= 0 ? '↗' : '↘'} ${Math.abs(balanceChange).toFixed(1)}%`}{' '}
              <span className="text-text-muted font-normal">vs mês anterior</span>
            </span>
          </div>
        </Card>

        {/* KPI 4: Active registry debt */}
        <Card className="p-4 flex items-center gap-4 hover:border-accent/40 transition-colors">
          <div className="p-3 bg-warning/10 text-warning-text rounded-xl">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs text-text-muted block">Dívida Ativa</span>
            <span className="text-[22px] font-semibold font-mono mt-0.5 block">{formatMT(totalDebt)}</span>
            <span className="text-[10px] text-warning-text font-semibold flex items-center gap-0.5 mt-1">
              {activeDebtCount} {activeDebtCount === 1 ? 'dívida pendente' : 'dívidas pendentes'}
            </span>
          </div>
        </Card>
      </div>

      {/* ROW 3: Interactive Widget lists (Orçamentos, Recorrentes, Dívidas em aberto) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Col 1: Orçamentos por Categoria */}
        <Card className="p-5 flex flex-col justify-between h-[420px]">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle mb-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-text-primary flex items-center gap-1.5">
                <PieChart className="w-4 h-4 text-accent" />
                Orçamentos por Categoria
              </h2>
              <span className="text-xs text-text-muted flex items-center gap-1">
                {selectedPeriod} <ChevronDown className="w-3.5 h-3.5" />
              </span>
            </div>

            <div className="space-y-4 max-h-[260px] overflow-y-auto pr-1">
              {budgets.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-48 rounded-xl text-center p-4 border border-dashed border-border-subtle">
                  <p className="text-xs text-text-muted">Nenhum orçamento ativo de momento.</p>
                  <button onClick={() => setActiveModal('budget')} className="mt-2.5 text-xs bg-primary/25 hover:bg-primary/40 text-accent font-semibold px-3 py-1.5 rounded-lg transition-colors">
                    + Adicionar Orçamento
                  </button>
                </div>
              ) : (
                budgets.map((b) => {
                  const categorySpent = currentMonthBudgetSpent(b, allExpenses, new Date());

                  const rawPct = b.limitAmount > 0 ? (categorySpent / b.limitAmount) * 100 : 0;
                  const pct = Math.min(100, Math.round(rawPct));
                  const progressColor = rawPct >= 100 ? 'var(--color-expense)' : rawPct >= 80 ? 'var(--color-warning-text)' : 'var(--color-success-text)';

                  return (
                    <div key={b.id} className="space-y-1">
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-semibold text-text-primary truncate max-w-[100px]">{b.category}</span>
                        <span className="text-text-muted font-mono">
                          {formatMT(categorySpent)} / {formatMT(b.limitAmount)} <span className="text-text-primary ml-1 font-bold">{pct}%</span>
                        </span>
                      </div>
                      <div className="h-2 w-full bg-surface-variant rounded-full overflow-hidden">
                        <div className="h-full rounded-full progress-fill" style={{ width: `${pct}%`, backgroundColor: progressColor }} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="pt-2.5 border-t border-border-subtle">
            <span 
              onClick={() => navigate('/budgets')}
              className="text-xs text-accent font-semibold cursor-pointer hover:underline"
            >
              Ver todos os orçamentos →
            </span>
          </div>
        </Card>

        {/* Col 2: Recorrentes */}
        <Card className="p-5 flex flex-col justify-between h-[420px]">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle mb-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-text-primary flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-accent" />
                Recorrentes
              </h2>
              <span className="text-xs text-accent hover:underline cursor-pointer" onClick={() => navigate('/recurrents')}>Ver todos →</span>
            </div>

            <div className="space-y-3 max-h-[260px] overflow-y-auto pr-1">
              {recurrents.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-48 rounded-xl text-center p-4 border border-dashed border-border-subtle">
                  <p className="text-xs text-text-muted">Nenhuma transação recorrente registada.</p>
                  <button onClick={() => setActiveModal('recurrent')} className="mt-2.5 text-xs bg-primary/25 hover:bg-primary/40 text-accent font-semibold px-3 py-1.5 rounded-lg transition-colors">
                    + Adicionar Recorrente
                  </button>
                </div>
              ) : (
                recurrents.map((r) => (
                  <div key={r.id} className="flex items-center justify-between p-2.5 bg-surface-variant/30 rounded-xl border border-border-subtle hover:border-accent/30 transition-all">
                    <div className="flex items-center gap-2.5">
                      <div className="w-2 h-2 rounded-full" style={{ backgroundColor: r.isExpense ? 'var(--color-expense)' : 'var(--color-success-text)' }} />
                      <div>
                        <span className="text-xs font-semibold text-text-primary block truncate max-w-[120px]">{r.description}</span>
                        <span className="text-[10px] text-text-muted uppercase block">{r.isExpense ? 'Saída' : 'Entrada'} • {r.recurrenceType}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-text-primary font-mono">{formatMT(r.amount)}</span>
                      <button 
                        onClick={() => handleLaunchRecurringNow(r.description, r.amount, r.category, r.isExpense)}
                        className="px-2.5 py-1 text-[10px] bg-success/10 text-success-text border border-success/35 rounded hover:bg-success hover:text-on-success transition-colors cursor-pointer font-semibold"
                      >
                        Lançar agora
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-2.5 border-t border-border-subtle">
            <span 
              onClick={() => navigate('/recurrents')}
              className="text-xs text-accent font-semibold cursor-pointer hover:underline"
            >
              Ver todas as recorrentes →
            </span>
          </div>
        </Card>

        {/* Col 3: Dívidas em aberto */}
        <Card className="p-5 flex flex-col justify-between h-[420px] md:col-span-2 lg:col-span-1">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle mb-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-text-primary flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-accent" />
                Dívidas em aberto
              </h2>
              <span className="text-xs text-accent hover:underline cursor-pointer" onClick={() => navigate('/debts')}>Ver todos →</span>
            </div>

            <div className="space-y-4 max-h-[260px] overflow-y-auto pr-1">
              {debts.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-48 rounded-xl text-center p-4 border border-dashed border-border-subtle">
                  <p className="text-xs text-text-muted">Nenhuma dívida pendente de momento.</p>
                  <button onClick={() => setActiveModal('debt')} className="mt-2.5 text-xs bg-primary/25 hover:bg-primary/40 text-accent font-semibold px-3 py-1.5 rounded-lg transition-colors">
                    + Registar Dívida
                  </button>
                </div>
              ) : (
                debts.filter(d => !d.isCompleted && d.direction !== 'owed').map((d) => {
                  const pct = Math.min(100, Math.round((d.paidAmount / d.totalAmount) * 100)) || 0;
                  const leftAmount = d.totalAmount - d.paidAmount;
                  const progressColor = pct >= 80 ? 'var(--color-success-text)' : pct >= 50 ? 'var(--color-warning-text)' : 'var(--color-expense)';

                  return (
                    <div key={d.id} className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-text-muted">
                        <span className="font-semibold text-text-primary truncate max-w-[120px]">{d.title}</span>
                        <span className="font-bold text-text-primary font-mono">{formatMT(leftAmount)} rec.</span>
                      </div>
                      <div className="h-1.5 w-full bg-surface-variant rounded-full overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: progressColor }} />
                      </div>
                      <div className="flex justify-between text-[10px] text-text-muted items-center">
                        <span>Pago: {formatMT(d.paidAmount)}</span>
                        <span className="font-semibold">{pct}% pago</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="pt-2.5 border-t border-border-subtle">
            <span 
              onClick={() => navigate('/debts')}
              className="text-xs text-accent font-semibold cursor-pointer hover:underline"
            >
              Ver todas as dívidas →
            </span>
          </div>
        </Card>
      </div>

      {/* QUICK ACTIONS BANNER (Exactly matching lower block) */}
      <Card className="p-6 bg-surface-variant border border-border-subtle hover:border-accent/30 transition-colors">
        <h3 className="text-sm font-bold uppercase tracking-wider text-text-primary mb-4">Ações rápidas</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {/* Action 1 */}
          <button 
            onClick={() => setActiveModal('expense')}
            className="flex items-center justify-center gap-2 py-3.5 px-3 bg-surface border border-border-subtle hover:border-expense/60 hover:bg-expense/5 rounded-xl transition-all cursor-pointer text-xs font-semibold tracking-wide"
          >
            <Plus className="w-4 h-4 text-expense" />
            <span>Novo Gasto</span>
          </button>

          {/* Action 2 */}
          <button 
            onClick={() => setActiveModal('income')}
            className="flex items-center justify-center gap-2 py-3.5 px-3 bg-surface border border-border-subtle hover:border-success/60 hover:bg-success/5 rounded-xl transition-all cursor-pointer text-xs font-semibold tracking-wide"
          >
            <ArrowUpRight className="w-4 h-4 text-success-text" />
            <span>Nova Entrada</span>
          </button>

          {/* Action 3 */}
          <button 
            onClick={() => setActiveModal('recurrent')}
            className="flex items-center justify-center gap-2 py-3.5 px-3 bg-surface border border-border-subtle hover:border-accent/60 hover:bg-primary/5 rounded-xl transition-all cursor-pointer text-xs font-semibold tracking-wide"
          >
            <Calendar className="w-4 h-4 text-accent" />
            <span>Nova Recorrência</span>
          </button>

          {/* Action 4 */}
          <button 
            onClick={() => setActiveModal('budget')}
            className="flex items-center justify-center gap-2 py-3.5 px-3 bg-surface border border-border-subtle hover:border-info/60 hover:bg-info/5 rounded-xl transition-all cursor-pointer text-xs font-semibold tracking-wide"
          >
            <PieChart className="w-4 h-4 text-info-text" />
            <span>Novo Orçamento</span>
          </button>

          {/* Action 5 */}
          <button 
            onClick={() => setActiveModal('debt')}
            className="flex items-center justify-center gap-2 py-3.5 px-3 bg-surface border border-border-subtle hover:border-warning/60 hover:bg-warning/5 rounded-xl transition-all cursor-pointer text-xs font-semibold tracking-wide"
          >
            <CreditCard className="w-4 h-4 text-warning-text" />
            <span>Nova Dívida</span>
          </button>

          {/* Action 6 */}
          <button 
            onClick={() => setActiveModal('goal')}
            className="flex items-center justify-center gap-2 py-3.5 px-3 bg-surface border border-border-subtle hover:border-accent/60 hover:bg-primary/5 rounded-xl transition-all cursor-pointer text-xs font-semibold tracking-wide"
          >
            <Target className="w-4 h-4 text-accent" />
            <span>Novo Objetivo</span>
          </button>
        </div>
      </Card>

      {/* DYNAMIC MODALS FOR QUICK ACTIONS */}
      {activeModal && (
        <div className="dialog-layer fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border-2 border-border-subtle shadow-2xl bg-surface">
            <h2 className="text-xl font-display font-semibold mb-6 flex items-center gap-2">
              <span className="p-2 bg-primary/10 rounded-lg text-accent">
                <Plus className="w-5 h-5" />
              </span>
              {activeModal === 'expense' && 'Novo Gasto (Despesa)'}
              {activeModal === 'income' && 'Nova Entrada (Receita)'}
              {activeModal === 'recurrent' && 'Nova Recorrência Periódica'}
              {activeModal === 'budget' && 'Adicionar Limite de Orçamento'}
              {activeModal === 'debt' && 'Nova dívida · Eu devo'}
              {activeModal === 'goal' && 'Criar Novo Objetivo de Poupança'}
            </h2>

            <form onSubmit={handleModalSubmit} className="space-y-4">
              {/* Form Input 1: Description */}
              {(activeModal !== 'budget') && (
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-muted">
                    {activeModal === 'debt' ? 'Item de Dívida' : activeModal === 'goal' ? 'Título do Objetivo' : 'Descrição / Nome'}
                  </label>
                  <input 
                    type="text" 
                    value={formDesc}
                    onChange={e => setFormDesc(e.target.value)}
                    required
                    placeholder={activeModal === 'goal' ? 'Ex: Viagem de Férias' : activeModal === 'debt' ? 'Ex: Empréstimo Estudantil' : 'Ex: Supermercado'}
                    className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary placeholder:text-text-muted/60 focus:outline-none focus:border-accent transition-colors"
                  />
                </div>
              )}

              {/* Form Input 2: Amount */}
              {(activeModal === 'expense' || activeModal === 'income' || activeModal === 'recurrent' || activeModal === 'budget') && (
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-muted">Valor (MT)</label>
                  <input 
                    type="number" 
                    step="0.01" 
                    min="0.01"
                    value={formAmount}
                    onChange={e => setFormAmount(e.target.value)}
                    required
                    placeholder="0.00"
                    className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary placeholder:text-text-muted/60 focus:outline-none focus:border-accent transition-colors font-mono"
                  />
                </div>
              )}

              {/* Form Input 3: Category */}
              {(activeModal === 'expense' || activeModal === 'income' || activeModal === 'budget' || activeModal === 'recurrent') && (
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-muted">Categoria</label>
                  <CategorySelect 
                    value={formCategory} 
                    onChange={setFormCategory} 
                    expenses={expenses}
                    incomes={incomes}
                    budgets={budgets}
                    recurrents={recurrents}
                  />
                </div>
              )}

              {(activeModal === 'expense' || activeModal === 'income' || activeModal === 'debt') && (
                <div className="space-y-1.5">
                  <label htmlFor="quick-wallet" className="text-sm font-medium text-text-muted">
                    {activeModal === 'debt' ? 'Carteira que recebe o empréstimo' : 'Carteira de Destino'}
                  </label>
                  <select id="quick-wallet" required={activeModal === 'debt'}
                    value={formWalletId}
                    onChange={e => setFormWalletId(e.target.value)}
                    className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent transition-colors"
                  >
                    <option value="">{activeModal === 'debt' ? 'Escolha uma carteira' : 'Nenhuma / Sem Carteira'}</option>
                    {wallets.map(w => (
                      <option key={w.id} value={w.id}>{w.name} (MT {w.currentBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })})</option>
                    ))}
                  </select>
                  {activeModal === 'debt' && (
                    <p className="text-xs text-text-muted">{wallets.length
                      ? 'A entrada corresponde ao total da dívida menos o valor já pago.'
                      : 'Crie primeiro uma carteira em Giro de Caixa.'}</p>
                  )}
                </div>
              )}

              {/* Date for quick expense/income */}
              {(activeModal === 'expense' || activeModal === 'income') && (
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-muted">Data</label>
                  <input
                    type="date"
                    value={formDueDate}
                    onChange={e => setFormDueDate(e.target.value)}
                    className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent transition-colors"
                  />
                  <p className="text-xs text-text-muted">Por omissão, hoje. Podes indicar uma data anterior.</p>
                </div>
              )}

              {/* Recurrent-only inputs */}
              {activeModal === 'recurrent' && (
                <>
                  <div className="grid grid-cols-2 gap-4 pt-1">
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium text-text-muted">Tipo</label>
                      <select 
                        value={formIsExpense ? 'expense' : 'income'} 
                        onChange={e => setFormIsExpense(e.target.value === 'expense')}
                        className="w-full bg-surface-variant border border-border-subtle rounded-xl px-3 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                      >
                        <option value="expense">Saída (Despesa)</option>
                        <option value="income">Entrada (Receita)</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium text-text-muted">Periodicidade</label>
                      <select 
                        value={formRecurrenceType} 
                        onChange={e => setFormRecurrenceType(e.target.value)}
                        className="w-full bg-surface-variant border border-border-subtle rounded-xl px-3 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                      >
                        <option value="Mensal">Mensal</option>
                        <option value="Semanal">Semanal</option>
                        <option value="Anual">Anual</option>
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-text-muted">Carteira</label>
                    <select
                      value={formWalletId}
                      onChange={e => setFormWalletId(e.target.value)}
                      required
                      className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent transition-colors"
                    >
                      <option value="">Selecione uma carteira</option>
                      {wallets.map(w => (
                        <option key={w.id} value={w.id}>{w.name} (MT {w.currentBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2 })})</option>
                      ))}
                    </select>
                    {wallets.length === 0 && <p className="text-xs text-warning-text">Crie primeiro uma carteira em Caixa.</p>}
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-text-muted" htmlFor="quick-first-due">Primeiro vencimento</label>
                    <p className="text-xs text-text-muted">Primeira data de pagamento ou recebimento. A repetição começa nesse dia.</p>
                    <input
                      id="quick-first-due"
                      type="date"
                      value={formDueDate}
                      onChange={e => setFormDueDate(e.target.value)}
                      required
                      className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent transition-colors"
                    />
                  </div>
                </>
              )}

              {/* Debt-only inputs */}
              {activeModal === 'debt' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium text-text-muted">Dívida Total (MT)</label>
                      <input 
                        type="number" 
                        min="0.01" step="0.01"
                        value={formTotalAmt}
                        onChange={e => setFormTotalAmt(e.target.value)}
                        required
                        placeholder="0.00"
                        className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2 text-text-primary font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium text-text-muted">Já Pago (MT)</label>
                      <input 
                        type="number" 
                        min="0" step="0.01" max={formTotalAmt || undefined}
                        value={formPaidAmt}
                        onChange={e => setFormPaidAmt(e.target.value)}
                        placeholder="0.00"
                        className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2 text-text-primary font-mono"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-text-muted">Vencimento (Data)</label>
                    <input 
                      type="date" 
                      value={formDueDate}
                      onChange={e => setFormDueDate(e.target.value)}
                      required
                      className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2 text-text-primary"
                    />
                  </div>
                </div>
              )}

              {/* Goal-only inputs */}
              {activeModal === 'goal' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium text-text-muted">Meta Alvo (MT)</label>
                      <input 
                        type="number" 
                        value={formTargetAmt}
                        onChange={e => setFormTargetAmt(e.target.value)}
                        required
                        placeholder="0.00"
                        className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2 text-text-primary font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium text-text-muted">Já Guardado (MT)</label>
                      <input 
                        type="number" 
                        value={formCurrentAmt}
                        onChange={e => setFormCurrentAmt(e.target.value)}
                        placeholder="0.00"
                        className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2 text-text-primary font-mono"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-text-muted">Prazo (Data)</label>
                    <input 
                      type="date" 
                      value={formDeadline}
                      onChange={e => setFormDeadline(e.target.value)}
                      required
                      className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2 text-text-primary"
                    />
                  </div>
                </div>
              )}

              {/* Modal buttons */}
              <div className="flex justify-end gap-3 pt-4 border-t border-border-subtle mt-6">
                <Button type="button" variant="secondary" onClick={closeModal}>Cancelar</Button>
                <Button type="submit" className="bg-primary hover:bg-primary-dark text-white px-5 rounded-xl font-semibold">Guardar</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
