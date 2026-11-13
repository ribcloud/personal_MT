# Especificações do Aplicativo Android (Personal Finance App)

Este documento contém as especificações completas unificadas — arquitetura, banco de dados, design UI/UX (Cosmic Dark) e componentes visuais (Gráficos) — para o desenvolvimento da versão Android nativa do aplicativo.

**Requisito Principal:** O aplicativo Android deve funcionar 100% online. Operará dados diretamente da nuvem sem usar cache local complexo (como Room ou SQLite) para persistência primária. A base de dados sincronizada deve espelhar obrigatoriamente a mesma topologia do Firebase Realtime Database utilizada na versão web.

---

## 1. Stack Tecnológico & Arquitetura
- **Linguagem:** Kotlin.
- **UI:** Jetpack Compose (Moderno, declarativo).
- **Gráficos/Charts:** Recomenda-se fortemente o uso de bibliotecas completas para Compose como **Vico** (Compose Charting) ou **YCharts** para garantir fidelidade visual em relação ao *Recharts* da versão web.
- **Firebase:** Firebase Auth, Firebase Realtime Database.
- **Arquitetura:** MVVM (Model-View-ViewModel) + StateFlow/LiveData para injetar e espelhar as alterações na interface em tempo real.

---

## 2. Configurações Firebase & Credenciais

O aplicativo deve conectar-se exatamente à mesma base de dados já provisionada, utilizando as configurações abaixo (gere um API Key Android / google-services.json atrelado). O `databaseURL` é o detalhe mais importante para interoperabilidade.

```json
{
  "apiKey": "AIzaSyCtqrC6La8tkfxmFOqX-tsboyzECSh0_Zs",
  "authDomain": "personalfineceapp.firebaseapp.com",
  "databaseURL": "https://personalfineceapp-default-rtdb.europe-west1.firebasedatabase.app",
  "projectId": "personalfineceapp",
  "storageBucket": "personalfineceapp.firebasestorage.app",
  "messagingSenderId": "321516502203"
}
```

---

## 3. Topologia e Diretrizes de Banco de Dados

- **Online-Oriented:** O aplicativo assina os nós do Realtime Database dinamicamente (`addValueEventListener`). O ViewModel coleta o estado global diretamente da nuvem.
- **Paths de Referência:** Tudo é isolado e alocado sob o caminho: `users/{uid}/<recurso>`.
- **Técnica de Deleção (Soft-Delete):** Os itens NÃO SÃO EXCLUÍDOS DA BASE DE DADOS. Ao remover, alterne o booleano `isDeleted` para `true` e atualize `updatedAt`.
- **Origem dos Dados:** Inserções da versão Android devem gravar o parâmetro `source: "android"`.
- **Coleções (Nodes) principais:** `profiles`, `wallets`, `expenses`, `incomes`, `debts`, `goals`, `budgets`, `recurrents`.

---

## 4. Modelos de Dados Mapeados (Kotlin Data Classes)

Estes são os DTOs que deve utilizar no Android para realizar as requisições em sincronia com o site:

```kotlin
data class UserProfile(val id: String="", val name: String="", val nickname: String="", val avatarPath: String="", val isAdmin: Boolean=false, val isDeleted: Boolean=false, val source: String="android", val updatedAt: Long = 0)
data class Wallet(val id: String="", val name: String="", var currentBalance: Double=0.0, val profileId: String?=null, val isDeleted: Boolean=false, val source: String="android", val updatedAt: Long = 0)
data class Expense(val id: String="", val description: String="", val amount: Double=0.0, val category: String="", val timestamp: Long=0, val profileId: String?=null, val walletId: String?=null, val isDeleted: Boolean=false, val source: String="android", val updatedAt: Long = 0)
data class Income(val id: String="", val description: String="", val amount: Double=0.0, val category: String="", val timestamp: Long=0, val profileId: String?=null, val walletId: String?=null, val isDeleted: Boolean=false, val source: String="android", val updatedAt: Long = 0)
data class Debt(val id: String="", val title: String="", val totalAmount: Double=0.0, var paidAmount: Double=0.0, val dueDateMillis: Long=0, var isCompleted: Boolean=false, val profileId: String?=null, val isDeleted: Boolean=false, val source: String="android", val updatedAt: Long = 0)
data class Goal(val id: String="", val title: String="", val targetAmount: Double=0.0, var currentAmount: Double=0.0, val deadlineMillis: Long=0, val profileId: String?=null, val isDeleted: Boolean=false, val source: String="android", val updatedAt: Long = 0)
data class RecurringTransaction(val id: String="", val description: String="", val amount: Double=0.0, val category: String="", val isExpense: Boolean=true, val profileId: String?=null, val isDeleted: Boolean=false, val source: String="android", val updatedAt: Long = 0)
data class CategoryBudget(val id: String="", val category: String="", val limitAmount: Double=0.0, val profileId: String?=null, val isDeleted: Boolean=false, val source: String="android", val updatedAt: Long = 0)
```

---

## 5. Guia de Estilo, Gráficos & UI/UX (Cosmic Dark)

O aplicativo segue uma estética obscura, de alto contraste (Dark Theme Nativo Fixo).

### A. Paleta de Cores & Tema Material
- **Fundo Principal (Background):** `#090A1A`
- **Fundos de Cards e Superfícies Internas:** `#13152C`
- **Fundos Vazados / Variante de Superfície (Inputs/Hovers):** `#1B1D39`
- **Linhas divisórias e Bordas (Stroke):** `#1D203D`
- **Cor Primária Activa (Brand / Focus / Action):** `#7E3FF2` (Roxo vibrante)
- **Ganhos / Categorias Positivas (Success):** `#00D28A` (Verde esmeralda)
- **Gastos / Categorias Negativas (Expense):** `#FF2E93` (Rosa intenso)

### B. Visualizações de Dados e Gráficos (Charts)
O Dashboard primário exige gráficos interativos que sigam as paletas de cor exclusivas:

1. **Gráfico de Fluxo e Evolução Mensal (Vico Line/Bar Chart):**
   - **Eixos:** Esconder os traços verticais de base (grid) e manter traces de subdivisão horizontal usando a cor `#1D203D`.
   - **Curvas de Rendimento:** A linha de entradas (Ganhos) deve utilizar a cor `#00D28A` combinada a um sombreamento em degradê para a base do eixo X indo de ~`Alpha(0.2)` para `0.0`.
   - **Curvas de Despesa:** A linha de saída deve utilizar `#FF2E93` com um gradiente semelhante.
   - **Tooltips:** Os "Crosshairs" ou Tooltips ao dar "press and hold" no gráfico no dispositivo touch devem ter uma caixa retangular em `#1B1D39` e o texto em branco evidenciando o valor naquele dia.

2. **Orçamentos (Progess Bars & Circular Donut Charts):**
   - Nas visualizações de orçamentos categorizados, as barras de progresso têm seu fundo vazado em `#1B1D39` ("Trilha").
   - O Preenchimento usa o roxo primário `#7E3FF2`, ou verde/ciano.
   - Atenção: Passou do limite (> 90%), o preenchimento da progress bar torna-se `#FFB300` (amarelo aviso) ou `#EF4444` (vermelho perigo).

### C. Tipografia e Botões
- **Fontes Adotadas:** `Inter` (Textos normais e literais monetários) e `Space Grotesk` (Títulos Principais e de Dashboard).
- **Cards e Inputs:** Todos com arredondamentos modernos `RoundedCornerShape(16.dp)`, sem sombreamentos de 'Elevation' agressivos, mantendo o aspecto 2D demarcado pelas bordas (`border = BorderStroke(1.dp, Color(0xFF1D203D))`).

### D. Interações e Layout Geral
- Substitua a gaveta lateral (`Sidebar`) web por um componente limpo de **BottomNavigationBar**.
- Evite caixas de mensagens nativas corriqueiras. Use *Modais Modulares (BottomSheets)* com fundos cor `#13152C` para formulários rápidos de despesas e cadastro de categorias.
- A exclusão ou edição de dados invoca rollbacks contábeis.

---

## 6. Lógica de Negócios e Fluxos de Transações (Regras Contábeis)

Esta seção descreve matematicamente e logicamente como as ações dos usuários impactam as outras entidades no Firebase. O aplicativo Android deve garantir que cada cálculo seja executado rigorosamente como descrito abaixo (geralmente gerando atualizações em lote ou consecutivas).

### 6.1. Atualização de Carteiras (Wallets) em Transações
As carteiras (Wallets) mantêm um estado em tempo real de liquidez (`currentBalance`). Elas são atualizadas com base nas Entradas (`Income`) e Saídas (`Expense`):
- **Criação de Gasto (Expense):** Se a `Expense` for vinculada a um `walletId`, o app deve SUBTRAIR o `amount` da transação do `currentBalance` da Carteira selecionada: `Nova Carteira.currentBalance = Antiga.currentBalance - amount`. 
- **Criação de Ganho (Income):** Se o `Income` for vinculado a um `walletId`, o app deve ADICIONAR o `amount` ao `currentBalance`: `Nova Carteira.currentBalance = Antiga.currentBalance + amount`.
- **Edição de Transação com Wallet Impactada:**
  1. O aplicativo deve REVERTER o saldo da `walletId` original (se existia alguma antes da edição). (Ex: somando se for um Gasto antigo, subtraindo se for um Ganho antigo).
  2. Aplicar o NOVO SALDO calculado para a nova ou mesma `walletId` com o novo `amount` modificado.
- **Exclusão de Transação (Soft Delete):** A exclusão deve engatilhar a reversão do impacto. Apagar um gasto devolve o dinheiro à carteira (`+ amount`). Apagar um ganho, remove o dinheiro da carteira (`- amount`).

### 6.2. Amortização de Dívidas (Debts)
- **Registro Inicial:** A entidade de `Debt` é salva com `totalAmount` definido e inicializa `paidAmount = 0.0`.
- **Ação de Amortização (Pagamento parcial ou total):**
  - O utilizador especifica o valor a amortizar e, **opcionalmente**, de qual Carteira o valor será destituído.
  - Se uma carteira (`walletId`) for especificada:
    1. Deduzir o valor daquela carteira: `Wallet.currentBalance -= amortizeAmount`. (Se o saldo for insuficiente, a web apenas emite um aviso (`alert`), mas permite conta-corrente negativa).
    2. **Histórico de Transação:** O sistema GERARÁ UMA DESPESA (`Expense`) automática na rota de `/expenses` associando: `amount = amortizeAmount`, `description = "Amortização de Dívida: [TÍTULO DA DÍVIDA]"`, `walletId = targetWallet`. Isto permite o rastreamento histórico.
  - A dívida em si tem seu próprio saldo atualizado: `Debt.paidAmount += amortizeAmount`.
  - Se `Debt.paidAmount >= Debt.totalAmount`, o estado boolean se atualiza para `Debt.isCompleted = true`.

### 6.3. Subsídio aos Objetivos de Poupança (Goals)
- Funciona como um gêmeo comportamental das dívidas, mas em forma de acumulação de fundos de longo prazo.
- **Ação de Depósito Num Objetivo:**
  - O utilizador insere um montante em meticais e seleciona uma Carteira de origem (opcional).
  - Se `walletId` for preenchida:
    1. A carteira deduz saldo (`Wallet.currentBalance -= depositAmount`).
    2. O sistema injeta uma `Expense` invisível de transação financeira cujo `description = "Depósito para Objetivo: [TÍTULO DO OBJETIVO]"`.
  - O Objetivo por fim tem a atualização efetuada: `Goal.currentAmount += depositAmount`.

### 6.4. Transações Recorrentes (Ações Manuais)
- As regras são modelos que poupam digitações (Entidade: `RecurringTransaction`).
- O botão "**Lançar**" de uma Recorrente simplesmente colhe as propriedades daquele Item (Ex: Descrição, Categoria, Qual é o Perfil Ativo, e se `isExpense = true/false`) e injeta diretamente na via de Incomes ou Expenses consoante a sua natureza (`isExpense`) sem carteira (`walletId = null`). Isto não debita nenhuma carteira nativamente a menos que o utilizador atualize a Despesa/Receita para referir uma carteira posteriormente.

### 6.5. Dashboard e Apuramentos Genéricos
- **Saldo Líquido Total (`balance`):** Este número não é a soma do saldo das `Wallets`. A matemática real do "Saldo Líquido" é baseada no consolidado histórico ou mensal. No painel Dashboard principal o cálculo é a soma absoluta de todas as Entradas Subtraindo a soma absoluta das Saídas:
  ```kotlin
  val totalIncomes = incomesList.sumOf { it.amount }
  val totalExpenses = expensesList.sumOf { it.amount }
  var balanceLíquido = totalIncomes - totalExpenses
  ```
- **Filtros por Perfil Ativo:** Todo os arrays gerados (*expenses, wallets, etc.*) deverão ser inspecionados para que os itens possuam o `profileId` igual ao Perfil que o utilizador selecionou como seu "Foco Actual" – caso seja o Master/Família (filtro desativado), o `profileId` costuma retornar nulo em validações base, mostrando TUDO.

### 6.6. Cálculo da Tração do Orçamento (Budgets Progresss Bar)
- Na entidade `CategoryBudget`, o sistema só tem o `limitAmount` e a `category` (texto idêntico à categoria de gasto como: Alimentação, Transporte).
- A aplicação Android precisará implementar uma utilidade (`getCurrentMonthExpenses(category: String)`) que faça o fetch apenas das **Expenses (Despesas) daquele mês corrente** cujo texto em `.category.lowercase()` iguale o campo estrito.
- Após somar o gasto total mensal por nome de categoria, você divide pelo `CategoryBudget.limitAmount` para retornar a `Progess percentage = (spent / limit)`.

### 6.7. Transferência de Valores entre Carteiras
Para realizar transferências entre duas carteiras diferentes diretamente no app, os seguintes passos e validações devem ser observados no dispositivo Android:
1. **Validações Obrigatórias antes de executar:**
   - **Mesma Carteira:** O ID da carteira de origem (`fromWalletId`) não pode ser igual ao ID da carteira de destino (`toWalletId`). Se forem idênticos, a operação deve ser bloqueada.
   - **Valor Positivo:** O montante a ser transferido deve ser estritamente maior que zero (`amount > 0.0`). Valores negativos ou nulos são rejeitados.
   - **Saldo Insuficiente:** Deve verificar se o saldo atual da carteira de origem é maior ou igual ao valor da transferência (`SourceWallet.currentBalance >= amount`). Se o saldo for insuficiente, a transferência DEVE ser totalmente bloqueada (exibindo um aviso de erro amigável ao utilizador), sem permitir saldo negativo neste fluxo específico.
2. **Atualização de Saldos no Firebase Realtime Database:**
   - **Origem:** `fromWallet.currentBalance = fromWallet.currentBalance - amount`
   - **Destino:** `toWallet.currentBalance = toWallet.currentBalance + amount`
3. **Geração de Registos Históricos (Transações de Espelho):**
   - Para garantir total rastreabilidade (traceability) do fluxo financeiro nas listagens do giro de caixa, duas transações de espelho devem ser injetadas simultaneamente nas suas respetivas tabelas/nós do Firebase:
     - **Registo de Saída (`Expense`):**
       - `id`: UUID único auto-gerado
       - `description`: `"Transf. saída para [NOME_CARTEIRA_DESTINO]"`
       - `amount`: valor transferido
       - `category`: `"Transferência"`
       - `timestamp`: Unix Epoch milissegundos atual
       - `profileId`: Perfil ativo (ou nulo)
       - `walletId`: `fromWalletId` (carrega de onde saiu o valor)
       - `isDeleted`: `false`
       - `source`: `"android"`
       - `isTransfer`: `true`
     - **Registo de Entrada (`Income`):**
       - `id`: UUID único auto-gerado
       - `description`: `"Transf. entrada de [NOME_CARTEIRA_ORIGEM]"`
       - `amount`: valor transferido
       - `category`: `"Transferência"`
       - `timestamp`: Unix Epoch milissegundos atual
       - `profileId`: Perfil ativo (ou nulo)
       - `walletId`: `toWalletId` (carrega para onde foi o valor)
       - `isDeleted`: `false`
       - `source`: `"android"`
       - `isTransfer`: `true`
4. **Regra de Cálculo Crítica (Não inflação de Ganhos/Gastos):**
   - **IMPORTANTE:** As transações com `isTransfer = true` ou `category = "Transferência"` **NUNCA** devem ser somadas aos cálculos de Ganhos Totais ou Gastos Totais do período, nem ao Balanço Líquido Geral do Dashboard, nem aos eixos/gráficos de linha/barra de evolução de saúde financeira. 
   - Elas representam apenas movimentações internas (divisões) de fundos entre carteiras pessoais do utilizador, logo somá-las iria mascarar as receitas e despesas reais da família.
   - Sempre filtre transações com `!isTransfer` ou `category != "Transferência"` antes de reduzir ou produzir somatórios históricos e de rendimentos estatísticos.
