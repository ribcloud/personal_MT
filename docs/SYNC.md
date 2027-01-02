# Sync offline-first — contrato de operações (web + Android)

Este documento é o contrato do modelo familiar offline-first. A implementação
de referência está em `src/lib/ops.ts`, `src/lib/sync.ts` e
`src/lib/family-utils.ts`; os vetores de teste estão em `tests/ops.test.ts` e
`tests/family-utils.test.ts`.

## 1. Modelo de família

- Cada conta pertence a uma família. O registo cria uma conta Auth e grava numa atualização atómica o índice e a família com UUID, metadados, membro e perfil do administrador. O marcador legado `system/family` permanece apenas para leitura. A família `principal` não requer migração.
- **Perfis desacoplados do Firebase Auth:** `profiles/{profileId}` guarda
  `name`, `username`, `role`, `active`, `deleted`; `members/{uid}` mapeia o uid
  Firebase para `profileId`; `userIndex/{uid}` resolve o login e o estado ativo.
- **Credenciais:** o administrador cria os utilizadores no Firebase Auth com
  e-mail sintético `username@familia.financasmt.app` através de uma app
  secundária temporária (sem perder a sessão de admin). Reemitir credenciais
  cria um novo utilizador Firebase e reaponta o mesmo `profileId` para o novo
  uid; o utilizador antigo fica sem `userIndex` e sem acesso.
- **Visibilidade:** definida pelo administrador em `visibility/{profileId}`:
  `{ mode: 'all' | 'restricted', profileIds: { [otherProfileId]: true } }`.
  O admin vê todos os perfis; cada membro vê sempre os seus registos e os
  perfis autorizados. As regras RTDB aplicam esta visibilidade na leitura de
  `ops/{actorProfileId}`.

## 2. Operações append-only

- **Config/admin:** `families/{familyId}/configOps/{opId}` — `wallet.create`,
  `wallet.delete`, `system.reset`. Legível por todos os membros ativos; só o
  admin escreve.
- **Importação (admin):** `snapshot.merge` é escrito em
  `families/{familyId}/ops/{adminProfileId}/{opId}` (não em `configOps`), para
  respeitar a visibilidade definida pelo admin; as regras só aceitam
  `snapshot.merge` com `actorRole === 'admin'`.
- **Membros:** `families/{familyId}/ops/{actorProfileId}/{opId}` — restantes
  tipos. O caminho tem de corresponder ao `actorProfileId` da sessão.
- **Regras RTDB (`database.rules.json`):** escrita apenas com `!data.exists()`
  (write-once), `actorProfileId`/`actorRole` validados contra
  `members/{auth.uid}`, tipos permitidos por caminho, leitura filtrada por
  visibilidade. O nó legado `users/{uid}` fica bloqueado.
- **Estado da UI** = projeção determinística de todas as ops visíveis
  (`project(ops)`). Saldos (`currentBalance`), `paidAmount` e `currentAmount`
  nunca são sincronizados; são derivados.

### Op

```json
{
  "opId": "uuid",
  "deviceId": "uuid-persistido-no-dispositivo",
  "lamport": 12,
  "clientTs": 1760000000000,
  "schemaVersion": 3,
  "type": "expense.create",
  "payload": {},
  "source": "web",
  "actorProfileId": "uuid-do-perfil",
  "actorRole": "admin"
}
```

Ordenação total: `lamport`, depois `deviceId`, depois `opId`. Ops duplicadas
(retry com o mesmo `opId`) são aplicadas uma única vez. `actorRole` é validado
pelas regras contra o papel real em `members/{auth.uid}/role`.

### Correções financeiras da versão 3

A versão da operação de edição ou anulação determina o comportamento. As
operações antigas continuam a ser interpretadas como antes. É possível
corrigir uma transferência ou prestação criada na versão 2 com uma operação
da versão 3. A aplicação não corrige diferenças históricas automaticamente.

- Ao editar ou anular qualquer lado de uma transferência, o administrador
  atualiza o par inteiro numa só operação. A ligação vem dos dois identificadores
  da operação original. O valor e a data são comuns. A descrição pertence ao
  lado selecionado. As carteiras e a categoria mantêm-se. Se faltar um movimento
  ou uma carteira, a correção fica bloqueada.
- Ao corrigir um pagamento ou recebimento, a diferença de montante ajusta
  `paidAmount` e `isCompleted`. O empréstimo inicial não é movimentado de novo.
  A mesma regra ajusta `currentAmount` nos depósitos para objetivos. A anulação
  subtrai uma única vez o último montante registado. Mantêm-se as regras de
  autoria e prazo de edição.
- Ao confirmar uma recorrência, o painel e a agenda usam o mesmo identificador
  `rec-<id>-<período original>` do lançamento automático. O adiamento altera a
  data de vencimento e mantém o período. Um lançamento extra exige confirmação
  própria e não liquida o vencimento.

Os clientes antigos não interpretam as correções em conjunto. Distribuir a
web e o Android compatíveis na mesma atualização e atualizar os dispositivos
antes de editar movimentos associados. O formato do backup continua na versão 2.

### Lamport

O dispositivo guarda `lamport` local (persistido). Cada op nova usa
`lamport = local + 1`; ao receber uma op remota, `local = max(local, op.lamport)`.
A op de baseline/import usa `lamport = 0` (ou o valor indicado).

## 3. Tipos de operação e payload

| type | payload | efeito na projeção |
|---|---|---|
| `snapshot.merge` | `{ collections: { expenses?: [], incomes?: [], wallets?: [], debts?: [], goals?: [], recurrents?: [], budgets?: [] } }` | Só admin, em `ops/{adminProfileId}`. Upsert de entidades por `id` sem recalcular saldos; origens de transações só são registadas se a op tiver `actorProfileId` |
| `system.reset` | `{ resetAt }` | Limpa todas as coleções e origens; ops anteriores ao reset são descartadas/pruned |
| `wallet.create` | `{ wallet }` | Upsert da carteira (admin) |
| `wallet.delete` | `{ id }` | `isDeleted = true` (admin) |
| `expense.create` / `income.create` | `{ entity }` | Cria a transação (atribuída ao `actorProfileId` da op) e ajusta a carteira: despesa `-amount`, receita `+amount` |
| `expense.update` / `income.update` | `{ id, patch }` | Só aplica se a origem existir, for do mesmo `actorProfileId`, não for transferência e `clientTs - origem.clientTs <= 1h`. Patch limita-se a `description/amount/category/timestamp/walletId` |
| `expense.delete` / `income.delete` | `{ id }` | Mesmas condições de edição; `isDeleted = true` e reverte o efeito na carteira |
| `transfer` | `{ expense, income }` | Cria as duas pernas espelho (`isTransfer: true`, categoria `Transferência`) atribuídas ao autor e ajusta as duas carteiras. Membros não podem editar/apagar; só ops com `actorRole: 'admin'` podem |
| `debt.create` / `debt.update` / `debt.delete` | `{ debt }` / `{ id, patch }` / `{ id }` | Upsert / patch / soft delete (todos os membros) |
| `debt.amortize` | `{ debtId, amount, walletId, expenseId, title, timestamp }` | `paidAmount += amount`; se `walletId`, carteira `-amount` e cria despesa `"Amortização de Dívida: {title}"` atribuída ao autor |
| `goal.create` / `goal.update` / `goal.delete` | `{ goal }` / `{ id, patch }` / `{ id }` | Upsert / patch / soft delete (todos os membros) |
| `goal.deposit` | `{ goalId, amount, walletId, expenseId, title, timestamp }` | `currentAmount += amount`; se `walletId`, carteira `-amount` e cria despesa `"Depósito para Objetivo: {title}"` atribuída ao autor |
| `recurring.create` / `recurring.update` / `recurring.delete` | `{ recurring }` / `{ id, patch }` / `{ id }` | Coleção `recurrents` (todos os membros) |
| `budget.create` / `budget.update` / `budget.delete` | `{ budget }` / `{ id, patch }` / `{ id }` | Coleção `budgets` (todos os membros) |

Regras de atribuição e edição:

- Criações de transações, transferências, dívidas, objetivos, recorrências e
  orçamentos ficam sempre com `profileId = op.actorProfileId` (o cliente não
  escolhe o titular). Em `snapshot.merge`, as entidades mantêm o `profileId` do
  ficheiro.
- Updates não alteram `profileId`, `isTransfer` nem `isDeleted`.
- Transações: o autor só edita/apaga dentro de 1 hora; transferências só podem
  ser editadas/apagadas por ops de administrador (`actorRole === 'admin'`), sem
  limite de tempo.
- Como as regras RTDB não conseguem inspecionar o estado projetado de uma
  entidade arbitrária, o limite de 1 hora e a autoria são garantidos na
  projeção e na camada de API/UI; as regras garantem o caminho do ator,
  `actorRole`, tipos permitidos, write-once e visibilidade.

### Saída de dinheiro emprestado

Em «Devem-me» com dinheiro e carteira, a projeção gera uma saída em
`expenses` com o identificador `loan-out:<id da dívida>`. Só a dívida
debita a carteira. A saída entra no saldo do mês do empréstimo e cada
devolução entra como receita na data de recebimento. A edição e a
eliminação são feitas em Dívidas. Bens e produtos ficam de fora.

### Entrada de dinheiro emprestado

Ao registar «Eu devo» em dinheiro com carteira, a projeção inclui em
`incomes` uma entrada com o identificador `loan-in:<id da dívida>`.
O valor inicial corresponde ao total menos o que já estava pago. Só a
operação da dívida altera a carteira. Cada amortização gera a sua própria
saída e preserva o montante e a data da entrada.

As correções são feitas em Dívidas. A edição ajusta a mesma entrada pela
diferença no crédito da carteira e a eliminação remove a entrada.
Na importação de um backup com essa entrada, a projeção conserva o valor
e a data guardados. Nos ficheiros antigos sem essa entrada, usa o montante
pendente e `updatedAt` da dívida, se houver uma carteira associada.

### Regra de ouro para edições concorrentes

O delta de uma edição é calculado contra a entidade **já projetada** no momento
em que a op é aplicada, não contra valores antigos capturados pelo dispositivo.
Duas edições offline da mesma despesa convergem para a versão da op que fica
por último na ordem total, e o saldo corresponde sempre a essa versão.

```text
base: carteira 1000, despesa E = 100 (carteira 900)
A (lamport 2): E.amount = 150  -> carteira 850
B (lamport 2, deviceId maior): E.amount = 200
  projeção: reverte 150 (+150) e aplica 200 (-200) -> carteira 800
```

## 4. Persistência local e listeners

- A Web usa IndexedDB com os armazéns `ops`, `meta` e `keys`. O conteúdo das operações é cifrado com AES-GCM. Na abertura, os registos antigos são migrados e as novas gravações exigem HTTPS ou localhost com Web Crypto.
- O Android usa Room v3 e Android Keystore. A migração de v2 preserva as operações pendentes. A chave primária combina o âmbito da sessão com o identificador da operação.
- As duas aplicações separam os dados por `familyId::profileId`. Operações com `synced = false` aguardam envio.

Fluxo:
1. Sessão resolvida (`userIndex`, perfil ativo, `profiles`, `meta`,
   `visibility`) → `setSyncSession({ uid, familyId, profileId, role,
   allowedActorProfileIds })`. A UI só monta depois da sessão de sync estar
   aplicada.
2. Comando → op local (`synced = false`, `actorProfileId`, `actorRole`) e
   persistência antes de atualizar a UI (otimista).
3. Online → `set(families/.../path, op)` por ordem de `lamport`; sucesso →
   `synced = true`. Se a regra write-once recusar porque a op já existe, conta
   como sincronizada.
4. Listeners `onChildAdded` em `configOps` e `ops/{actor}` para os atores
   permitidos. Ao mudar a visibilidade, o runtime remove da memória/store as ops
   de atores deixados de autorizar e liga/desliga listeners.
5. `system.reset`: as ops anteriores ao reset são rejeitadas/pruned no ingest e
   removidas do store local; o reset continua a ser uma op append-only.

## 5. Exportar / importar / reset

- **Exportar (qualquer membro):** projeção atual visível sem tombstones,
  `version: 2`. A agenda inclui `walletId`, `startDate`, `autoLaunch`,
  `skippedPeriods` e `rescheduledDates`. As entradas e saídas conservam
  `recurringId` e `periodKey`. Uma cópia antiga sem agenda não permite reconstruir
  automaticamente os campos em falta.
- **Importar (só admin):** uma op `snapshot.merge` em `ops/{adminProfileId}`. IDs iguais
  ficam com os dados importados e `profileId` é reescrito para o perfil do admin.
- **Reset (só admin):** op `system.reset` em `configOps` + limpeza local das
  ops anteriores; perfis e credenciais mantêm-se.

## 6. Checklist de paridade Android (implementado na v1.1.0)

- [x] Login por username → e-mail sintético; registo público de família independente.
- [x] Resolução de sessão por `userIndex` + `members` + `profiles` + `visibility`;
      sign-out e erro de acesso para perfis inativos/apagados.
- [x] Scope Room `${familyId}::${profileId}` e caminhos RTDB
      `families/{familyId}/configOps` e `ops/{actorProfileId}`; `actorProfileId`
      e `actorRole` em todas as ops.
- [x] Projeção com origens de transações: autoria + janela de 1h + bloqueio de
      transferências para membros + exceção admin para transferências.
- [x] Ecrã de administração: criar/renomear/desativar/apagar/reemitir perfis,
      visibilidade por perfil, backup/import/reset.
- [x] Carteiras só editáveis pelo admin; Transações com atribuição de perfil,
      filtro de perfis visíveis e botões editar/apagar condicionados.
- [x] Dashboard com filtro por perfil visível.
- [x] Aviso/checklist de segurança visível na Conta.
- [x] Atualização in-app: release v1.1.0 por cima de v1.0.1 sem perder sessão
      nem dados locais.
