// Development reminders only. Server-side controls are verified separately.
export type SecuritySeverity = 'high' | 'medium' | 'low' | 'info';

export interface SecurityFinding {
  id: string;
  severity: SecuritySeverity;
  title: string;
  detail: string;
  productionAction: string;
}

export const DEV_SECURITY_NOTICES = import.meta.env.DEV;

export function getSecurityFindings(
  context: { usingFallbackFirebaseConfig?: boolean } = {}
): SecurityFinding[] {
  const items: SecurityFinding[] = [];
  if (context.usingFallbackFirebaseConfig ?? !import.meta.env.VITE_FIREBASE_API_KEY) {
    items.push({
      id: 'fallback',
      severity: 'high',
      title: 'Configuração de produção',
      detail: 'A aplicação está a usar a configuração Firebase predefinida.',
      productionAction: 'Desenvolva com um projeto separado e dados fictícios.',
    });
  }
  if (!import.meta.env.VITE_APP_CHECK_SITE_KEY) {
    items.push({
      id: 'app-check',
      severity: 'medium',
      title: 'App Check sem chave Web',
      detail: 'Não foi configurada uma chave do reCAPTCHA Enterprise para esta compilação.',
      productionAction: 'Verifique a atestação de cada cliente antes de exigir tokens no Firebase.',
    });
  }
  items.push({
    id: 'isolation',
    severity: 'info',
    title: 'Isolamento de famílias',
    detail: 'O navegador não consegue certificar as regras instaladas no servidor.',
    productionAction: 'Execute a suíte de staging e compare as regras com a versão a publicar.',
  });
  return items;
}

export function countSevereFindings(findings: SecurityFinding[]) {
  return {
    high: findings.filter(f => f.severity === 'high').length,
    medium: findings.filter(f => f.severity === 'medium').length,
    total: findings.length,
  };
}
