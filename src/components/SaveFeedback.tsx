import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';

const SaveFeedback = createContext<(message: string) => void>(() => {});
export const useSaveFeedback = () => useContext(SaveFeedback);

export function SaveFeedbackProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{ id: number; message: string } | null>(null);
  const show = useCallback((message: string) => {
    setNotice(prev => ({ id: (prev?.id ?? 0) + 1, message }));
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2400);
    return () => window.clearTimeout(timer);
  }, [notice]);

  return (
    <SaveFeedback.Provider value={show}>
      {children}
      <div role="status" className="fixed inset-x-4 bottom-6 z-40 flex justify-center pointer-events-none">
        {notice && (
          <div key={notice.id} className="save-feedback flex items-center gap-2 px-4 py-2.5 bg-surface border border-border-subtle rounded-xl shadow-md text-sm font-medium text-text-primary">
            <Check className="w-4 h-4 shrink-0 text-success-text" strokeWidth={2.5} aria-hidden="true" />
            {notice.message}
          </div>
        )}
      </div>
    </SaveFeedback.Provider>
  );
}
