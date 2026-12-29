import React, { useState } from 'react';
import { SaveFeedbackProvider } from '../components/SaveFeedback';
import { Sidebar } from '../components/Sidebar';
import { SyncIndicator } from '../components/SyncIndicator';
import { ThemeToggle } from '../components/ThemeToggle';
import { Menu } from 'lucide-react';

export function AppLayout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-background text-text-base">
      {/* Sidebar with state controls */}
      <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />

      {/* Main Content Viewport */}
      <div className="min-w-0 flex-1 flex flex-col min-h-screen w-full">
        {/* Mobile Navbar Header */}
        <header className="flex md:hidden items-center justify-between p-4 bg-nav-bg border-b border-nav-border sticky top-0 z-40">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-nav-logo-bg rounded-lg">
              <svg className="w-4 h-4 text-nav-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <rect x="2" y="5" width="20" height="14" rx="2" ry="2" />
                <line x1="2" y1="10" x2="22" y2="10" />
              </svg>
            </div>
            <span className="font-display font-bold text-base text-nav-logo tracking-wide">
              Finanças <span className="text-nav-accent">MT</span>
            </span>
          </div>
          
          <div className="flex items-center gap-2">
            <SyncIndicator />
            <ThemeToggle compact />
            <button 
              onClick={() => setIsSidebarOpen(true)}
              className="p-2 hover:bg-nav-hover-bg rounded-lg text-nav-icon transition-colors"
              title="Abrir Menu"
            >
              <Menu className="w-5 h-5 text-nav-text" />
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-x-hidden overflow-y-auto w-full">
          <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
            <div className="hidden md:flex justify-end mb-2">
              <SyncIndicator />
            </div>
            <SaveFeedbackProvider>
              <div className="app-view">{children}</div>
            </SaveFeedbackProvider>
          </div>
        </main>
      </div>
    </div>
  );
}
