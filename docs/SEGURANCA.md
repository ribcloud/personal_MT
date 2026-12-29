# Segurança do Finanças MT

## Âmbito da validação

A versão de ensaio usa `financas-mt-staging` na Web e o pacote
`mz.ribcloud.financasmt.staging` no Android. A configuração do Firebase de
produção fica fora desta validação. Não reutilize credenciais de produção nos testes.

O titular confirmou a revogação da senha de aplicação Gmail usada no passado.
O cliente usa nomes de utilizador com endereços sintéticos. A recuperação dos
membros passa pelo administrador da família.

## Proteções

- Firebase Auth aplica o mínimo de 8 caracteres no staging para novas senhas.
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
  certificado do APK antes de iniciar a instalação. O staging não recebe
  atualizações de produção.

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
