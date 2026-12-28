export type DebtDirection = 'owe' | 'owed';
export type DebtKind = 'money' | 'product';

export interface Debt {
  id: string;
  title: string;
  totalAmount: number;
  paidAmount: number;
  dueDateMillis: number;
  isCompleted: boolean;
  profileId: string | null;
  /** 'owe' = eu devo; 'owed' = devem-me. Omitido em dívidas antigas => 'owe'. */
  direction?: DebtDirection;
  /** 'money' = dinheiro; 'product' = bem/produto. Omitido em dívidas antigas => 'money'. */
  kind?: DebtKind;
  /** Carteira ligada em dívidas em dinheiro (origem em 'owed', destino em 'owe'). */
  walletId?: string | null;
  isDeleted: boolean;
  updatedAt: number;
  source?: 'web' | 'android';
}

export interface Expense {
  id: string;
  description: string;
  amount: number;
  category: string;
  timestamp: number;
  profileId: string | null;
  walletId?: string | null;
  isDeleted: boolean;
  updatedAt: number;
  source?: 'web' | 'android';
  isTransfer?: boolean;
  recurringId?: string | null;
  periodKey?: string | null;
}

export interface Goal {
  id: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  deadlineMillis: number;
  profileId: string | null;
  isDeleted: boolean;
  updatedAt: number;
  source?: 'web' | 'android';
}

export interface Income {
  id: string;
  description: string;
  amount: number;
  category: string;
  timestamp: number;
  profileId: string | null;
  walletId?: string | null;
  isDeleted: boolean;
  updatedAt: number;
  source?: 'web' | 'android';
  isTransfer?: boolean;
  recurringId?: string | null;
  periodKey?: string | null;
}

export interface Wallet {
  id: string;
  name: string;
  currentBalance: number;
  profileId: string | null;
  isDeleted: boolean;
  updatedAt: number;
  source?: 'web' | 'android';
}

export interface RecurringTransaction {
  id: string;
  description: string;
  amount: number;
  category: string;
  isExpense: boolean;
  recurrenceType: string;
  profileId: string | null;
  /** Carteira usada nos lançamentos (obrigatória em recorrentes configurados). */
  walletId?: string | null;
  /** Primeiro vencimento no formato AAAA-MM-DD (vazio em modelos antigos). */
  startDate?: string;
  /** Se verdadeiro, lança automaticamente no vencimento; caso contrário fica pendente para confirmação. */
  autoLaunch?: boolean;
  skippedPeriods?: string[];
  rescheduledDates?: Record<string, string>;
  isDeleted: boolean;
  updatedAt: number;
  source?: 'web' | 'android';
}

export interface CategoryBudget {
  id: string;
  category: string;
  limitAmount: number;
  profileId: string | null;
  isDeleted: boolean;
  updatedAt: number;
  source?: 'web' | 'android';
}

export interface AccountProfile {
  id: string;
  name: string;
  nickname: string;
  avatarPath: string;
  // Every authenticated account owns its own data. Kept for compatibility with
  // screens that still check this flag.
  isAdmin: boolean;
}

