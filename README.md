# Finanças MT

Aplicação web de gestão financeira pessoal em **React 19 + Vite + TypeScript + Firebase Auth + Realtime Database**, pensada para sincronizar com a app Android e usar **Meticais (MZN)**.

> **Aviso de segurança importante:** a versão original deste projeto (o ZIP `finanças-mt.zip`) continha uma palavra-passe de aplicação SMTP do Gmail em texto simples no `server.ts`. Essa credencial deve ser **revogada imediatamente** na conta Google. O código atual já não contém SMTP nem OTP: a autenticação e os e-mails de recuperação são geridos pelo Firebase Auth.

## Modelo de contas

Cada pessoa usa a **sua própria conta Firebase** (e-mail + palavra-passe). Os dados ficam em `users/{uid}/...` e as regras do Realtime Database impedem que uma conta leia ou escreva os dados de outra.

- Não existe “perfil familiar” com PIN local.
- Não existe troca de perfil dentro da mesma sessão.
- O login é a fronteira de segurança.
- A app Android deve iniciar sessão com a conta de cada pessoa para ver os respetivos dados.

Dados antigos de uma conta partilhada continuam nessa conta. A página **Minha Conta** deteta os perfis antigos e permite exportar os registos de cada titular; o ficheiro é depois importado na conta nova dessa pessoa. Registos sem titular aparecem em **Geral** e devem ser importados uma única vez.

## Funcionalidades

- Dashboard com ganhos, gastos, saldo, dívidas, orçamentos e objetivos.
- Despesas e receitas com carteiras, categorias e transferências entre carteiras.
- Dívidas com pagamentos parciais.
- Objetivos de poupança.
- Orçamentos por categoria.
- Transações recorrentes com lançamento manual.
- Sincronização offline-first via log de operações append-only em `users/{uid}/ops/{opId}` (ver `docs/SYNC.md`): escrita local imediata em IndexedDB, fila de envio e merge determinístico entre dispositivos, sem sobrescrever coleções inteiras.
- Indicador de estado `Offline / A sincronizar / Sincronizado` e PWA com service worker para abrir sem rede.
- Painel flutuante de avisos de segurança (modo desenvolvimento) com checklist do que falta endurecer antes de produção (`src/lib/security-audit.ts`).
- Exportação de relatório em CSV.
- Backup/importação dos dados da conta em JSON.
- Exportação do histórico antigo por titular (quando existem perfis legados).
- Criação de conta, recuperação de palavra-passe, verificação de e-mail e alteração do nome de exibição.

## Android

App nativa em `android/` (Kotlin + Compose + Room + Firebase Auth/RTDB) com o mesmo
modelo de operações offline-first, atualização in-app via GitHub Releases e build
assinado no GitHub Actions. Ver `docs/ANDROID.md` e `docs/SYNC.md`.

## Stack

| Camada | Tecnologia |
|---|---|
| UI | React 19, React Router 7, Tailwind CSS 4, Lucide, Recharts |
| Build | Vite 6, esbuild, TypeScript 5.8 |
| Servidor | Express 4 (apenas serving do build e Vite em desenvolvimento) |
| Dados/Auth | Firebase Auth + Realtime Database |

## Arranque local

Pré-requisitos: Node.js 22.12+ e npm 10+.

```bash
npm ci --ignore-scripts
cp .env.example .env.local
# preencher as variáveis VITE_FIREBASE_* se usar outro projeto Firebase
npm run dev
```

A app fica em `http://localhost:3000`.

### Firebase Console

Antes de criar contas, confirme no console do Firebase:

1. **Authentication → Sign-in method → Email/Password**: ativado.
2. **Authentication → Settings → Authorized domains**: adicionar `localhost` e o domínio de produção.
3. **Realtime Database → Rules**: publicar o conteúdo de `database.rules.json`.
4. Opcional: personalizar os modelos de e-mail de verificação/recuperação em português.

Sem o provedor Email/Password ativo, o registo devolve `auth/operation-not-allowed`.

### Variáveis de ambiente

As variáveis `VITE_FIREBASE_*` são incorporadas no bundle do browser (a configuração web do Firebase é pública por design). As restantes ficam apenas no servidor.

```bash
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_DATABASE_URL=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=

PORT=3000
HOST=0.0.0.0
```

> **Nunca** faça commit de `.env`, `.env.local` ou de palavras-passe. O `.gitignore` já bloqueia `.env*` (exceto `.env.example`).

## Scripts

| Comando | Descrição |
|---|---|
| `npm run dev` | Servidor Express + Vite em modo desenvolvimento |
| `npm run build` | Build do cliente (`dist/`) e do servidor (`dist-server/`) |
| `npm test` | Testes unitários dos helpers de dados |
| `npm start` | Servidor de produção (`dist-server/server.cjs`) |
| `npm run preview` | Igual a `npm start` |
| `npm run lint` | Verificação TypeScript (`tsc --noEmit`) |
| `npm run clean` | Remove `dist/`, `dist-server/` e `server.js` |

O build do servidor fica **fora** de `dist/`, para nunca ser servido como ficheiro estático. Não são gerados source maps de produção.

## Segurança do Firebase

O ficheiro `database.rules.json` contém as regras mínimas: cada utilizador autenticado só pode ler/escrever `users/{uid}`. Aplique-as no projeto Firebase:

```bash
firebase deploy --only database
```

Confirme também no console do Firebase:

- Realtime Database → Rules: sem acesso público (`".read": false` na raiz).
- Authentication → só os provedores pretendidos (Email/Password).
- App Check ativo, se possível.
- Backups/export periódicos.

Sem regras bem configuradas, a configuração web pública do Firebase permite que qualquer pessoa tente ler a base de dados. As regras são a verdadeira fronteira de segurança; filtrar no cliente não é segurança.

## Modelo de dados

```text
users/{uid}/
  expenses/          # despesas
  incomes/           # receitas
  wallets/           # carteiras
  debts/             # dívidas
  goals/             # objetivos
  recurrents/        # recorrências
  budgets/           # orçamentos por categoria
  remote_commands/   # comandos de ingestão de texto (Android)
  profiles/          # LEGADO: já não é lido pela app web
```

Cada registo usa `id`, `updatedAt`, `isDeleted` e `profileId` para soft delete e merge last-write-wins. Nas novas contas, `profileId` é o `uid` da conta. As escritas de coleção usam `runTransaction` para reduzir perda de dados em concorrência.

O nó `profiles/` de contas antigas pode conter PINs em texto simples; a app web já não o lê nem o exporta. Pode ser removido manualmente depois de confirmar que não é necessário para a app Android.

## Limitações conhecidas / próximos passos

1. **Migração de dados antigos:** a conta antiga permite exportar por titular, mas não há divisão automática de carteiras/registos sem titular. Reveja os dados “Geral” antes de os importar; para casos complexos, use um script de migração dedicado.
2. **Operações financeiras multi-passo:** mover saldo + criar transação + atualizar dívida/objetivo não é atómico. O ideal é uma Cloud Function com idempotência.
3. **Testes:** existem testes unitários dos helpers de dados (`npm test`). Faltam testes de integração/UI e Playwright para login/transações.
4. **Acessibilidade/i18n:** ainda há textos em inglês e componentes sem labels/aria completos.
5. **Android:** a app Android tem de acompanhar o modelo de uma conta por pessoa; o esquema em `users/{uid}` mantém-se compatível.
6. **E-mails do Firebase:** os modelos padrão podem estar em inglês até serem personalizados no console.

## Estrutura

```text
src/
  components/    # UI, Sidebar, CategorySelect, ErrorBoundary
  contexts/      # AuthContext (sessão + conta)
  layouts/       # AppLayout
  lib/           # firebase.ts, api.ts (cache + sync + backup)
  pages/         # Dashboard, Transactions, Debts, Goals, Budgets, Recurrents, Account, Login
  types/         # tipos do domínio
server.ts        # Express: serving do build + Vite em desenvolvimento
database.rules.json
vercel.json      # rewrite de SPA + cabeçalhos de segurança
```

## Deploy

- **Frontend estático (Vercel/Netlify):** `npm run build` e publicar `dist/`. O `vercel.json` já faz o rewrite da SPA. Como não há endpoints `/api/*`, o modelo de contas e o backup funcionam integralmente.
- **Servidor Node (Render/Railway/Fly.io/VPS):** `npm ci --ignore-scripts && npm run build && npm start`, com `PORT`/`HOST` configurados. O servidor serve `dist/`.

## Licença

Projeto privado. Ajuste a licença conforme a sua preferência antes de distribuir.
