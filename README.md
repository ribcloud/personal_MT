# Finanças MT

Aplicação web de gestão financeira familiar em **React 19 + Vite + TypeScript + Firebase Auth + Realtime Database**, pensada para sincronizar com a app Android e usar **Meticais (MZN)**.

> **Aviso de segurança importante:** a versão original deste projeto (o ZIP `finanças-mt.zip`) continha uma palavra-passe de aplicação SMTP do Gmail em texto simples no `server.ts`. Essa credencial deve ser **revogada imediatamente** na conta Google. O código atual já não contém SMTP nem OTP: a autenticação e os e-mails de recuperação são geridos pelo Firebase Auth.

## Modelo de família

Existe **um espaço familiar partilhado** (`families/principal`) gerido por um administrador:

- O administrador cria/apaga perfis, atribui nome de utilizador e palavra-passe (login por username; o Firebase Auth usa um e-mail sintético `username@familia.financasmt.app`) e define a visibilidade de cada perfil (toda a família ou apenas perfis selecionados).
- Os membros entram com as credenciais criadas pelo administrador. Não há registo público nem recuperação por e-mail; se um membro perder o acesso, o administrador reemite novas credenciais para o mesmo perfil (mantendo o histórico).
- Perfis inativos ou apagados perdem o acesso; o histórico de um perfil apagado continua atribuído a esse perfil e visível para o administrador.
- Cada transação é atribuída ao perfil que a registou. Um membro só pode editar/apagar as **suas próprias** transações durante **1 hora**. Transferências entre carteiras podem ser criadas por todos, mas **só o administrador** as pode editar ou apagar.
- Todos os membros podem criar/pagar/editar dívidas, objetivos, orçamentos e recorrências, e fazer transferências/depósitos.
- Só o administrador cria ou apaga carteiras.
- O dashboard consolida a família e permite filtrar por perfil, dentro dos perfis que aquele utilizador pode ver.

Os dados ficam em `families/principal/{meta,members,profiles,visibility,configOps,ops}` e `userIndex/{uid}`; as regras em `database.rules.json` aplicam a visibilidade e o modelo append-only. O nó legado `users/{uid}` (PINs antigos) fica bloqueado e não é migrado.

## Funcionalidades

- Dashboard consolidado da família com filtro por perfil visível, ganhos, gastos, saldo, dívidas, orçamentos e objetivos.
- Despesas e receitas com carteiras, categorias, atribuição de perfil e restrições de edição (autoria + 1 hora; transferências só admin).
- Transferências entre carteiras e depósitos.
- Dívidas com pagamentos parciais, objetivos de poupança, orçamentos por categoria e transações recorrentes com lançamento manual.
- Sincronização offline-first via log de operações append-only em `families/principal/{configOps,ops/{actorProfileId}}/{opId}` (ver `docs/SYNC.md`): escrita local imediata em IndexedDB com scope por família/perfil, fila de envio, listeners filtrados pela visibilidade e merge determinístico entre dispositivos.
- Indicador de estado `Offline / A sincronizar / Sincronizado` e PWA com service worker para abrir sem rede.
- Painel flutuante de avisos de segurança (modo desenvolvimento) com checklist do que falta endurecer antes de produção (`src/lib/security-audit.ts`).
- Exportação de relatório em CSV.
- Backup JSON: exportação dos dados visíveis para qualquer membro; importação e reset apenas para o administrador.
- Página **Conta e Família**: gestão de perfis/credenciais/visibilidade (admin) e resumo do próprio acesso (membros).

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

O ficheiro `database.rules.json` contém as regras do modelo familiar: bootstrap único de `system/family`, leitura de `families/principal/*` filtrada por membro ativo e visibilidade, escrita append-only em `configOps` (só admin) e `ops/{actorProfileId}` (só o próprio ator), e `userIndex` gerido pelo admin. O nó legado `users/{uid}` fica sem acesso. Publique-as no projeto Firebase:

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
system/family = { familyId: 'principal', adminUid, createdAt }
userIndex/{uid} = { familyId, profileId, role, active, username, createdAt }

families/principal/
  meta = { name, adminUid, createdAt }
  members/{uid} = { profileId, role, active, username, createdAt, updatedAt? }
  profiles/{profileId} = { name, username, role, active, deleted, createdAt, updatedAt? }
  visibility/{profileId} = { mode: 'all' | 'restricted', profileIds?: { [id]: true }, updatedAt }
  configOps/{opId} = op de administrador (wallet.create, wallet.delete, system.reset)
  ops/{adminProfileId}/{opId} = snapshot.merge (importação admin, visível conforme a visibilidade)
  ops/{actorProfileId}/{opId} = op de membro
```

O estado da UI é sempre a projeção determinística das ops visíveis (`src/lib/ops.ts`). Cada op tem `opId`, `deviceId`, `lamport`, `clientTs`, `schemaVersion`, `type`, `payload`, `source`, `actorProfileId` e `actorRole`; as regras RTDB validam estes campos e bloqueiam reescritas (`!data.exists()`). O nó legado `users/{uid}` (PINs em texto simples) continua na base de dados mas está bloqueado pelas regras e não é lido nem exportado.

## Limitações conhecidas / próximos passos

1. **Dados antigos:** não são migrados; o nó legado `users/{uid}` fica bloqueado e pode ser apagado na consola do Firebase.
2. **Operações financeiras multi-passo:** mover saldo + criar transação + atualizar dívida/objetivo não é atómico. O ideal é uma Cloud Function com idempotência.
3. **Janela de 1 hora:** a autoria e o limite de 1 hora nas transações são garantidos na projeção e na API/UI; as regras RTDB garantem o ator, o papel, o tipo de op, write-once e visibilidade (não conseguem inspecionar o estado projetado de entidades arbitrárias).
4. **Testes:** existem testes unitários (`npm test`). Faltam testes de integração/UI e Playwright para login/transações.
5. **Acessibilidade/i18n:** ainda há textos em inglês e componentes sem labels/aria completos.
6. **Android:** a app Android mantém o modelo antigo até à aprovação da web; depois é portada para o modelo familiar e recebe atualização in-app (v1.1.0+).
7. **E-mails do Firebase:** os modelos padrão podem estar em inglês até serem personalizados no console.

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
- **Hostinger (personal-mt.store):**
  1. hPanel → **Websites** → **Add Website** → **Push your code, we host it** (Web App). Ligar o GitHub `ribcloud/personal_MT`, branch `main`.
  2. Preset **Vite/React**: build command `npm run build`, output directory `dist` (site estático; não é preciso entry file Node). Ativar auto-deploy no push para `main`.
  3. Associar o domínio `personal-mt.store` (e `www.personal-mt.store`) ao site e ativar o SSL grátis.
  4. Firebase Console → Authentication → Settings → **Authorized domains**: adicionar `personal-mt.store` e `www.personal-mt.store`.
  5. Os dados existentes **não são migrados**: continuam no projeto Firebase `personalfineceapp` (Auth + Realtime Database). O build usa a configuração pública desse projeto; o Android continua a usar o mesmo backend.
  6. O ficheiro `public/.htaccess` (copiado para `dist/`) faz o rewrite da SPA, cabeçalhos de segurança e cache (sem cache para `index.html`/`sw.js`).
  - Alternativa manual: `npm run build` e enviar o conteúdo de `dist/` para `public_html` via File Manager/FTP.
- **Servidor Node (Render/Railway/Fly.io/VPS):** `npm ci --ignore-scripts && npm run build && npm start`, com `PORT`/`HOST` configurados. O servidor serve `dist/`.

## Licença

Projeto privado. Ajuste a licença conforme a sua preferência antes de distribuir.
