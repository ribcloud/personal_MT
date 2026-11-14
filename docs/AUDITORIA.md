# Auditoria e plano de melhoria — Finanças MT

**Data:** 2026-11-14  
**Alvo:** `finanças-mt.zip` (454 KB, 39 ficheiros, projeto React/Vite/TypeScript)  
**Âmbito:** análise estática do código, servidor, dependências e configuração. Não foi contactado o Firebase nem executado o servidor com credenciais.

## 1. Veredito: o ZIP é malicioso?

**Não.** Não há sinais de malware:

- Todo o código é TypeScript/TSX legível; não há obfuscação, `eval`, `new Function`, `document.write` nem payload codificado.
- Os únicos destinos de rede são o projeto Firebase do próprio app e os endpoints `/api/send-otp` e `/api/verify-otp`.
- O `package-lock.json` resolve todos os pacotes para `registry.npmjs.org`, com hashes de integridade; não há registries alternativos, tarballs remotos nem scripts de instalação no projeto raiz.
- Não há exfiltração de dados, persistência, mineração, dropper ou kit de phishing.

**Mas o projeto não estava seguro para publicar.** Havia uma credencial SMTP real, XSS armazenado, falhas de integridade de dados e uma falsa sensação de segurança no PIN.

> **Ação urgente:** a versão original continha uma palavra-passe de aplicação SMTP do Gmail em `server.ts`. Ela deve ser **revogada agora** na conta Google, mesmo que o ZIP só tenha ficado em Downloads. O código atual já não a contém.

## 2. Achados principais

| # | Severidade | Achado | Estado |
|---|---|---|---|
| 1 | Crítica | Credencial SMTP do Gmail em texto simples no `server.ts` | Corrigido no código; **revogar a credencial** |
| 2 | Alta | `dist/server.cjs.map` e o bundle do servidor eram servidos publicamente | Corrigido: servidor em `dist-server/`, sem source maps |
| 3 | Alta | XSS armazenado via `nickname` em `innerHTML` no relatório da Sidebar | Corrigido: modal React + CSV real |
| 4 | Alta | “Offline-first” falso: cache local sempre vazio e erros engolidos | Corrigido: cache local + merge + transações |
| 5 | Alta | Escritas de coleção inteira (`set`) causavam perda de dados em concorrência | Mitigado: `runTransaction` por coleção |
| 6 | Alta | PIN e “admin” eram apenas UI; `3121` forçado no código | Corrigido o hardcode; isolamento real continua pendente |
| 7 | Alta | Todos os perfis viam todos os dados e PINs | **Pendente** (decisão de produto) |
| 8 | Alta | OTP sem autenticação, e-mail fixo, `Math.random`, sem rate limit | Corrigido: ID token, hash, cooldown, tentativas, e-mail verificado |
| 9 | Média | Reset total da conta sem confirmação forte | Corrigido: confirmação por texto `APAGAR` |
| 10 | Média | `npm audit`: 19 vulnerabilidades (2 críticas) | Corrigido: `0` vulnerabilidades de produção |
| 11 | Média | TypeScript sem `strict` e sem tipos React | Corrigido: `strict` + `@types/react` |
| 12 | Média | Build monolítico de 1,13 MB | Melhorado: rotas lazy; entrada ~650 kB, Login ~3 kB |
| 13 | Baixa | `max-y-[260px]` inválido, fontes Google sem carregar, textos em inglês | Corrigido |

## 3. O que já foi alterado

### Segurança

- Removida a credencial SMTP; o servidor lê `SMTP_*` do ambiente e devolve 503 se não estiver configurado.
- OTP agora:
  - exige um **ID token Firebase válido** (`Authorization: Bearer ...`);
  - é enviado para o e-mail verificado da conta, não para um endereço fixo;
  - usa `crypto.randomInt` e guarda apenas o **hash SHA-256**;
  - tem cooldown de 1 minuto, máximo de 5 tentativas e expiração de 10 minutos;
  - usa `Map` (elimina o bypass de protótipo com `profileId=toString`).
- Servidor predefinido para produção: só ativa o Vite em `npm run dev`.
- `express.json` limitado a 10 kB e cabeçalhos `nosniff`, `DENY`, `no-referrer`.
- Adicionado `database.rules.json` com regras por `auth.uid`.
- `vercel.json` deixou de reescrever `/api/*` para `index.html` e ganhou cabeçalhos de segurança.

### Dados e integridade

- `src/lib/api.ts` agora:
  - grava cache local por `uid`/coleção;
  - faz merge last-write-wins com `updatedAt`;
  - usa `runTransaction` em vez de ler-e-substituir a coleção inteira;
  - limpa a cache no reset;
  - usa `crypto.randomUUID()` quando disponível.
- Dashboard passa a calcular ganhos/gastos **do mês atual** (antes somava tudo e rotulava como “mês”).
- Variações percentuais dos KPIs são calculadas contra o mês anterior, em vez de valores fixos (12,5%, 5,3%, 28,2%).
- Contagem de dívidas pendentes é real.
- Relatório da Sidebar exporta um **CSV** com resumo, despesas, receitas e dívidas.

### UX e código

- PIN passou de `prompt()` para modal com campo mascarado.
- Troca de perfil em `Profiles` passa a atualizar o `AuthContext` (antes só mudava o localStorage).
- Removida a lógica que apagava perfis “João/Admin” automaticamente e forçava `pin: "3121"`.
- Perfil inicial neutro (“Administrador”), sem PIN conhecido.
- Logout limpa o perfil ativo.
- Login traduzido para português; `lang="pt"` e título corretos.
- Rotas com `React.lazy` + `Suspense`.
- `ErrorBoundary` global com mensagem em português e botão de recarregar.
- `max-y` corrigido para `max-h`; import de fontes movido para o topo do CSS.
- TypeScript `strict` ativo, com `@types/react`/`@types/react-dom`.
- Dependências não usadas removidas (`@google/genai`, `motion`, `autoprefixer`, `clsx`, `tailwind-merge`).
- Dependências de segurança atualizadas; `npm audit --omit=dev` = **0**.

## 4. O que falta (por prioridade)

### P1 — Isolamento por perfil

Hoje cada registo tem `profileId`, mas as páginas leem a coleção inteira. Qualquer perfil vê as finanças e o PIN dos outros. Há duas arquiteturas possíveis:

1. **Recomendado:** uma conta Firebase por pessoa (`auth.uid`), com regras `auth.uid === $uid`. Perfis passam a ser contas, não etiquetas.
2. **Conta partilhada:** manter `users/{uid}/profiles/{profileId}/...` e autorizar com custom claims/Cloud Functions. Um filtro no cliente **não** é segurança.

**Precisa de decisão do utilizador antes de avançar.**

### P1 — PIN real

O PIN continua a ser comparado no browser e guardado em texto simples no perfil. Para privacidade real:

- usar Firebase Auth por pessoa; ou
- verificar o PIN no servidor e emitir um token/claim de sessão;
- guardar apenas `salt + hash` (Argon2id/scrypt), nunca o PIN;
- limitar tentativas e expirar a sessão.

### P1 — Atomicidade financeira

Mover saldo + criar transação + atualizar dívida/objetivo são escritas separadas. O ideal é uma Cloud Function com idempotência e validação no servidor. Alternativa intermédia: transações por carteira e um registo de auditoria.

### P1 — OTP em produção

O estado OTP é em memória. Num deploy com várias instâncias, usar Redis/Firestore. No Vercel estático os endpoints `/api/*` não existem; o fluxo OTP precisa de um servidor Node ou funções serverless persistentes.

### P2 — Qualidade

- Testes unitários (Vitest) para cálculos, merge, recorrências e dívidas.
- Testes E2E (Playwright) para login, criar transação, transferir, reset.
- Estados de erro e “retry” por página (o `ErrorBoundary` global já existe).
- Estado “pendente de sincronização” por registo e botão de retry.
- Validação de formulários (valores negativos, datas, duplicados).
- Acessibilidade: labels, foco no modal, `aria-*`, contraste.
- i18n consistente (ainda há textos em inglês).
- Backups/export periódicos e registo de auditoria.

## 5. Novas soluções sugeridas

1. **PWA offline real** com IndexedDB, fila de operações e indicador de sincronização.
2. **Importação de extratos** CSV/OFX e conciliação automática.
3. **Lançamento automático de recorrências** com regra de vencimento e notificação.
4. **Alertas de orçamento** (80%/100%) e previsão de fim de mês.
5. **Estratégias de dívida** (bola de neve vs. avalanche) com simulação.
6. **Projeção de objetivos** (“faltam X meses a este ritmo”).
7. **Relatórios por período, categoria, carteira e perfil**, com exportação CSV/PDF.
8. **Audit log** de alterações financeiras (quem, quando, antes/depois).
9. **Backup/restauro** do JSON da conta.
10. **CI/CD** com typecheck, build, audit e testes; Dependabot/Renovate.
11. **Monitorização de erros** (Sentry) e métricas de sincronização.
12. **App Check** no Firebase para reduzir abuso da API pública.

## 6. Verificação feita

```bash
npx tsc --noEmit          # 0 erros (strict)
npm run build             # OK; cliente + servidor separados
npm audit --omit=dev      # 0 vulnerabilidades
```

O servidor de produção foi iniciado sem credenciais e respondeu `200` em `/`; os endpoints OTP devolvem erro controlado quando não configurados.

## 7. Próxima decisão

Para continuar, é necessário escolher o modelo de perfis:

- **A) Contas separadas por pessoa** (mais seguro, recomendado).
- **B) Conta familiar partilhada** com dados por perfil e autorização no servidor.
- **C) Manter como está por agora** e focar em testes/UX.

Enquanto não houver decisão, as melhorias seguras (testes, validação, sync status, acessibilidade, relatórios) podem avançar sem quebrar o modelo atual.
