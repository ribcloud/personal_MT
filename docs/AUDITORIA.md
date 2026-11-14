# Auditoria e plano de melhoria — Finanças MT

**Data:** 2026-11-14  
**Alvo:** `finanças-mt.zip` (454 KB, 39 ficheiros, projeto React/Vite/TypeScript)  
**Âmbito:** análise estática do código, servidor, dependências e configuração. Não foi contactado o Firebase nem executado o servidor com credenciais.

## 1. Veredito: o ZIP é malicioso?

**Não.** Não há sinais de malware:

- Todo o código é TypeScript/TSX legível; não há obfuscação, `eval`, `new Function`, `document.write` nem payload codificado.
- Os destinos de rede do projeto original eram o Firebase do próprio app e os endpoints `/api/send-otp` e `/api/verify-otp`.
- O `package-lock.json` resolve todos os pacotes para `registry.npmjs.org`, com hashes de integridade; não há registries alternativos, tarballs remotos nem scripts de instalação no projeto raiz.
- Não há exfiltração de dados, persistência, mineração, dropper ou kit de phishing.

**Mas o projeto não estava seguro para publicar.** Havia uma credencial SMTP real, XSS armazenado, falhas de integridade de dados e uma falsa sensação de segurança no PIN.

> **Ação urgente:** a versão original continha uma palavra-passe de aplicação SMTP do Gmail em `server.ts`. Ela deve ser **revogada agora** na conta Google, mesmo que o ZIP só tenha ficado em Downloads. O código atual já não a contém.

## 2. Achados principais

| # | Severidade | Achado | Estado |
|---|---|---|---|
| 1 | Crítica | Credencial SMTP do Gmail em texto simples no `server.ts` | Corrigido: SMTP/OTP removidos; **revogar a credencial antiga** |
| 2 | Alta | `dist/server.cjs.map` e o bundle do servidor eram servidos publicamente | Corrigido: servidor em `dist-server/`, sem source maps |
| 3 | Alta | XSS armazenado via `nickname` em `innerHTML` no relatório da Sidebar | Corrigido: modal React + CSV real |
| 4 | Alta | “Offline-first” falso: cache local sempre vazio e erros engolidos | Corrigido: cache local + merge + transações |
| 5 | Alta | Escritas de coleção inteira (`set`) causavam perda de dados em concorrência | Mitigado: `runTransaction` por coleção |
| 6 | Alta | PIN e “admin” eram apenas UI; `3121` forçado no código | Corrigido: PIN e perfis locais removidos |
| 7 | Alta | Todos os perfis viam todos os dados e PINs | Corrigido: uma conta Firebase por pessoa + regras `auth.uid` |
| 8 | Alta | OTP sem autenticação, e-mail fixo, `Math.random`, sem rate limit | Corrigido: OTP removido; Firebase Auth trata recuperação |
| 9 | Média | Reset total da conta sem confirmação forte | Corrigido: palavra-passe + texto `APAGAR` |
| 10 | Média | `npm audit`: 19 vulnerabilidades (2 críticas) | Corrigido: `0` vulnerabilidades |
| 11 | Média | TypeScript sem `strict` e sem tipos React | Corrigido: `strict` + `@types/react` |
| 12 | Média | Build monolítico de 1,13 MB | Melhorado: rotas lazy; entrada ~652 kB, Dashboard ~450 kB |
| 13 | Baixa | `max-y-[260px]` inválido, fontes Google sem carregar, textos em inglês | Corrigido |

## 3. O que foi alterado

### Modelo de contas (decisão A)

- Cada pessoa passa a ter a **sua própria conta Firebase** (e-mail + palavra-passe).
- Os dados continuam em `users/{uid}/...`; as regras `auth.uid === $uid` isolam contas.
- Removidos: perfis familiares, troca de perfil, PIN local, modais de PIN, fluxo OTP e recuperação de PIN.
- `activeProfile` passou a ser uma representação da conta autenticada (`id = uid`), mantendo compatibilidade com o código existente.
- A página `Profiles` foi substituída por `Account`:
  - nome de exibição;
  - estado de verificação do e-mail;
  - envio de verificação;
  - recuperação de palavra-passe;
  - logout;
  - exportação/importação JSON;
  - eliminação de dados com palavra-passe + `APAGAR`.
- Login ganhou **criação de conta** e **recuperação de palavra-passe**.

### Segurança

- Credencial SMTP e `nodemailer` removidos por completo.
- Endpoints `/api/send-otp` e `/api/verify-otp` removidos; já não há estado OTP em memória.
- O servidor Express serve apenas o build (ou Vite em desenvolvimento).
- Servidor predefinido para produção: só ativa o Vite em `npm run dev`.
- Cabeçalhos `nosniff`, `DENY`, `no-referrer` e `Permissions-Policy`.
- Adicionado `database.rules.json` com regras por `auth.uid`.
- `vercel.json` simplificado para rewrite de SPA + cabeçalhos de segurança.
- Exportação JSON exclui `profiles` (PINs antigos) e `remote_commands`.

### Dados e integridade

- `src/lib/api.ts`:
  - grava cache local por `uid`/coleção;
  - faz merge last-write-wins com `updatedAt`;
  - usa `runTransaction` em vez de ler-e-substituir a coleção inteira;
  - limpa a cache no reset;
  - usa `crypto.randomUUID()` quando disponível;
  - exporta/importa as coleções financeiras em JSON.
- Dashboard calcula ganhos/gastos **do mês atual** e variações contra o mês anterior.
- Contagem de dívidas pendentes é real.
- Relatório da Sidebar exporta **CSV** com resumo, despesas, receitas e dívidas.

### UX e código

- Login em português, com criação de conta e recuperação de palavra-passe.
- Rotas com `React.lazy` + `Suspense`.
- `ErrorBoundary` global com mensagem em português e botão de recarregar.
- `max-y` corrigido para `max-h`; import de fontes movido para o topo do CSS.
- TypeScript `strict` ativo, com `@types/react`/`@types/react-dom`.
- Dependências não usadas removidas (`@google/genai`, `motion`, `autoprefixer`, `clsx`, `tailwind-merge`, `nodemailer`).
- Dependências de segurança atualizadas; `npm audit` = **0**.

## 4. O que falta (por prioridade)

### P1 — Atomicidade financeira

Mover saldo + criar transação + atualizar dívida/objetivo são escritas separadas. O ideal é uma Cloud Function com idempotência e validação no servidor. Alternativa intermédia: transações por carteira e um registo de auditoria.

### P1 — Migração do histórico

A antiga conta partilhada mantém todos os dados. A app permite exportar/importar JSON e exportar por titular a partir dos perfis legados, mas não decide automaticamente a quem pertencem carteiras ou registos sem `profileId`. Esses casos devem ser revistos manualmente antes da importação.

### P1 — Configuração do Firebase

- Ativar Email/Password em Authentication.
- Adicionar os domínios de produção em Authorized domains.
- Publicar `database.rules.json`.
- Personalizar os e-mails de verificação/recuperação (opcional).

### P2 — Qualidade

- Testes unitários (feito: helpers de dados com `node:test`); expandir para cálculos, recorrências e dívidas.
- Testes E2E (Playwright) para login, criar transação, transferir, reset.
- Estados de erro e “retry” por página (o `ErrorBoundary` global já existe).
- Estado “pendente de sincronização” por registo e botão de retry.
- Validação de formulários (valores negativos, datas, duplicados).
- Acessibilidade: labels, foco no modal, `aria-*`, contraste.
- i18n consistente (ainda há textos em inglês).
- Backups/export periódicos e registo de auditoria.
- App Check no Firebase.

## 5. Novas soluções sugeridas

1. **PWA offline real** com IndexedDB, fila de operações e indicador de sincronização.
2. **Importação de extratos** CSV/OFX e conciliação automática.
3. **Lançamento automático de recorrências** com regra de vencimento e notificação.
4. **Alertas de orçamento** (80%/100%) e previsão de fim de mês.
5. **Estratégias de dívida** (bola de neve vs. avalanche) com simulação.
6. **Projeção de objetivos** (“faltam X meses a este ritmo”).
7. **Relatórios por período, categoria e carteira**, com exportação CSV/PDF.
8. **Audit log** de alterações financeiras (quem, quando, antes/depois).
9. **Backup/restauro** automático do JSON da conta.
10. **CI/CD** com typecheck, build, audit e testes; Dependabot/Renovate.
11. **Monitorização de erros** (Sentry) e métricas de sincronização.
12. **App Check** no Firebase para reduzir abuso da API pública.

## 6. Verificação feita

```bash
npx tsc --noEmit          # 0 erros (strict)
npm test                  # 7 testes unitários
npm run build             # OK; cliente + servidor separados
npm audit                 # 0 vulnerabilidades
```

O servidor de produção foi iniciado e respondeu `200` em `/`. Já não existem endpoints OTP.

## 7. Decisão registada

O modelo escolhido foi **A) contas separadas por pessoa**, implementado nesta versão. As alternativas B (conta familiar partilhada com autorização no servidor) e C (manter o modelo antigo) ficaram de fora.
