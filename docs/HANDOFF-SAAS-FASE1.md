# Handoff — Finanças MT → SaaS multi-família (Fase 1)

Documento de passagem para outro agente (Codex/ChatGPT) continuar o projeto sem contexto anterior. Escrito em 28/12/2026. Lê-o por inteiro antes de tocar no código.

## 1. Resumo executivo

- **Produto:** Finanças MT — gestão financeira familiar em MZN, web (React 19 + Vite + TypeScript + Firebase Auth/RTDB) e Android nativo (Kotlin + Compose + Room + Firebase Auth/RTDB), offline-first com log de operações append-only.
- **Repositório:** `github.com/ribcloud/personal_MT` (SSH `git@github.com:ribcloud/personal_MT.git`), branch `main` em produção, release Android mais recente `android-v1.5.9` (versionCode 10509).
- **Web em produção:** `https://personal-mt.vercel.app` (Vercel) e preparação concluída para `https://personal-mt.store` na Hostinger (site estático `dist/`, sem backend próprio; dados continuam no Firebase).
- **Backend de produção:** Firebase project `personalfineceapp`, RTDB `https://personalfineceapp-default-rtdb.europe-west1.firebasedatabase.app`. A família real (`Família Ribeiro`) vive em `families/principal`. **Dados reais — não tocar, não apagar, não usar em testes.**
- **Tarefa atual:** iniciar a **Fase 1 do SaaS multi-família** no Firebase, na branch `saas-multitenant` (criada a partir de `main` em `1a2f1ba`, ainda sem alterações). Objetivo: deixar de ter `FAMILY_ID = "principal"` fixo, permitir que várias famílias coexistam isoladas no mesmo projeto Firebase, com registo/onboarding público de novas famílias, mantendo `principal` e todos os dados atuais intactos e compatíveis com o Android 1.5.9 já instalado.
- **Ambiente de ensaio escolhido pelo utilizador:** **projeto Firebase de staging separado** (opção 1), além dos testes locais com Firebase Emulator. O utilizador vai criar o projeto staging; o agente deve preparar o código para apontar para staging via configuração e validar com o Emulator enquanto o projeto não existir.

## 2. O que já está feito (não refazer)

- Identidade visual v2 (Terracota `#932C17`, Verde Botânico `#1D6A51`, Azul Oceano `#005869`, superfícies `#FFF8F6`/`#FFF0EE`, dark `#1B110E`), tipografia Space Grotesk, temas Claro/Escuro/Clássico (Mais → Tema).
- Web: dívidas `owe`/`owed` + `money`/`product`, carteiras obrigatórias em dinheiro, orçamentos por categoria normalizada/perfil/mês sem duplicados, recorrentes com pendentes/confirmação/adiar/ignorar/`autoLaunch` idempotente, gráfico Semanal/Mensal acumulado desde o início dos registos (Anual mantém fluxo mensal), data editável em gastos/ganhos.
- Android 1.5.9: paridade com a web acima, campo de data com calendário Material (`DateField` em `ui/components/Common.kt`), correções de navegação/teclado, atualização in-app via GitHub Releases.
- Hostinger: `public/.htaccess` (rewrite SPA, segurança, cache), instruções no `README.md`; build estático sem env vars (usa config pública de produção por omissão).
- Último estado validado: web 48 testes + `tsc --noEmit` + `npm run build` OK; Android 30 testes + `assembleRelease` OK; CI verde.

## 3. Escopo da Fase 1 (SaaS multi-tenant no Firebase)

O que **entra** na Fase 1:

1. **`familyId` dinâmico** em web, Android e regras RTDB. A sessão resolve o `familyId` a partir de `userIndex/{uid}`; `families/{familyId}/...` passa a funcionar para qualquer família. `principal` continua a ser um `familyId` válido (o da produção).
2. **Onboarding público “Criar família”** na web e no Android: cria a conta Firebase Auth (login por username, e-mail sintético global `{username}@familia.financasmt.app`), cria a família com `familyId` novo (UUID), perfil admin, membership e `userIndex`. O login deixa de depender de `familyExists()`/`system/family`; a página de login mostra sempre login + opção “Criar família”.
3. **Regras RTDB multi-família** (`database.rules.json`): isolamento total entre famílias; leitura/escrita em `families/{familyId}/...` apenas para membros ativos dessa família (admin vs membro, visibilidade de ops); `userIndex` só pelo próprio (onboarding) ou admin da mesma família; bootstrap de família nova permitido apenas para o criador autenticado; `system/family` legado mantido apenas para leitura/compatibilidade.
4. **Adaptação de toda a gestão de perfis/credenciais/visibilidade** (web `family-service.ts` + Android `AuthRepository.kt`) para derivar o `familyId` da sessão em vez de constante.
5. **Configuração de staging** para web e Android sem alterar produção (web via `VITE_FIREBASE_*`; Android via BuildConfig/properties e variante `staging` instalável lado a lado com a app de produção).
6. **Testes**: unitários existentes atualizados + testes de regras/isolamento com Firebase Emulator (Auth + RTDB) cobrindo duas famílias A e B; build web e Android verdes.
7. **Documentação**: atualizar `README.md`, `docs/SYNC.md`, `docs/ANDROID.md` para o modelo multi-família.

O que **não entra** na Fase 1 (fases seguintes, não começar sem pedido):

- Cobrança/subscrições (Stripe/Paddle/Cloud Functions), planos, quotas, painel SaaS, termos/privacidade, emails transacionais, App Check/rate limits, migração para MySQL/Postgres/VPS.
- Publicação em produção (merge para `main`, deploy de regras em `personalfineceapp`, release Android, deploy Hostinger) — só com aprovação explícita do utilizador no fim.

## 4. Decisões e restrições obrigatórias

- **Não tocar em produção:** não fazer writes/reads de teste no projeto `personalfineceapp`; não publicar regras nem fazer deploy enquanto não estiver validado no Emulator e, se possível, em staging. Produção real: família `Família Ribeiro` em `families/principal`, admin + membro Lu; não criar/apagar dados reais.
- **Compatibilidade retroativa:** o Android 1.5.9 já instalado (e a web atual) continuam a usar `families/principal` e `system/family`. As regras novas têm de continuar a aceitar exatamente o modelo atual para `principal` (mesmos campos, mesmos paths, mesmas ops). `system/family = { familyId: 'principal', adminUid, createdAt }` fica intocado.
- **Sem migração de dados:** dados atuais ficam onde estão. `principal` não pode ser recriado/sobrescrito (`!data.exists()`).
- **Usernames:** o e-mail sintético `{username}@familia.financasmt.app` já é global no Firebase Auth, por isso usernames são globalmente únicos sem índice extra. Não é necessário criar `usernames/{username}` para login; se quiseres suportar login por username→família no futuro, isso é Fase 2. Nota: `validateUsername` normaliza para minúsculas e o login usa sempre esse domínio.
- **IDs de perfil desacoplados do uid:** manter `profiles/{profileId}` ↔ `members/{uid}`; credenciais reemitidas criam novo uid e reapontam o mesmo `profileId`. Todas as operações admin (criar perfil, desativar, apagar soft, reemitir, alterar credenciais do admin) têm de continuar a funcionar com `familyId` dinâmico.
- **Privacidade/visibilidade:** admin vê todos os perfis da sua família; membro vê os seus + perfis autorizados em `visibility/{profileId}`; membros de famílias diferentes nunca se veem.
- **Offline-first:** não mudar o contrato de ops (`docs/SYNC.md`); `SyncManager.kt` e `src/lib/sync.ts` já são parametrizados por `session.familyId` — reutilizar. O scope local é `${familyId}::${profileId}`.
- **Idioma:** UI e mensagens em pt-BR/pt-PT (o projeto usa português europeu/angolano; manter o estilo das mensagens existentes). Documentação e commits em português.
- **Código:** mínimo de comentários, sem boilerplate, sem refatorar o que não foi pedido, manter padrões e nomes existentes.
- **Segredos:** nunca colocar passwords, keystore ou `.env` no Git. A config web do Firebase é pública por design, mas usar variáveis `VITE_FIREBASE_*` para staging. O keystore Android e passwords estão fora do repo (ver secção 10).

## 5. Mapa do código relevante

### Web (`src/`)

| Ficheiro | O que faz hoje | O que mudar |
|---|---|---|
| `lib/family-utils.ts` | `FAMILY_ID = 'principal'` (linha 51), `USERNAME_DOMAIN`, validações, helpers puros de perfis/visibilidade | Remover ou esvaziar o uso de `FAMILY_ID`; helpers puros para gerar/validar `familyId` e para o modelo de sessão multi-família |
| `lib/family-service.ts` | `familyExists()`, `bootstrapFamily()`, `signInWithUsername()`, `createFamilyProfile()`, `renameFamilyProfile()`, `setFamilyProfileActive()`, `deleteFamilyProfile()`, `reissueFamilyCredentials()`, `updateAdminCredentials()`, `updateFamilyVisibility()`, `listFamilyProfiles()` — tudo com `families/${FAMILY_ID}` | Todas as funções admin/leitura devem obter `familyId` do `userIndex/{auth.currentUser.uid}` (helper interno, ex.: `currentMembership()` que devolve `{ uid, familyId, profileId, role }` e valida `role === 'admin'` nas operações admin). `bootstrapFamily` → `createFamily` público com `familyId = generateUUID()`; escrever `families/{familyId}` e `userIndex/{uid}` (ver regras na secção 6). `familyExists()` deixa de ser gate de login |
| `contexts/AuthContext.tsx` | Lê `userIndex/{uid}`; linha 148 rejeita `raw.familyId !== FAMILY_ID`; depois carrega `families/${familyId}/profiles`, `/meta`, `/visibility/{profileId}`; chama `setSyncSession({ uid, familyId, profileId, role, allowedActorProfileIds })` | Aceitar qualquer `familyId` string não vazia; validar formato; manter todo o resto. `denyAccess` se `userIndex` inativo/inexistente |
| `pages/Login.tsx` | `familyExists()` decide entre modo `setup` (primeiro admin) e `login` | Mostrar sempre login + botão “Criar família” (signup). Remover dependência de `system/family`; chamar `createFamily` |
| `pages/Account.tsx` | Linha ~224 ouve `families/${FAMILY_ID}/visibility` | Usar `familyId` de `useAuth()` |
| `lib/security-audit.ts` | Texto do checklist menciona `families/principal` (linha ~45) | Texto genérico multi-família |
| `lib/sync.ts` | Já usa `session.familyId` em paths, listeners e scope local | Sem alterações de lógica; confirmar que nada assume `principal` |
| `lib/api.ts` | Camada de comandos/backup; usa o runtime de sync com `familyId` da sessão | Verificar se há paths hardcoded; backup/import por família |
| `lib/firebase.ts` | Config pública de produção com fallback hardcoded; `VITE_FIREBASE_*` só se definidas no build | Já suporta staging via env; não mudar defaults de produção |

### Android (`android/app/src/main/java/mz/ribcloud/financasmt/`)

| Ficheiro | O que faz hoje | O que mudar |
|---|---|---|
| `data/family/FamilyModels.kt` | `const val FAMILY_ID = "principal"` (linha 5), parsing de perfis/visibilidade, validações | Remover a constante ou mantê-la só para compatibilidade/legado; helpers de `familyId` |
| `data/auth/AuthRepository.kt` | `familyExists()`, `signIn()`, `bootstrapFamily()`, `createFamilyProfile()`, `renameFamilyProfile()`, `setFamilyProfileActive()`, `deleteFamilyProfile()`, `reissueFamilyCredentials()`, `updateAdminCredentials()`, `setProfileVisibility()` — ~30 usos de `families/$FAMILY_ID` | Obter `familyId` de `userIndex/{uid}` (helper privado) em todas as operações; `bootstrapFamily` → criação pública de família com UUID; `familyExists()` deixa de ser gate |
| `ui/AppViewModel.kt` | Linha ~171 rejeita `familyId != FAMILY_ID`; linha ~207 `getReference("families").child(FAMILY_ID)`; watchers de profiles/meta/visibility; `SyncManager.setSession(...)` com `familyId` dinâmico | Aceitar qualquer `familyId`; usar `indexFamilyId` no watcher; manter chamadas a `AuthRepository` coerentes. Métodos `bootstrapFamily`, `signIn`, etc. (linhas ~350–510) |
| `ui/screens/LoginScreen.kt` | Fluxo de `familyExists()` → setup/login | Sempre login + opção “Criar família” |
| `ui/screens/MoreScreen.kt` | Texto do checklist menciona `families/principal` (linha ~179); listener de visibility com `FAMILY_ID` (linha ~236) | Usar `session.familyId` e texto genérico |
| `data/sync/SyncManager.kt` | Já usa `s.familyId` em todos os paths e no scope Room | Sem mudanças de lógica; confirmar |
| `app/build.gradle.kts` | Config Firebase fixa em `buildConfigField` (linhas ~31–38): projeto `personalfineceapp`, `applicationId = "mz.ribcloud.financasmt"` | Adicionar suporte a staging sem alterar defaults de produção (ver secção 7) |
| `ui/components/Common.kt` | `DateField` com calendário Material (v1.5.9) | Não mexer |

### Regras e docs

- `database.rules.json` — modelo single-family hardcoded em `families/principal` e `system/family` (ver estrutura completa abaixo).
- `docs/SYNC.md` — contrato de ops e modelo familiar (ainda descreve família única).
- `docs/ANDROID.md` — arquitetura Android, releases, secrets.
- `README.md` — modelo de família single-family, deploy Hostinger/Vercel.

### Modelo de dados atual (produção)

```text
system/family = { familyId: 'principal', adminUid, createdAt }
userIndex/{uid} = { familyId, profileId, role: 'admin'|'member', active, username, createdAt }

families/{familyId}/
  meta = { name, adminUid, createdAt }
  members/{uid} = { profileId, role, active, username, createdAt, updatedAt? }
  profiles/{profileId} = { name, username, role, active, deleted, createdAt, updatedAt?, deletedAt? }
  visibility/{profileId} = { mode: 'all'|'restricted', profileIds?: { [id]: true }, updatedAt }
  configOps/{opId} = op admin (wallet.create, wallet.delete, system.reset)
  ops/{actorProfileId}/{opId} = op de membro (ou snapshot.merge do admin)
```

### Regras RTDB atuais (resumo do que `database.rules.json` valida)

- Raiz `.read: false`, `.write: false`.
- `system/family`: leitura pública; escrita só com `!data.exists()` e `familyId === 'principal'` e `adminUid === auth.uid`.
- `userIndex/{uid}`: leitura pelo próprio ou admin de `families/principal/members/{auth.uid}`; escrita pelo admin ativo de `principal`; valida `familyId === 'principal'`, `profileId` string, `active` boolean, `role` admin|member.
- `families/principal`: escrita inicial só se `!data.exists()` e `system/family/adminUid === auth.uid`; `meta` leitura membro ativo / escrita admin; `members` leitura admin / escrita admin / leitura própria; `profiles` leitura membro ativo / escrita admin; `visibility/{profileId}` leitura admin ou próprio perfil / escrita admin; `configOps` leitura membro ativo / escrita admin, write-once exceto delete de `snapshot.merge`, valida campos da op + `actorProfileId === member.profileId` + `actorRole === member.role` + tipos permitidos (`wallet.create`, `wallet.delete`, `system.reset`); `ops/{actorProfileId}` leitura membro ativo e (admin OU próprio ator OU perfil não apagado e visibilidade permite); `ops/{actorProfileId}/{opId}` escrita membro ativo, ator = member.profileId, write-once, valida campos, `actorRole` = member.role, tipos de membro + `snapshot.merge` só admin.

## 6. Desenho alvo das regras RTDB (proposta a validar no Emulator)

**Importante:** confirmar com testes no Emulator como o RTDB avalia `root`/`data` em `update()` multi-path (pré-escrita vs pós-escrita). Se `root` for sempre pré-escrita, usar escritas em 2 passos no onboarding (ex.: criar `families/{familyId}` primeiro, depois `userIndex/{uid}`) e na criação de membros (criar profile/member/visibility primeiro, depois `userIndex`), ou desenhar regras que não dependam de dados criados na mesma operação.

Estrutura sugerida (wildcards `$familyId`):

```json
{
  "rules": {
    ".read": false,
    ".write": false,
    "system": {
      "family": {
        ".read": true,
        ".write": "auth != null && !data.exists()",
        ".validate": "newData.hasChildren(['familyId','adminUid','createdAt']) && newData.child('familyId').val() === 'principal' && newData.child('adminUid').val() === auth.uid && newData.child('createdAt').isNumber()"
      }
    },
    "userIndex": {
      "$uid": {
        ".read": "auth != null && (auth.uid === $uid || (data.exists() && root.child('families').child(data.child('familyId').val()).child('members').child(auth.uid).child('role').val() === 'admin' && root.child('families').child(data.child('familyId').val()).child('members').child(auth.uid).child('active').val() === true))",
        ".write": "...", 
        ".validate": "newData.hasChildren(['familyId','profileId','role','active']) && newData.child('familyId').isString() && newData.child('familyId').val().length >= 8 && newData.child('profileId').isString() && newData.child('active').isBoolean() && (newData.child('role').val() === 'admin' || newData.child('role').val() === 'member')"
      }
    },
    "families": {
      "$familyId": {
        ".write": "auth != null && !data.exists() && $familyId.length >= 8 && $familyId.matches(/^[a-zA-Z0-9_-]+$/) && newData.child('meta').child('adminUid').val() === auth.uid && newData.child('members').child(auth.uid).child('role').val() === 'admin' && newData.child('members').child(auth.uid).child('active').val() === true && ...",
        "meta": {
          ".read": "auth != null && root.child('families/$familyId/members').child(auth.uid).child('active').val() === true",
          ".write": "auth != null && root.child('families/$familyId/members').child(auth.uid).child('role').val() === 'admin' && root.child('families/$familyId/members').child(auth.uid).child('active').val() === true"
        },
        "members": { "...": "idem atual, mas com $familyId" },
        "profiles": { "...": "idem" },
        "visibility": { "...": "idem" },
        "configOps": { "...": "idem, validando contra members/{auth.uid}" },
        "ops": { "...": "idem, validando contra members/{auth.uid} e visibility/$familyId/..." }
      }
    }
  }
}
```

Regras de negócio a garantir nas regras e testar:

1. **Bootstrap de família nova:** utilizador autenticado cria `families/{familyId}` apenas se não existir; `familyId` formato válido (ex.: UUID ou `[A-Za-z0-9_-]{8,64}`), nunca `principal` (já existe); `meta.adminUid === auth.uid`; `members/{auth.uid}` com `role: 'admin'`, `active: true`, `profileId` válido; `profiles/{profileId}` com `role: 'admin'`, `active: true`. O criador não pode criar uma família em nome de outro nem injetar membros/perfis extra no bootstrap.
2. **`userIndex`:** leitura pelo próprio ou admin da família referenciada; escrita:
   - onboarding: próprio uid, `!data.exists()` (ou reivindicar), e `newData.familyId` aponta para uma família onde `members/{auth.uid}` existe com `active: true`, `profileId` e `role` iguais aos do `userIndex` (cuidar da ordem de escrita; ver nota acima);
   - admin da família: pode criar `userIndex/{novoUid}` na sua própria família (valida `members/{novoUid}` correspondente na mesma família) e apagar `userIndex/{uid}` de membros da sua família (reemissão/migração de admin);
   - membro comum nunca escreve `userIndex` de outro nem muda o seu `familyId`.
   - **Impedir escalada:** admin de A nunca pode apontar `userIndex` para B, nem alterar `role`/`profileId` para valores que não batem com `members`.
3. **Isolamento:** membro ativo de A não lê nem escreve nada em `families/B` (meta, members, profiles, visibility, configOps, ops); não lê `userIndex` de B; não consegue listar `families`.
4. **Visibilidade de ops:** manter exatamente a regra atual aplicada a `$familyId`: membro ativo lê `ops/{actor}` se admin, ou `actor == próprio profileId`, ou perfil não apagado e `visibility/{viewerProfileId}` permite (`mode === 'all'` ou `profileIds/{actor} === true`).
5. **Escrita de ops:** membro ativo, `actorProfileId` = próprio `member.profileId`, `actorRole` = `member.role`, write-once (`!data.exists()`), tipos permitidos por caminho, `snapshot.merge` só admin; `configOps` só admin.
6. **Perfis desativados/apagados:** membro inativo perde leitura/escrita (via `members/{uid}/active`). O histórico mantém-se para o admin (ver regra atual de ops: admin lê tudo; `profiles/{actor}.deleted` não bloqueia admin).
7. **`system/family`:** manter leitura pública e escrita só se `!data.exists()`; não usar como gate de onboarding. Nunca permitir overwrite em produção.

## 7. Configuração de staging

O utilizador vai criar um segundo projeto Firebase, sugerido `financas-mt-staging`, separado de `personalfineceapp`. Não tens acesso à conta Google; quando existir, o utilizador fornece a config pública web (apiKey, authDomain, databaseURL, projectId, storageBucket, messagingSenderId, appId) e regista a app Android staging.

### Web
- Local: `.env.local` com `VITE_FIREBASE_*` do staging (já suportado em `src/lib/firebase.ts`; não fazer commit).
- Build/deploy staging: passar as `VITE_FIREBASE_*` no ambiente de build (Vercel preview/Hostinger staging/local). Nunca alterar os fallbacks de produção em `src/lib/firebase.ts`.
- Auth do staging: ativar Email/Password; Authorized domains `localhost` + domínio de staging.
- RTDB do staging: criar em `europe-west1`; publicar `database.rules.json` com `firebase deploy --only database --project financas-mt-staging` (o utilizador precisa de fazer login Firebase CLI na máquina dele) ou colar no Console. Testar primeiro no Emulator.

### Android
- Adicionar suporte a config Firebase por Gradle properties/env (com fallback para os valores atuais de produção) em `android/app/build.gradle.kts` — por exemplo ler `FIREBASE_*` de `project.findProperty(...)` ou variáveis de ambiente, mantendo os defaults atuais.
- Criar variante/flavor `staging` (ex.: `applicationIdSuffix = ".staging"`, `versionNameSuffix = "-staging"`, `BuildConfig` do staging) para instalar lado a lado com a app de produção e permitir registar no staging a app Android `mz.ribcloud.financasmt.staging`. Não mudar a assinatura de produção (release de produção continua a usar o keystore atual).
- Alternativa mínima aceitável se o utilizador só quiser testar staging via um APK: flags Gradle `-Pstaging` que trocam os `buildConfigField` e o sufixo do applicationId, sem criar flavors completos. Documentar no `docs/ANDROID.md`.

### Emulator (testes locais, sem conta Google)
- Adicionar `firebase.json` com emuladores `auth` (porta 9099) e `database` (porta 9000) apontando para `database.rules.json`; instalar `firebase-tools` via `npx firebase-tools` (precisa de Java; nesta máquina existe JDK 17 em `~/.local/andtools/jdk`, não está no PATH por omissão: `export JAVA_HOME="$HOME/.local/andtools/jdk" PATH="$JAVA_HOME/bin:$PATH"`).
- Criar testes de regras (ex.: `tests/rules/` com `@firebase/rules-unit-testing` ou script Node com REST + emulador) cobrindo cenários da secção 6 e um teste de isolamento A vs B. Adicionar script npm (ex.: `test:rules`) e, se possível, job no CI (`.github/workflows/ci.yml`) que corra `firebase emulators:exec --only auth,database --project demo-financas-mt "npm run test:rules"`. Usar projeto `demo-*` para não tocar em nada real.
- Validar também, se possível, a compatibilidade das regras novas com o fluxo atual de `principal` (bootstrap legado não deve ser possível de repetir; login/perfis/ops de `principal` continuam a funcionar).

## 8. Plano de implementação sugerido (ordem)

1. **Ler** `docs/SYNC.md`, `database.rules.json`, `src/lib/family-utils.ts`, `src/lib/family-service.ts`, `src/contexts/AuthContext.tsx`, `src/pages/Login.tsx`, `src/pages/Account.tsx`, `src/lib/security-audit.ts`, `android/.../FamilyModels.kt`, `AuthRepository.kt`, `AppViewModel.kt`, `LoginScreen.kt`, `MoreScreen.kt`, `SyncManager.kt`. Confirmar que `sync.ts`/`SyncManager.kt` já usam `session.familyId`.
2. **Preparar infraestrutura de teste:** `firebase.json` (emuladores), testes de regras atuais (baseline) e ferramentas necessárias. Java/Node conforme secção 10.
3. **Desenhar e implementar regras multi-família** em `database.rules.json`; cobrir com testes de Emulator (isolamento A/B, bootstrap, userIndex, visibilidade, write-once, admin/member, perfis apagados). Ajustar a regra conforme o comportamento real de `root`/`newData` no Emulator.
4. **Web — camada de sessão/domínio:** helper de `familyId`, `currentMembership` em `family-service.ts`, `createFamily` substitui `bootstrapFamily`, remover `familyExists` do fluxo de login, atualizar `AuthContext`, `Login.tsx`, `Account.tsx`, `security-audit.ts`, `api.ts` (se necessário), testes unitários (`tests/family-utils.test.ts` e novos).
5. **Android — paridade:** `AuthRepository` com `familyId` dinâmico, `createFamily`/onboarding, `AppViewModel`/`LoginScreen`/`MoreScreen`, testes unitários Kotlin se aplicável (`FamilyModelsTest.kt`), build.
6. **Configuração de staging** web/Android + variante staging instalável lado a lado (secção 7); atualizar `README.md`, `docs/SYNC.md`, `docs/ANDROID.md`.
7. **Validação final:** `npm test`, `npx tsc --noEmit`, `npm run build`; testes de regras no Emulator; `testDebugUnitTest` e `assembleRelease`/staging Android; smoke test manual com Emulator ou staging (criar 2 famílias, login, criar membro, op, verificar isolamento). Não fazer merge para `main`/tags/deploy sem aprovação do utilizador.
8. **Commits** pequenos e descritivos em pt-BR na branch `saas-multitenant`; push para `origin/saas-multitenant`. Reportar ao utilizador o que falta (config staging, etc.).

## 9. Critérios de aceitação da Fase 1

- [ ] Uma família nova consegue ser criada pela UI web e Android (signup público) e o admin entra diretamente na sua família vazia.
- [ ] Famílias existentes (`principal`) continuam a entrar e a funcionar sem alterações de dados; Android 1.5.9 continua compatível com as regras novas.
- [ ] Duas famílias A e B: nenhum membro/admin de A consegue ler ou escrever dados de B (meta, members, profiles, visibility, configOps, ops, userIndex), comprovado por testes de Emulator.
- [ ] Operações admin (criar/renomear/desativar/apagar perfil, reemitir credenciais, alterar credenciais do admin, visibilidade, carteiras, backup/reset) funcionam com `familyId` dinâmico em web e Android.
- [ ] Ops/visibilidade/regras de edição (1h, autoria, transferências só admin), orçamentos e recorrentes mantêm o comportamento atual.
- [ ] `npm test`, `npx tsc --noEmit`, `npm run build` verdes; testes de regras verdes; Android `testDebugUnitTest` e build release/staging verdes.
- [ ] Nenhuma alteração publicada em produção sem aprovação; nenhum segredo no repo; documentação atualizada.

## 10. Comandos, ambiente e segredos

### Web
```bash
cd /mnt/c/Users/User/financas-mt
npm ci --ignore-scripts          # se necessário
npm test                         # 48 testes atuais
npx tsc --noEmit
npm run build                    # dist/ + dist-server/
npm run dev                      # servidor local :3000
```

### Android (nesta máquina WSL)
Não há `java` no PATH por omissão. O JDK/SDK/Gradle locais estão em `~/.local/andtools`:
```bash
export JAVA_HOME="$HOME/.local/andtools/jdk"
export ANDROID_HOME="$HOME/.local/andtools/sdk"
export ANDROID_SDK_ROOT="$HOME/.local/andtools/sdk"
```
Build local: editar temporariamente `android/gradle.properties` para limites de memória (`org.gradle.jvmargs=-Xmx1024m -Dfile.encoding=UTF-8`, `org.gradle.workers.max=1`, `kotlin.daemon.jvmargs=-Xmx1024m`), correr Gradle com `--max-workers=1 --no-daemon`, e restaurar `git checkout -- android/gradle.properties` no fim.
- Testes: `"$HOME/.local/andtools/gradle/bin/gradle" -p android --console=plain -PversionCode=10509 -PversionName=1.5.9 --max-workers=1 testDebugUnitTest --no-daemon`
- Release local (só se necessário): variáveis `ANDROID_KEYSTORE_FILE="/mnt/c/Users/User/financas-mt-keys/financas-mt-release.jks"`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS="financasmt"`, `ANDROID_KEY_PASSWORD` — **pedir ao utilizador**, não estão no repo; o keystore está em `C:\Users\User\financas-mt-keys\`. Em CI, os secrets estão no GitHub (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`). Excluir tasks `lintVital*` no build local se necessário: `-x lintVitalAnalyzeRelease -x lintVitalReportRelease -x lintVitalRelease`.
- Release oficial é tag-driven: `git tag android-vX.Y.Z && git push origin android-vX.Y.Z` (workflow `Android Release` testa, assina, publica GitHub Release + `latest.json`). Não fazer tags na Fase 1 sem aprovação.
- Push SSH: `GIT_SSH_COMMAND="ssh -i $HOME/.ssh/id_ed25519_github -o IdentitiesOnly=yes" git push origin ...`.
- Telemóvel de testes `3cd68149` (M2101K6I, Android 12): ADB em `~/.local/bin/adb`; instalação `adb install -r -d --user 0` / `--user 10`; pode estar desligado do ADB.

### Firebase Emulator
- `npx firebase-tools --version`; precisa de Java 17 (`export JAVA_HOME="$HOME/.local/andtools/jdk" PATH="$JAVA_HOME/bin:$PATH"`).
- `npx firebase-tools emulators:exec --only auth,database --project demo-financas-mt "npm run test:rules"` (após criar `firebase.json` e os testes).

### GitHub / CI
- Workflows: `.github/workflows/ci.yml` (web: testes/typecheck/build), `android-ci.yml` (testes + APK debug), `android-release.yml` (tags `android-v*`).
- Última release: `android-v1.5.9` (versionCode 10509). Próxima versão, se necessário: `1.5.10`/`10510` (ou `1.6.0`/`10600` para a Fase 1).

### Produção (não tocar)
- Firebase project `personalfineceapp`; RTDB `https://personalfineceapp-default-rtdb.europe-west1.firebasedatabase.app`; família `Família Ribeiro` em `families/principal`; admin profileId `e495fa26-be79-47eb-9d7f-1682946b287f`, membro Lu profileId `0ccfa9c8-1d04-4cc3-a4c2-f0d43fc5f35a`.
- Web Vercel `https://personal-mt.vercel.app`; Hostinger `personal-mt.store` (site estático; instruções no README).
- Sem token de admin guardado; não há credenciais de produção no repo.

## 11. O que o Codex não vê e precisa do utilizador

- **Projeto Firebase staging:** criar em console.firebase.google.com (`financas-mt-staging`), ativar Auth Email/Password, criar RTDB em `europe-west1`, registar Web app e Android app staging; fornecer a config pública ao Codex (ou colocar em `.env.local`/secrets do ambiente onde o Codex corre). Publicar as regras de staging só depois de validadas no Emulator.
- **Firebase CLI login** (se for preciso deploy de regras em staging): `npx firebase-tools login`.
- **Keystore Android** e passwords: só se for necessário assinar localmente; em CI já existem secrets. Nunca colar passwords em ficheiros do repo.
- **GitHub access no Codex:** ligar a conta GitHub e dar acesso ao repo `ribcloud/personal_MT`; a branch de trabalho é `saas-multitenant`.
- **Aprovação** antes de merge para `main`, deploy de regras em produção, release Android ou deploy Hostinger.

## 12. Prompt inicial sugerido para colar no Codex

```text
Estás a continuar o projeto Finanças MT (repo GitHub ribcloud/personal_MT, branch saas-multitenant), uma app de finanças familiares web (React/Vite/TS/Firebase) + Android (Kotlin/Compose/Room/Firebase) offline-first.

Lê primeiro docs/HANDOFF-SAAS-FASE1.md (contém todo o contexto, mapa do código, decisões, regras RTDB propostas, plano, critérios de aceitação e comandos), depois docs/HANDOFF-SESSAO-CODEX.md (transcrição legível da conversa anterior com o utilizador, sem chamadas de ferramentas), docs/SYNC.md, database.rules.json e os ficheiros indicados no handoff.

Tarefa: implementar a Fase 1 do SaaS multi-família no Firebase, na branch saas-multitenant:
1. Tornar o familyId dinâmico em web, Android e regras RTDB (userIndex/{uid}.familyId), mantendo families/principal e os dados atuais de produção intactos e compatíveis.
2. Criar onboarding público "Criar família" (web + Android) com signup que cria a família, perfil admin, membership e userIndex.
3. Reescrever database.rules.json para isolamento total entre famílias, com testes no Firebase Emulator (Auth + RTDB) cobrindo duas famílias A/B, bootstrap, userIndex, visibilidade de ops, write-once, admin/member e perfis apagados.
4. Adaptar family-service.ts/AuthRepository.kt/AuthContext/AppViewModel/Login/Account/More para familyId dinâmico; suportar staging web/Android sem alterar produção.
5. Atualizar testes, README.md, docs/SYNC.md e docs/ANDROID.md; manter npm test, tsc --noEmit, npm run build e testes/build Android verdes.

Restrições: não tocar no Firebase de produção (personalfineceapp) nem em dados reais; não fazer merge para main, deploy de regras nem release Android sem aprovação; não colocar segredos no repo; comunicação em português; commits pequenos em pt-BR. Se precisares da config do projeto Firebase staging ou de decisões de produto, pergunta antes de assumir.
```

## 13. Estado final desta passagem

- Branch `saas-multitenant` criada a partir de `main` (`1a2f1ba`) e enviada para `origin/saas-multitenant` com este documento e `docs/HANDOFF-SESSAO-CODEX.md` (transcrição utilizador/assistente da sessão OpenCode, sem ferramentas e com segredos redigidos).
- Worktree limpo; nenhuma alteração de código da Fase 1 feita ainda.
- Cópia do prompt em `C:\Users\User\Desktop\codex-prompt-saas-fase1.md` e guia em `C:\Users\User\Desktop\COMO-PASSAR-CODEX.md`.
