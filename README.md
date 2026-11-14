# Finanças MT

Aplicação web de gestão financeira pessoal em **React 19 + Vite + TypeScript + Firebase Realtime Database**, pensada para sincronizar com a app Android e usar **Meticais (MZN)**.

> **Aviso de segurança importante:** a versão original deste projeto (o ZIP `finanças-mt.zip`) continha uma palavra-passe de aplicação SMTP do Gmail em texto simples no `server.ts`. Essa credencial deve ser **revogada imediatamente** na conta Google. O código atual já não a contém: o envio de e-mail passou a usar variáveis de ambiente.

## Funcionalidades

- Dashboard com ganhos, gastos, saldo, dívidas, orçamentos e objetivos.
- Despesas e receitas com carteiras, categorias e transferências entre carteiras.
- Dívidas com pagamentos parciais.
- Objetivos de poupança.
- Orçamentos por categoria.
- Transações recorrentes com lançamento manual.
- Perfis familiares com PIN local.
- Sincronização em tempo real via Firebase RTDB.
- Exportação de relatório em CSV.
- Cache local para escrita offline (sincronização posterior).

## Stack

| Camada | Tecnologia |
|---|---|
| UI | React 19, React Router 7, Tailwind CSS 4, Lucide, Recharts |
| Build | Vite 6, esbuild, TypeScript 5.8 |
| Backend | Express 4 (OTP + serving do build) |
| Dados/Auth | Firebase Auth + Realtime Database |
| E-mail | Nodemailer (SMTP configurável) |

## Arranque local

Pré-requisitos: Node.js 22.12+ e npm 10+.

```bash
npm ci --ignore-scripts
cp .env.example .env.local
# preencher as variáveis necessárias
npm run dev
```

A app fica em `http://localhost:3000`.

### Variáveis de ambiente

As variáveis `VITE_FIREBASE_*` são incorporadas no bundle do browser (a configuração web do Firebase é pública por design). As restantes ficam apenas no servidor.

```bash
# Firebase (opcional; sem elas são usados os valores do projeto atual)
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_DATABASE_URL=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=

# Servidor
PORT=3000
HOST=0.0.0.0

# Necessário para validar o ID token antes de enviar OTP
FIREBASE_WEB_API_KEY=

# SMTP (sem isto, /api/send-otp devolve 503)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
```

> **Nunca** faça commit de `.env`, `.env.local` ou de palavras-passe. O `.gitignore` já bloqueia `.env*` (exceto `.env.example`).

## Scripts

| Comando | Descrição |
|---|---|
| `npm run dev` | Servidor Express + Vite em modo desenvolvimento |
| `npm run build` | Build do cliente (`dist/`) e do servidor (`dist-server/`) |
| `npm start` | Servidor de produção (`dist-server/server.cjs`) |
| `npm run preview` | Igual a `npm start` |
| `npm run lint` | Verificação TypeScript (`tsc --noEmit`) |
| `npm run clean` | Remove `dist/`, `dist-server/` e `server.js` |

O build do servidor fica **fora** de `dist/`, para nunca ser servido como ficheiro estático. Não são gerados source maps de produção.

## Segurança do Firebase

O ficheiro `database.rules.json` contém regras mínimas: cada utilizador autenticado só pode ler/escrever `users/{uid}`. Aplique-as no projeto Firebase:

```bash
firebase deploy --only database
```

Confirme também no console do Firebase:

- Realtime Database → Rules: sem acesso público (`".read": false` na raiz).
- Authentication → só os provedores pretendidos (Email/Password).
- App Check ativo, se possível.
- Backups/export periódicos.

Sem regras bem configuradas, a configuração web pública do Firebase permite que qualquer pessoa tente ler a base de dados. As regras são a verdadeira fronteira de segurança.

## Modelo de dados

```text
users/{uid}/
  profiles/          # perfis familiares (inclui PIN local)
  expenses/          # despesas
  incomes/           # receitas
  wallets/           # carteiras
  debts/             # dívidas
  goals/             # objetivos
  recurrents/        # recorrências
  budgets/           # orçamentos por categoria
  remote_commands/   # comandos de ingestão de texto
```

Cada registo usa `id`, `updatedAt`, `isDeleted` e `profileId` para soft delete e merge last-write-wins. As escritas de coleção usam `runTransaction` para reduzir perda de dados em concorrência.

## Limitações conhecidas / próximos passos

1. **Isolamento por perfil:** os dados são gravados com `profileId`, mas as leituras ainda mostram todos os registos da conta. É necessário filtrar por perfil ou separar os dados por utilizador Firebase.
2. **PIN no cliente:** o PIN é comparado no browser e guardado em texto simples no perfil. Não é uma fronteira de segurança; serve apenas para evitar troca acidental de perfil. Para privacidade real, usar Firebase Auth por pessoa e regras no servidor.
3. **Operações financeiras multi-passo:** mover saldo + criar transação + atualizar dívida/objetivo não é atómico. O ideal é uma Cloud Function com idempotência.
4. **OTP:** os endpoints exigem um ID token Firebase válido, mas o estado é em memória (não serve para várias instâncias). Para produção, usar Redis/Firestore e preferir um provedor de e-mail transacional.
5. **Testes:** não existem testes automatizados. Adicionar Vitest/Testing Library para cálculos e fluxos críticos.
6. **Acessibilidade/i18n:** ainda há textos em inglês e componentes sem labels/aria completos.

## Estrutura

```text
src/
  components/    # UI, Sidebar, CategorySelect
  contexts/      # AuthContext (sessão + perfis)
  layouts/       # AppLayout
  lib/           # firebase.ts, api.ts (cache + sync)
  pages/         # Dashboard, Transactions, Debts, Goals, Budgets, Recurrents, Profiles, Login
  types/         # tipos do domínio
server.ts        # Express: OTP + serving do build
database.rules.json
vercel.json      # rewrites de SPA (apenas frontend estático)
```

## Deploy

- **Frontend estático (Vercel/Netlify):** `npm run build` e publicar `dist/`. O `vercel.json` já faz o rewrite da SPA. Neste cenário os endpoints `/api/*` não existem; o fluxo OTP fica indisponível.
- **Servidor Node (Render/Railway/Fly.io/VPS):** `npm ci --ignore-scripts && npm run build && npm start`, com as variáveis de ambiente configuradas. O servidor serve `dist/` e expõe `/api/*`.

## Licença

Projeto privado. Ajuste a licença conforme a sua preferência antes de distribuir.
