import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Transactions from './pages/Transactions';
import Recurrents from './pages/Recurrents';
import Debts from './pages/Debts';
import Goals from './pages/Goals';
import Budgets from './pages/Budgets';
import Profiles from './pages/Profiles';
import { AppLayout } from './layouts/AppLayout';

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
    <Routes>
      <Route path="/login" element={currentUser ? <Navigate to="/" replace /> : <Login />} />
      <Route 
        path="/" 
        element={
          <ProtectedRoute>
            <AppLayout>
              <Dashboard />
            </AppLayout>
          </ProtectedRoute>
        } 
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
        path="/profiles" 
        element={
          <ProtectedRoute>
            <AppLayout>
              <Profiles />
            </AppLayout>
          </ProtectedRoute>
        } 
      />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}
