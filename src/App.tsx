import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AppLayout } from './layouts/AppLayout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SecurityNotice } from './components/SecurityNotice';

const Landing = lazy(() => import('./pages/Landing'));
const SuperAdmin = lazy(() => import('./pages/SuperAdmin'));
const Login = lazy(() => import('./pages/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Transactions = lazy(() => import('./pages/Transactions'));
const Recurrents = lazy(() => import('./pages/Recurrents'));
const Debts = lazy(() => import('./pages/Debts'));
const Goals = lazy(() => import('./pages/Goals'));
const Budgets = lazy(() => import('./pages/Budgets'));
const Account = lazy(() => import('./pages/Account'));

function PageLoader() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3" role="status" aria-live="polite">
      <div className="w-8 h-8 rounded-full border-4 border-accent/30 border-t-accent animate-spin" />
      <p className="text-sm text-text-muted">A carregar...</p>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { currentUser } = useAuth();

  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function AppRoutes() {
  const { currentUser } = useAuth();

  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/criar-familia" element={currentUser ? <Navigate to="/" replace /> : <Login key="setup" initialMode="setup" />} />
        <Route path="/login" element={currentUser ? <Navigate to="/" replace /> : <Login />} />
        <Route
          path="/"
          element={currentUser ? <AppLayout><Dashboard /></AppLayout> : <Landing />}
        />
        <Route
          path="/expenses"
          element={
            <ProtectedRoute>
              <AppLayout>
                <Transactions type="expenses" />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/incomes"
          element={
            <ProtectedRoute>
              <AppLayout>
                <Transactions type="incomes" />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/recurrents"
          element={
            <ProtectedRoute>
              <AppLayout>
                <Recurrents />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/debts"
          element={
            <ProtectedRoute>
              <AppLayout>
                <Debts />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/goals"
          element={
            <ProtectedRoute>
              <AppLayout>
                <Goals />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/budgets"
          element={
            <ProtectedRoute>
              <AppLayout>
                <Budgets />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/account"
          element={
            <ProtectedRoute>
              <AppLayout>
                <Account />
              </AppLayout>
            </ProtectedRoute>
          }
        />
        <Route path="/profiles" element={<Navigate to="/account" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  if (/^\/super\/?$/.test(window.location.pathname)) {
    return <ErrorBoundary><Suspense fallback={<PageLoader />}><SuperAdmin /></Suspense></ErrorBoundary>;
  }
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
        {import.meta.env.DEV && <SecurityNotice />}
      </AuthProvider>
    </ErrorBoundary>
  );
}
