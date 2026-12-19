import { useMemo, useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  DEV_SECURITY_NOTICES,
  countSevereFindings,
  getSecurityFindings,
  type SecurityFinding,
  type SecuritySeverity,
} from '../lib/security-audit';

const SEVERITY_LABEL: Record<SecuritySeverity, string> = {
  high: 'Crítico',
  medium: 'Atenção',
  low: 'Baixo',
  info: 'Info',
};

const SEVERITY_CLASS: Record<SecuritySeverity, string> = {
  high: 'bg-error/15 text-error-text border-error/40',
  medium: 'bg-warning/15 text-warning-text border-warning/40',
  low: 'bg-info/15 text-info-text border-info/40',
  info: 'bg-surface-variant text-text-muted border-border-subtle',
};

export function SecurityNotice() {
  const { currentUser } = useAuth();
  const [open, setOpen] = useState(false);

  const findings = useMemo<SecurityFinding[]>(
    () => getSecurityFindings(),
    [currentUser?.uid]
  );
  const counts = countSevereFindings(findings);

  if (!DEV_SECURITY_NOTICES) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col items-end gap-2 print:hidden">
      {open && (
        <section
          aria-label="Avisos de segurança"
          className="w-[min(92vw,390px)] max-h-[72vh] overflow-y-auto rounded-2xl border border-border-subtle bg-surface shadow-2xl"
        >
          <header className="sticky top-0 flex items-start justify-between gap-3 border-b border-border-subtle bg-surface p-4">
            <div>
              <h2 className="flex items-center gap-2 font-display text-sm font-bold text-text-primary">
                <ShieldAlert className="w-4 h-4 text-warning-text" />
                Segurança — modo desenvolvimento
              </h2>
              <p className="mt-1 text-[11px] leading-relaxed text-text-muted">
                Checklist para quando este projeto passar a produção. {counts.high} crítico(s),{' '}
                {counts.medium} atenção.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1.5 text-text-muted transition-colors hover:bg-surface-variant hover:text-text-primary"
              aria-label="Fechar avisos de segurança"
            >
              <X className="w-4 h-4" />
            </button>
          </header>

          <ul className="divide-y divide-border-subtle">
            {findings.map((finding) => (
              <li key={finding.id} className="p-4">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${SEVERITY_CLASS[finding.severity]}`}
                  >
                    {SEVERITY_LABEL[finding.severity]}
                  </span>
                  <h3 className="text-xs font-semibold text-text-primary">{finding.title}</h3>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-text-muted">{finding.detail}</p>
                <p className="mt-2 text-[11px] leading-relaxed text-text-secondary">
                  <span className="font-semibold text-accent">Para produção: </span>
                  {finding.productionAction}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={`Avisos de segurança: ${counts.high} críticos, ${counts.medium} atenção`}
        title="Avisos de segurança (modo desenvolvimento)"
        className="flex items-center gap-2 rounded-full border border-border-subtle bg-surface px-3.5 py-2 text-xs font-semibold text-text-primary shadow-xl transition-colors hover:border-warning/60"
      >
        <ShieldAlert className="w-4 h-4 text-warning-text" />
        <span className="hidden sm:inline">Segurança</span>
        {counts.high > 0 ? (
          <span className="rounded-full bg-error px-1.5 py-0.5 text-[10px] font-bold text-white">
            {counts.high} crítico{counts.high > 1 ? 's' : ''}
          </span>
        ) : (
          <span className="rounded-full bg-surface-variant px-1.5 py-0.5 text-[10px] font-bold text-text-muted">
            {counts.total}
          </span>
        )}
      </button>
    </div>
  );
}
