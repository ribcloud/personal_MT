# Finanças MT

Aplicação web de gestão financeira familiar em **React 19 + Vite + TypeScript + Firebase Auth + Realtime Database**, pensada para sincronizar com a app Android e usar **Meticais (MZN)**.

> A credencial SMTP antiga foi revogada pelo titular. O login usa Firebase Auth. Novas palavras-passe exigem pelo menos 6 caracteres. O projeto Firebase de staging também aplica esse mínimo.

## Modelo de família

Na Web e no Android, escolha **Criar família** para abrir um espaço independente e entrar como administrador. Os nomes de utilizador são únicos no projeto. A sessão lê `userIndex/{uid}.familyId`. A família original continua em `families/principal` e o marcador `system/family` é legado, apenas para leitura.

- O administrador cria/apaga perfis, atribui nome de utilizador e palavra-passe (login por username; o Firebase Auth usa um e-mail sintético `username@familia.financasmt.app`) e define a visibilidade de cada perfil (toda a família ou apenas perfis selecionados).
- Os membros entram com as credenciais criadas pelo administrador. Se perderem o acesso, o administrador pode reemitir as credenciais do mesmo perfil, mantendo o histórico.
- Perfis inativos ou apagados perdem o acesso; o histórico de um perfil apagado continua atribuído a esse perfil e visível para o administrador.
- Cada transação é atribuída ao perfil que a registou. Um membro só pode editar/apagar as **suas próprias** transações durante **1 hora**. Transferências entre carteiras podem ser criadas por todos, mas **só o administrador** as pode editar ou apagar.
- Todos os membros podem criar/pagar/editar dívidas, objetivos, orçamentos e recorrências, e fazer transferências/depósitos.
- Só o administrador cria ou apaga carteiras.
- O dashboard consolida a família e permite filtrar por perfil, dentro dos perfis que aquele utilizador pode ver.

Os dados ficam em `families/{familyId}/{meta,members,profiles,visibility,configOps,ops}` e `userIndex/{uid}`; as regras em `database.rules.json` aplicam a visibilidade e o modelo append-only. O nó legado `users/{uid}` (PINs antigos) fica bloqueado e não é migrado.

## Funcionalidades

- Dashboard consolidado da família com filtro por perfil visível, ganhos, gastos, saldo, dívidas, orçamentos e objetivos.
- Despesas e receitas com carteiras, categorias, atribuição de perfil e restrições de edição (autoria + 1 hora; transferências só admin).
- Transferências entre carteiras e depósitos.
- Dívidas com pagamentos parciais, objetivos de poupança, orçamentos por categoria e transações recorrentes com lançamento manual.
- Sincronização offline-first via log de operações append-only em `families/{familyId}/{configOps,ops/{actorProfileId}}/{opId}` (ver `docs/SYNC.md`): escrita local imediata em IndexedDB com scope por família/perfil, fila de envio, listeners filtrados pela visibilidade e merge determinístico entre dispositivos.
- Indicador de estado `Offline / A sincronizar / Sincronizado` e PWA com service worker para abrir sem rede.
- O painel técnico de segurança só aparece no servidor de desenvolvimento. As versões distribuídas incluem as proteções descritas em [Segurança](docs/SEGURANCA.md).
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

O ficheiro `database.rules.json` contém as regras do modelo familiar: criação atómica por família, leitura de `families/{familyId}/*` filtrada por membro ativo e visibilidade, escrita append-only em `configOps` (só admin) e `ops/{actorProfileId}` (só o próprio ator), e `userIndex` criado pelo próprio no registo ou gerido pelo administrador da mesma família. O nó legado `users/{uid}` fica sem acesso. Para validar a sintaxe no staging sem publicar, use o primeiro comando. Depois da publicação autorizada no staging, use o segundo com a CLI Firebase autenticada e disponível no PATH. O teste cria três famílias temporárias e remove os registos que criou.

```bash
firebase deploy --config firebase.staging.json --project financas-mt-staging --only database --dry-run
node tests/staging.mjs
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

families/{familyId}/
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

## Ambiente de staging

O projeto de testes é `financas-mt-staging`. Use apenas contas e dados fictícios.
A configuração local fica fora do Git. O registo das aplicações no Firebase
não publica regras nem disponibiliza a aplicação aos utilizadores.

### Web

Guarde os sete campos da configuração Web do Firebase em `.env.staging.local`
na raiz, usando os nomes `VITE_FIREBASE_*` de `src/lib/firebase.ts`.
Execute `npm run build:staging` para gerar `build/web-staging`.
Para desenvolvimento use `npx vite --mode staging --port 5180 --strictPort`
num perfil de navegador separado para isolar os dados locais.
O modo staging valida o projeto antes de iniciar. Os comandos habituais
de desenvolvimento e produção continuam a usar a configuração habitual.

### Android

Crie `android/.env.staging.local` a partir da configuração da aplicação
`mz.ribcloud.financasmt.staging`. Use uma linha por campo no formato
`CHAVE=valor`, sem aspas. Os campos são `FIREBASE_API_KEY`, `FIREBASE_APP_ID`,
`FIREBASE_DATABASE_URL`, `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`
e `FIREBASE_GCM_SENDER_ID`. Use o ID Android e o número do projeto como sender ID.
Com o ficheiro presente, execute `gradle -p android :app:assembleStaging`.
A variante de teste usa a assinatura de debug e instala-se separadamente.

## Recuperação e administração

Em Conta, o administrador da família pode indicar um e-mail pessoal. O Firebase envia uma confirmação e só muda o login depois da validação. A partir daí, entre com o e-mail e a palavra-passe existente. Para recuperar a senha, introduza o endereço confirmado na entrada e escolha **Esqueci a palavra-passe**. O vínculo à família mantém o mesmo UID. Um administrador que ainda não registou um endereço real não recebe mensagens pelo identificador sintético.

O painel Web em `/super` usa uma sessão em memória. Para atribuir acesso, associe o UID de uma conta dedicada ao seu e-mail verificado em `platform/operators/{uid}` com privilégios de servidor. Remova essa entrada para revogar. Nunca guarde senhas nesse caminho. O painel só consulta o índice de contas, nomes das famílias e suspensões. Os bloqueios em `platform/holds` controlam o acesso à base de dados, sem apagar registos nem remover ficheiros já descarregados em dispositivos offline.

No Android, a opção **Bloquear capturas de ecrã neste dispositivo** fica em Conta. A preferência inicial permite capturas.
