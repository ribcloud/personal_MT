# Sync offline-first — contrato de operações (web + Android)

Este documento é o contrato que a app Android (Kotlin/Compose) tem de implementar
para convergir com a web. A implementação de referência está em `src/lib/ops.ts`
e os vetores de teste em `tests/ops.test.ts`.

## 1. Modelo

- **Fonte de verdade:** ops imutáveis em `users/{uid}/ops/{opId}`.
- **Nunca** se escreve em coleções inteiras (`expenses`, `wallets`, ...). Esses
  nós são legado só-de-leitura (migração) e não voltam a ser escritos.
- **Regras RTDB:** cada op só pode ser criada uma vez (`!data.exists()`) e só
  pelo dono (`auth.uid === $uid`). Regras em `database.rules.json`.
- **Estado da UI** = projeção determinística de todas as ops (`project(ops)`).
  Saldos (`currentBalance`), `paidAmount` e `currentAmount` não são campos
  sincronizados; são derivados.

### Op

```json
{
  "opId": "uuid",
  "deviceId": "uuid-persistido-no-dispositivo",
  "lamport": 12,
  "clientTs": 1760000000000,
  "schemaVersion": 2,
  "type": "expense.create",
  "payload": {},
  "source": "web"
}
```

Ordenação total: `lamport`, depois `deviceId`, depois `opId`. Ops duplicadas
(retry com o mesmo `opId`) são aplicadas uma única vez.

### Lamport

O dispositivo guarda `lamport` local (persistido). Cada op nova usa
`lamport = local + 1`; ao receber uma op remota, `local = max(local, op.lamport)`.
A op de baseline usa `lamport = 0`.

## 2. Tipos de operação e payload

| type | payload | efeito na projeção |
|---|---|---|
| `snapshot.merge` | `{ collections: { expenses?: [], incomes?: [], wallets?: [], debts?: [], goals?: [], recurrents?: [], budgets?: [] } }` | Faz upsert das entidades por `id` **sem** recalcular saldos (baseline/import) |
| `system.reset` | `{}` | Limpa todas as coleções; ops seguintes aplicam-se normalmente |
| `wallet.create` | `{ wallet }` | Upsert da carteira |
| `wallet.delete` | `{ id }` | `isDeleted = true` |
| `expense.create` / `income.create` | `{ entity }` | Upsert da transação e ajuste da carteira: despesa `-amount`, receita `+amount` (se `walletId` e não apagada) |
| `expense.update` / `income.update` | `{ id, patch }` | Reverte o efeito da entidade atual, aplica `{...atual, ...patch}`, aplica o novo efeito |
| `expense.delete` / `income.delete` | `{ id }` | `isDeleted = true` e reverte o efeito na carteira |
| `transfer` | `{ expense, income }` | Cria as duas transações espelho (categoria `Transferência`, `isTransfer: true`) e ajusta as duas carteiras |
| `debt.create` / `debt.update` / `debt.delete` | `{ debt }` / `{ id, patch }` / `{ id }` | Upsert / patch / soft delete |
| `debt.amortize` | `{ debtId, amount, walletId, expenseId, title, profileId, timestamp }` | `debt.paidAmount += amount`, `isCompleted = paid >= total`; se `walletId`: carteira `-amount` e cria despesa `"Amortização de Dívida: {title}"` (`Outros`) |
| `goal.create` / `goal.update` / `goal.delete` | `{ goal }` / `{ id, patch }` / `{ id }` | Upsert / patch / soft delete |
| `goal.deposit` | `{ goalId, amount, walletId, expenseId, title, profileId, timestamp }` | `goal.currentAmount = max(0, atual + amount)`; se `walletId`: carteira `-amount` e cria despesa `"Depósito para Objetivo: {title}"` (`Outros`) |
| `recurring.create` / `recurring.update` / `recurring.delete` | `{ recurring }` / `{ id, patch }` / `{ id }` | Coleção `recurrents` |
| `budget.create` / `budget.update` / `budget.delete` | `{ budget }` / `{ id, patch }` / `{ id }` | Coleção `budgets` |

`profileId` é `uid` da conta ou `null`.

### Regra de ouro para edições concorrentes

O delta de uma edição é calculado contra a entidade **já projetada** no momento
em que a op é aplicada, não contra os valores antigos capturados pelo dispositivo
que editou. Assim, duas edições offline da mesma despesa convergem para a versão
da op que fica por último na ordem total, e o saldo da carteira corresponde
sempre a essa versão.

```text
base: carteira 1000, despesa E = 100 (carteira 900)
A (lamport 2): E.amount = 150  -> carteira 850
B (lamport 2, deviceId maior): E.amount = 200
  projeção: reverte 150 (+150) e aplica 200 (-200) -> carteira 800
```

## 3. Persistência local

- **Web:** IndexedDB (`financas-mt-local`, stores `ops` e `meta`; fallback
  `localStorage`). Cada op tem `{ op, synced }`. O outbox são as ops com
  `synced = false`.
- **Android (a implementar):** Room com tabelas equivalentes (`ops`, `meta`) +
  projeção em memória/StateFlow. O outbox é enviado por `WorkManager` e ao
  recuperar ligação.

Fluxo:
1. Comando do utilizador → cria op local (`synced = false`) e persiste antes de
   atualizar a UI (otimista).
2. Se `online`, envia `set(users/{uid}/ops/{opId}, op)` por ordem de `lamport`;
   sucesso → `synced = true`. Se a regra write-once recusar porque a op já existe
   no servidor, também conta como sincronizada.
3. `onChildAdded(users/{uid}/ops)` recebe ops de outros dispositivos; se o
   `opId` já existir localmente, ignora; senão guarda com `synced = true`.
4. Recalcular `project(ops)` e notificar a UI.

## 4. Migração do legado (v1 → v2)

- No primeiro arranque (online), se `users/{uid}/meta/opsMigratedAt` não existir:
  ler as coleções legadas, criar **uma** op `snapshot.merge` com `lamport = 0` e
  gravar `meta/opsMigratedAt`.
- Se já existirem ops em `users/{uid}/ops`, não criar baseline (outro
  dispositivo já migrou).
- Offline, a web semeia um baseline a partir da cache legada em `localStorage`
  (`financas_local_{uid}_{coleção}`); quando o servidor fica disponível, esse
  baseline não sincronizado é substituído pelo snapshot remoto autoritativo.
- `system.reset` limpa as coleções legadas e mantém `opsMigratedAt`, para que a
  migração não volte a importar dados antigos.

## 5. Exportar / importar / reset

- **Exportar:** projeção atual sem tombstones, `version: 2`, mesmas chaves de
  coleção (compatível com backups v1).
- **Importar:** uma op `snapshot.merge` com as entidades do ficheiro; ids iguais
  ficam com os dados importados.
- **Reset:** uma op `system.reset` + remoção dos nós legados; requer
  reautenticação na UI.

## 6. Checklist de paridade Android

- [ ] Mesmos `type`/payloads e mesma projeção (portar `ops.ts` para Kotlin).
- [ ] Ordenação `(lamport, deviceId, opId)` e dedupe por `opId`.
- [ ] `lamport` e `deviceId` persistidos.
- [ ] Outbox durável + envio por ordem + retry idempotente.
- [ ] Escrita `set` apenas em `users/{uid}/ops/{opId}` (nunca coleções inteiras).
- [ ] Testes com os mesmos cenários de `tests/ops.test.ts` (incluindo o
      exemplo das duas edições concorrentes).
