# Briefing para Design — Finanças MT

> **Importante para a IA de design:** este documento descreve **o que a aplicação faz e que informação tem de existir**, não como deve parecer. O design atual foi reprovado e **não deve ser usado como referência visual**. Cria uma identidade e um layout novos, livres, desde que respeitem as capacidades, dados, permissões e estados aqui descritos.

## 1. Produto

- **Nome:** Finanças MT
- **Tipo:** aplicação de gestão financeira familiar, offline-first.
- **Plataformas:** Web (PWA responsivo, desktop e telemóvel) e Android nativo (Kotlin + Jetpack Compose).
- **Idioma:** Português (Moçambique).
- **Moeda:** Metical moçambicano (MT / MZN), formatado por exemplo `MT 1 250,50`.
- **Modelo:** uma única família partilhada. O administrador gere perfis, credenciais, carteiras e visibilidade; os membros registam e consultam finanças dentro do que lhes for permitido.
- **Sem:** registo público, login por e-mail, recuperação de palavra-passe por e-mail, PINs, perfis locais, troca de perfil dentro da mesma sessão.

## 2. Papéis e permissões (regras fixes)

### Administrador
- É o único que **cria, renomeia, desativa, reativa, apaga e reemite credenciais** de perfis.
- É o único que **cria e apaga carteiras**.
- Define a **visibilidade** de cada perfil: “toda a família” ou “apenas perfis selecionados”.
- Vê **todos os registos** de todos os perfis.
- Pode **editar ou apagar transferências** de qualquer membro, sem limite de tempo.
- Pode **exportar, importar e apagar todos os dados financeiros** da família.
- Nas **transações normais** (despesas/receitas que não são transferências) segue a mesma regra dos membros: só edita/apaga as suas próprias durante 1 hora.
- Não pode desativar, apagar nem reemitir o seu próprio perfil de administrador.

### Membro
- Entra com **nome de utilizador + palavra-passe** atribuídos pelo administrador.
- Vê sempre os seus próprios registos e, se o administrador autorizar, os registos de outros perfis.
- Regista despesas e receitas; cada transação fica atribuída ao perfil que a criou.
- Só pode **editar ou apagar as suas próprias transações durante 1 hora** após a criação. Depois disso ficam bloqueadas.
- Pode **criar transferências entre carteiras**, mas **não as pode editar nem apagar** (só o administrador).
- Pode criar, editar, apagar e pagar/amortizar **dívidas, objetivos, orçamentos e transações recorrentes**.
- Pode depositar/carregar carteiras (é registado como receita sua).
- Não vê botões de criar/apagar carteiras nem de gestão de perfis/visibilidade.
- Pode exportar um backup JSON dos registos que lhe são visíveis.
- Não pode importar dados nem apagar os dados da família.

### Visibilidade
- Definida pelo administrador, perfil a perfil.
- Cada membro vê sempre os seus registos + os perfis que o administrador autorizar.
- O administrador vê tudo.
- A visibilidade aplica-se a transações, dívidas, objetivos, orçamentos, recorrências, dashboard, filtros e ficheiros exportados.
- Dados importados pelo administrador pertencem ao perfil do administrador e também respeitam a visibilidade.

## 3. Entidades e campos

### Carteira
- `name` (texto)
- `currentBalance` (número, calculado a partir das operações visíveis)
- `id`, `profileId`, estado de apagada (lógica), atualizado em, origem
- Na criação: saldo inicial.

### Transação (Despesa / Receita)
- `description` (texto)
- `amount` (número > 0)
- `category` (texto; lista base: Alimentação, Casa, Lazer, Família, Trabalho, Salário, Saúde, Combustível, Transporte, Outros; pode haver categorias personalizadas)
- `timestamp` (data/hora)
- `walletId` (opcional)
- `profileId` (perfil atribuído; não editável pelo formulário)
- `isTransfer` (transferências entre carteiras)
- Estado de apagada (lógica)

### Dívida
- `title`, `totalAmount`, `paidAmount`, `dueDateMillis`, `isCompleted`
- Suporta amortização parcial (com ou sem retirar de uma carteira, criando uma despesa “Amortização de Dívida: …”).

### Objetivo
- `title`, `targetAmount`, `currentAmount`, `deadlineMillis`
- Suporta depósito (com ou sem retirar de uma carteira, criando uma despesa “Depósito para Objetivo: …”).

### Orçamento
- `category`, `limitAmount`
- Mostra gasto do mês atual nessa categoria vs limite e percentagem.

### Transação recorrente
- `description`, `amount`, `category`, `isExpense`, `recurrenceType` (Semanal/Mensal/Anual)
- Ação “Lançar” cria uma despesa ou receita a partir do modelo.

### Perfil da família
- `name`, `username`, `role` (admin/membro), `active`, `deleted`
- Credenciais: nome de utilizador + palavra-passe (definidas pelo admin).
- Visibilidade associada: modo (`restricted`/`all`) + lista de perfis autorizados.

### Sessão / estado de sincronização
- Estado global: `Offline`, `A sincronizar` (com nº pendentes opcional), `Sincronizado`.
- Indicação do dispositivo e última sincronização.

## 4. Ecrãs / áreas funcionais necessárias

Não há obrigatoriedade de manter estes nomes, agrupamentos ou navegação; o design pode reorganizar livremente, desde que todas as capacidades existam.

### 4.1 Login e primeiro arranque
- **Login:** nome de utilizador + palavra-passe; botão Entrar; aviso de que o acesso é criado pelo administrador; sem “criar conta”, sem “esqueci a palavra-passe”, sem campo de e-mail.
- **Erro de acesso:** mensagem quando o perfil está desativado, removido ou sem acesso à família.
- **Primeiro arranque (sem família configurada):** formulário para criar a família e a conta de administrador: nome da família, nome do administrador, nome de utilizador, palavra-passe, confirmar palavra-passe. Botão “Criar família e entrar”.
- **Erro de rede:** mensagem e botão “Tentar novamente”.

### 4.2 Dashboard
- Saudação com o nome do perfil.
- Indicador de sincronização.
- **Filtro por perfil:** “Todos os perfis visíveis” + perfis que o utilizador pode ver (admin vê todos; membro só os autorizados).
- Resumo: Entradas, Saídas, Saldo líquido, Dívida ativa (do período/visão filtrada).
- Gráfico de fluxo dos últimos 6 meses (entradas vs saídas mensais).
- Ações rápidas: registar gasto / registar ganho (ou equivalente).
- Atividade recente (últimas transações visíveis/filtradas).
- Contadores resumidos: orçamentos, recorrências, metas, carteiras.
- Tudo deve reagir ao filtro de perfil.

### 4.3 Transações e Carteiras
- Área de carteiras: nome, saldo calculado, indicação de que os saldos derivam das operações visíveis.
- Ações: **Transferir** e **Depositar/Carregar** disponíveis a todos; **Adicionar Carteira** e **Apagar Carteira** só visíveis para o administrador.
- Separadores ou vistas: Saídas (Gastos) / Entradas (Ganhos).
- Filtro por perfil visível e filtro por categoria.
- Lista de transações com: descrição, categoria, carteira, **perfil atribuído** (com indicação “eu” quando é o próprio), data/hora, valor, origem (web/android).
- Ações por transação: Editar e Apagar.
  - Ativas apenas quando: transação não é transferência, pertence ao perfil do utilizador e foi criada há ≤ 1 hora.
  - Desativadas com motivo visível: “Só pode editar ou apagar as suas próprias transações”, “O prazo de 1 hora para editar ou apagar esta transação expirou”, “Apenas o administrador pode editar ou apagar transferências entre carteiras”.
  - Para o administrador: transferências de qualquer autor ficam editáveis/apagáveis; transações normais de outros perfis continuam bloqueadas.
- Formulário de transação: descrição, valor, categoria, carteira (opcional ou “Sem carteira”). Em edição, a data original mantém-se.
- Formulário de transferência: carteira de origem, carteira de destino (diferentes), valor; valida saldo suficiente e mostra erro se inválido. Gera duas linhas espelho (saída na origem, entrada no destino), marcadas como transferência.
- Formulário de depósito: carteira e valor; gera receita “Depósito em …”.
- Estados: sem carteiras, sem transações, offline com operações pendentes, erros de permissão/validação.

### 4.4 Dívidas
- Lista de dívidas visíveis com: título, data limite, perfil atribuído, progresso pago/total, estado concluída/pendente, valor em falta.
- Ações: Nova Dívida; Editar; Apagar; marcar como concluída/pendente; Amortizar (valor + carteira de origem opcional; aviso se saldo insuficiente).
- Formulário: título, valor total, já pago, data limite, concluída.

### 4.5 Objetivos / Metas
- Lista com: título, data alvo, perfil atribuído, valor atual/alvo, barra de progresso, percentagem.
- Ações: Novo Objetivo; Editar; Apagar; Depositar Valor (valor + carteira opcional; aviso de saldo insuficiente).
- Formulário: título, valor alvo, valor atual, data alvo.

### 4.6 Orçamentos
- Lista por categoria com: categoria, perfil atribuído, gasto do mês atual, limite, barra de progresso, alerta de limite excedido.
- Ações: Novo Orçamento; Editar; Apagar.
- Formulário: categoria, limite mensal.

### 4.7 Recorrências
- Lista com: descrição, tipo (despesa/receita), categoria, periodicidade, perfil atribuído, valor.
- Ações: Adicionar; Editar; Apagar; Lançar (cria transação real com os dados do modelo).
- Formulário: descrição, valor, categoria, despesa/receita, periodicidade.

### 4.8 Conta e Família
- **Qualquer utilizador:** cartão do próprio perfil (nome, @username, família, papel), resumo da sua visibilidade, lista de perfis visíveis, terminar sessão.
- **Administrador:**
  - Lista de todos os perfis (incluindo apagados como tombstones), com nome, username, papel, estado (ativo/desativado/apagado), indicação “Você”.
  - Criar perfil: nome, username, palavra-passe, confirmar.
  - Renomear perfil.
  - Reemitir credenciais: nome, **novo** username (não pode repetir o antigo), nova palavra-passe, confirmar. Aviso de que o login antigo deixa de funcionar.
  - Desativar/Reativar perfil (com confirmação na desativação).
  - Apagar perfil (com confirmação; acesso bloqueado; histórico mantido).
  - Visibilidade por perfil: modo “Apenas perfis selecionados” ou “Toda a família”; lista de perfis visíveis para selecionar; texto de ajuda de que os registos próprios são sempre visíveis e o admin vê tudo.
  - Backup: exportar JSON (qualquer membro pode exportar o que vê; admin exporta a família); importar JSON e apagar todos os dados financeiros (só admin; confirmação escrita “APAGAR”).
- **Android:** secção de atualização (versão instalada, procurar atualização, descarregar/instalar, diálogo de nova versão) e checklist de segurança sempre visível.
- **Segurança:** aviso/checklist visível (canto na web; secção na Conta no Android) sobre credenciais expostas, regras RTDB, App Check, dados offline sem cifra, etc.

### 4.9 Navegação
- Web: barra lateral / menu com Início, Giro de Caixa (Transações), Recorrentes, Orçamentos, Dívidas, Objetivos, Relatórios/Conta; cabeçalho com estado de sincronização; canto de segurança.
- Android: navegação inferior (Início, Caixa, Dívidas, Metas, Mais) + Mais com Orçamentos, Recorrentes, Conta & Família.

## 5. Estados que o design tem de prever

Para cada ecrã/lista:
- **Carregando** (sessão, perfis, projeção local).
- **Vazio** (sem carteiras, sem transações, sem dívidas, etc.) com chamada à ação adequada ao papel.
- **Offline** (dados locais disponíveis; alterações pendentes; indicador claro).
- **A sincronizar / Sincronizado**.
- **Erro de rede / falha ao carregar / erro de validação**.
- **Sem permissão** (ação bloqueada; explicar o motivo em vez de falhar silenciosamente).
- **Transferência bloqueada a membros** (botões desativados + motivo).
- **Transação fora da janela de 1 hora** (botões desativados + motivo).
- **Perfil desativado/apagado** (login recusado com mensagem).
- **Visibilidade restrita** (filtro só mostra perfis autorizados; nunca mostrar dados de perfis não autorizados).
- **Android:** permissão para instalar apps desconhecidas, download em progresso, erro de SHA-256/rede, atualização disponível/obrigatória.

## 6. Regras que o design não pode alterar

- Não inventar login por e-mail, registo público, “esqueci a palavra-passe”, PIN ou perfis locais.
- Não dar ao membro permissão para criar/apagar carteiras, gerir perfis/visibilidade, importar ou resetar dados.
- Não permitir a membros editar/apagar transferências.
- Não remover a indicação do perfil atribuído nas transações.
- Não remover o filtro por perfil no dashboard nem na lista de transações.
- Não remover o aviso/checklist de segurança.
- Não alterar a moeda (MT) nem o idioma principal (pt).
- Dados e cálculos vêm do backend; o design não deve depender de campos que não existem nesta lista.
- A app funciona offline; o design tem de deixar claro o estado offline/pendente e nunca fingir que algo foi sincronizado.
- Web tem de ser responsivo (telemóvel e desktop); Android tem de ser implementável em Jetpack Compose.

## 7. O que pedir à IA de design (entregáveis)

Podes pedir, por exemplo:
1. Nova identidade visual (cores, tipografia, espaçamento, raios, sombras, ícones, modo claro/escuro se quiseres).
2. Mockups/ecrãs para: Login/Setup, Dashboard, Transações/Carteiras, Dívidas, Objetivos, Orçamentos, Recorrências, Conta & Família (versão membro e admin), estados de erro/offline/vazio.
3. Especificação de componentes reutilizáveis e respetivos estados (normal, hover/focus, disabled, loading, erro).
4. Notas de implementação para web (React/Tailwind) e Android (Compose), se aplicável.
5. Variações responsivas (mobile/desktop) para a web.

**Liberdade total na parte visual. O único compromisso é não criar nem alterar funcionalidades, campos, permissões ou fluxos descritos neste documento.**
