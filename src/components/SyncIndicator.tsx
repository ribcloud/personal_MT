import { useEffect, useState } from 'react';
import { CheckCircle2, CloudOff, RefreshCw } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { subscribeSyncStatus, type SyncStatus } from '../lib/api';

function formatTime(timestamp: number | null): string | null {
  if (!timestamp) return null;
  try {
    return new Date(timestamp).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return null;
  }
}

export function SyncIndicator() {
  const { currentUser } = useAuth();
  const [status, setStatus] = useState<SyncStatus | null>(null);

  useEffect(() => {
    if (!currentUser) {
      setStatus(null);
      return;
    }
    return subscribeSyncStatus(currentUser.uid, setStatus);
  }, [currentUser]);

  if (!status) return null;

  const pendingLabel = status.pending === 1 ? '1 por enviar' : `${status.pending} por enviar`;
  const lastSync = formatTime(status.lastSyncAt);

  if (!status.online) {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-warning/30 bg-warning/10 px-2.5 py-1 text-[11px] font-semibold text-warning-text"
        role="status"
        title="Sem ligação. As alterações ficam guardadas neste dispositivo e são enviadas quando a internet voltar."
      >
        <CloudOff className="w-3.5 h-3.5" />
        Offline{status.pending > 0 ? ` · ${pendingLabel}` : ''}
      </span>
    );
  }

  if (status.pending > 0 || status.syncing) {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-info/30 bg-info/10 px-2.5 py-1 text-[11px] font-semibold text-info-text"
        role="status"
        title="A enviar operações guardadas localmente para o servidor."
      >
        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
        A sincronizar{status.pending > 0 ? ` · ${pendingLabel}` : '…'}
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-success/25 bg-success/10 px-2.5 py-1 text-[11px] font-semibold text-success-text"
      role="status"
      title={lastSync ? `Última sincronização às ${lastSync}` : 'Tudo sincronizado'}
    >
      <CheckCircle2 className="w-3.5 h-3.5" />
      Sincronizado
    </span>
  );
}
