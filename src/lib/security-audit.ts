// Development-mode security checklist. The project is intentionally in
// "personal / open" mode: the notice stays visible in the corner so nothing
// insecure is forgotten when the app is hardened for real production use.

export type SecuritySeverity = 'high' | 'medium' | 'low' | 'info';

export interface SecurityFinding {
  id: string;
  severity: SecuritySeverity;
  title: string;
  detail: string;
  productionAction: string;
}

export const DEV_SECURITY_NOTICES = true;

const SEVERITY_ORDER: Record<SecuritySeverity, number> = {
  high: 0,
  medium: 1,
  low: 2,
  info: 3,
};

export function getSecurityFindings(
  context: { emailVerified?: boolean; usingFallbackFirebaseConfig?: boolean } = {}
): SecurityFinding[] {
  const usingFallback =
    context.usingFallbackFirebaseConfig ?? !import.meta.env.VITE_FIREBASE_API_KEY;

  const findings: SecurityFinding[] = [
    {
      id: 'smtp-legacy-secret',
      severity: 'high',
      title: 'Credencial SMTP antiga exposta',
      detail:
        'A versão original (ribcloud/personal_MT) tinha uma palavra-passe de aplicação Gmail em texto simples no server.ts. O código atual já não usa SMTP, mas a credencial continua exposta no histórico público do GitHub.',
      productionAction:
        'Revogar a palavra-passe de aplicação em myaccount.google.com/apppasswords e confirmar que nenhuma chave real está em .env, no Git ou em bundles.',
    },
    {
      id: 'rtdb-rules',
      severity: 'high',
      title: 'Regras do Realtime Database não verificadas',
      detail:
        'O cliente não consegue confirmar se as regras publicadas no Firebase impedem leitura/escrita de outros utilizadores. O database.rules.json (ops write-once por auth.uid) só protege depois de publicado no Console; em modo de teste os dados ficam abertos.',
      productionAction:
        'Publicar database.rules.json em Firebase Console > Realtime Database > Rules e testar no Rules Playground (conta A não pode ler users/{uidB}).',
    },
    {
      id: 'firebase-fallback-project',
      severity: 'medium',
      title: usingFallback
        ? 'Projeto Firebase de desenvolvimento em uso'
        : 'Projeto Firebase configurado por variáveis de ambiente',
      detail: usingFallback
        ? 'src/lib/firebase.ts usa o fallback embutido (projeto personalfineceapp) porque VITE_FIREBASE_* não estão definidas. É o projeto antigo, partilhado com dados legados.'
        : 'As variáveis VITE_FIREBASE_* apontam para um projeto próprio. Confirmar que Auth e regras desse projeto estão configurados.',
      productionAction:
        'Criar um projeto Firebase só para produção, definir VITE_FIREBASE_* no alojamento e importar os dados.',
    },
    {
      id: 'no-app-check',
      severity: 'medium',
      title: 'App Check não ativado',
      detail:
        'A API key web do Firebase é pública por design; sem App Check pode ser usada fora da app/site.',
      productionAction:
        'Ativar App Check (reCAPTCHA Enterprise na web, Play Integrity no Android) e restringir a API key no Google Cloud Console.',
    },
    {
      id: 'legacy-pins',
      severity: 'medium',
      title: 'PINs legados em texto simples',
      detail:
        'Contas antigas podem ainda ter o nó users/{uid}/profiles com PINs em texto simples e perfis hardcoded (ex.: PIN 3121). O novo modelo ignora-os e os backups excluem-nos, mas o nó pode continuar na base de dados.',
      productionAction:
        'Apagar users/{uid}/profiles e confirmar que não restam perfis/PINs em texto simples.',
    },
    {
      id: 'firebase-web-key',
      severity: 'low',
      title: 'Configuração Firebase web no bundle',
      detail:
        'apiKey, authDomain e databaseURL ficam visíveis no JavaScript. Isso é normal no Firebase web; a segurança depende das regras e do App Check.',
      productionAction:
        'Restringir a API key por domínios autorizados e por package/SHA-1 no Android.',
    },
    {
      id: 'offline-local-data',
      severity: 'low',
      title: 'Dados offline sem cifra',
      detail:
        'As operações e a projeção ficam guardadas em IndexedDB/localStorage sem cifra. Num dispositivo partilhado, qualquer pessoa com acesso ao browser pode lê-las.',
      productionAction:
        'Usar bloqueio do dispositivo/conta, limpar dados em dispositivos partilhados e, no Android, armazenamento cifrado.',
    },
    {
      id: 'dev-mode-notice',
      severity: 'info',
      title: 'Avisos de segurança em modo desenvolvimento',
      detail:
        'Este painel existe de propósito: o projeto está em modo pessoal e as credenciais/regras podem ficar expostas. O aviso permanece visível até os pontos acima serem resolvidos.',
      productionAction:
        'Depois de resolver os pontos acima, definir DEV_SECURITY_NOTICES = false em src/lib/security-audit.ts.',
    },
  ];

  if (context.emailVerified === false) {
    findings.push({
      id: 'email-not-verified',
      severity: 'medium',
      title: 'E-mail da conta por verificar',
      detail: 'A conta autenticada ainda não confirmou o endereço de e-mail.',
      productionAction: 'Abrir Minha Conta e enviar/confirmar o e-mail de verificação.',
    });
  }

  return findings
    .map((finding, index) => ({ finding, index }))
    .sort(
      (a, b) =>
        SEVERITY_ORDER[a.finding.severity] - SEVERITY_ORDER[b.finding.severity] ||
        a.index - b.index
    )
    .map(({ finding }) => finding);
}

export function countSevereFindings(findings: SecurityFinding[]): {
  high: number;
  medium: number;
  total: number;
} {
  return {
    high: findings.filter((finding) => finding.severity === 'high').length,
    medium: findings.filter((finding) => finding.severity === 'medium').length,
    total: findings.length,
  };
}
