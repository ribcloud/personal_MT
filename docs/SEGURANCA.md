# Segurança do Finanças MT

## Âmbito da validação

A versão de ensaio usa `financas-mt-staging` na Web e o pacote
`mz.ribcloud.financasmt.staging` no Android. A configuração do Firebase de
produção fica fora desta validação. Não reutilize credenciais de produção nos testes.

O titular confirmou a revogação da senha de aplicação Gmail usada no passado.
O cliente usa nomes de utilizador com endereços sintéticos. A recuperação dos
membros passa pelo administrador da família.

## Proteções

- Firebase Auth aplica o mínimo de 6 caracteres no staging para novas senhas.
  As contas antigas mantêm o login. A proteção contra enumeração de e-mails está ativa.
- As regras do Realtime Database verificam a família, o membro, o perfil ativo,
  o papel e a visibilidade. Execute `node tests/staging.mjs` com a CLI autenticada
  e o ficheiro local de staging para repetir a validação com dados temporários.
- Na Web, a política de conteúdo restringe scripts e ligações de rede. O service
  worker guarda apenas a estrutura da aplicação e os recursos estáticos.
  O provisionamento de contas secundárias usa sessões em memória.
- A Web usa uma chave local não exportável e o Android usa o Android Keystore
  para cifrar o conteúdo das operações. O identificador, o âmbito e o estado
  de sincronização continuam disponíveis para consulta local.
- O Android permite bloquear capturas de ecrã em Conta. Bloqueia cópias automáticas e tráfego HTTP.
  O atualizador verifica a origem, o SHA-256, o identificador, a versão e o
  certificado do APK antes de iniciar a instalação. A aplicação distribuída
  pelo site consulta apenas https://personal-mt.store/android-latest.json
  e aceita apenas https://personal-mt.store/Financas-MT.apk, sem redirecionamentos.
  A aplicação original mantém o canal separado do GitHub.

## Limites

O acesso a uma sessão desbloqueada ou a execução de código na mesma origem
pode permitir a leitura de dados. As exportações JSON e CSV, os dados de
sessão e a cache interna do SDK Firebase não estão cobertos pela cifragem
do registo local de operações. Proteja o dispositivo e os ficheiros exportados.
Não limpe o armazenamento se existirem operações por sincronizar.

O App Check fica opcional e sem imposição no servidor. A Web só inicializa o
fornecedor quando existe `VITE_APP_CHECK_SITE_KEY`. No Android a opção de
compilação é `-PenableAppCheck=true`. Antes de exigir atestação, confirme a
compatibilidade das versões instaladas, incluindo as distribuídas fora da loja.

A validação de isolamento entre famílias não substitui a validação das regras
de negócio no servidor. A janela de edição de uma hora depende da projeção
dos clientes e de timestamps fornecidos pelo dispositivo. Para a aplicar
como garantia do servidor, é necessária uma fonte de tempo confiável e
validação da operação original no servidor.

### Recuperação assistida

No painel /super, confirme a identidade por um contacto conhecido antes de usar **Repor senha**. Entregue o link individualmente ao titular por canal privado. Apague a cópia da área de transferência. Fechar a janela oculta o link, mas não o invalida. Quem o usar primeiro poderá assumir a conta. O painel continua sem acesso direto às operações financeiras.

A função api/recovery.mjs usa a identidade OIDC da implantação estável de financas-mt-staging na Vercel. A regra platform/resetRequests exige um operador verificado com login recente (5 minutos), conta ativa sem suspensão e intervalo de um minuto por destino. Guarda apenas o último pedido (operador e hora), inclusive se a emissão falhar. O papel IAM mtResetLink permite consultar contas e gerar links no Firebase Auth. Não disponibilizar permissões de deploy a utilizadores de suporte.

### Antes da publicação em personal-mt.store

- Sincronizar as operações pendentes de todos os dispositivos ainda no endereço original. Uma mudança de domínio não copia o armazenamento local do navegador.
- Exportar e proteger cópias da base de dados, regras e contas de autenticação. Ensaiar a restauração em ambiente isolado. Verificar identificadores de perfis, operações, visibilidade, configurações e totais por perfil.
- Mantendo o Firebase original, preservar families/principal, userIndex e UIDs. Evitar uma segunda importação de registos já sincronizados. Confirmar compatibilidade com clientes antigos e preparar reversão.
- Preparar separadamente a identidade do servidor de recuperação e o operador de produção. A função de teste está vinculada ao projeto de teste. Uma hospedagem apenas estática requer um servidor separado para esta função.
- Validar domínio autorizado no Firebase Auth, DNS, HTTPS, rotas Web, recuperação e sincronização Android antes de trocar o endereço público.

### Eliminação de membros no painel

O operador tem de iniciar sessão há menos de cinco minutos e confirmar o nome do membro. A API verifica a autorização com as regras do Firebase antes de solicitar a exclusão ao Firebase Auth. O papel do serviço inclui firebaseauth.users.delete. Só o serviço da Vercel usa essa permissão. O endpoint recusa o próprio operador e os administradores de família.

A conta fica bloqueada durante o pedido. Se a operação for interrompida, o operador pode repetir a eliminação. A conclusão apaga as credenciais, a associação, o índice e a visibilidade, substitui os dados do perfil por um marcador e mantém o UID técnico para impedir a reutilização. Os registos financeiros e as cópias externas permanecem. Não existe reversão da exclusão no Auth.

O nome público é Finanças MT. Os identificadores internos da aplicação Android e do projeto Firebase permanecem os mesmos para preservar as instalações e as contas existentes. O ficheiro distribuído em /Financas-MT.apk é a versão 1.0.5 (6).

### Publicar uma atualização Android do site

1. Compile `assembleStaging` com a chave usada no APK publicado. Aumente
   `-PversionCode` e escolha `-PversionName` no formato `X.Y.Z`.
2. Na raiz do repositório, com `aapt`, `apksigner` e Java no PATH, execute
   `npm run android:update -- caminho/para/app-staging.apk "Novidades desta versão"`.
   O comando lê o novo ficheiro antes de substituir o APK público. Confere
   o identificador, o certificado e o número de versão e gera
   `public/android-latest.json` com o tamanho e o SHA-256.
3. Publique o JSON e o APK juntos na branch `saas-multitenant`. O comando
   `npm run build` verifica se os dois ficheiros correspondem. Após a publicação,
   confira o JSON e o APK servidos pelo domínio.

A versão 1.0.5 é a primeira a consultar este canal. As versões anteriores
precisam de uma instalação manual por cima da versão existente. A app verifica
ao abrir, no botão de Atualizações e em segundo plano com internet a cada
12 horas, conforme o agendamento do Android. O utilizador escolhe quando
descarregar e confirma a instalação no sistema.
