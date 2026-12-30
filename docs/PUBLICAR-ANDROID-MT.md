# Publicar o Finanças MT pelo telemóvel

Na conversa do Codex Cloud, pede «Publica uma nova versão Android do Finanças MT com estas alterações». Para acompanhar o progresso, abre [Publicar Android Finanças MT](https://github.com/ribcloud/personal_MT/actions/workflows/publicar-android-mt.yml).

## Passos para o Codex

1. Consulta a ponta atual de `saas-multitenant` em `ribcloud/personal_MT`. Um ambiente Cloud pode ter sido criado com uma versão anterior. Preserva alterações locais e integra as alterações remotas antes de publicar.
2. Confirma que a correção está na branch e consulta `public/android-latest.json`. Para publicar após autorização do utilizador, edita `android-publicacao.json` na raiz. Usa uma `versionName` superior (por exemplo, de 1.0.6 para 1.0.7), escreve as novidades em `notes` e define `publish` como `true`. Envia essa alteração para `saas-multitenant`.
3. Acompanha a execução no GitHub Actions. A compilação usa o Firebase `financas-mt-staging`. O GitHub assina e confirma o certificado e o pacote. A versão numérica é incrementada automaticamente. Uma publicação bem-sucedida acrescenta um commit com o APK e o manifesto.
4. Se a branch tiver avançado durante a compilação, revê a nova ponta e volta a editar o pedido a partir dela. Preserva os commits remotos. Verifica o manifesto e o SHA-256 do APK em `https://personal-mt.store` após a publicação do site.

Para verificar a compilação e a assinatura sem distribuir outra versão, altera o pedido com a versão atualmente publicada, uma nova nota e `publish` igual a `false`. O fluxo só é iniciado quando o ficheiro do pedido muda.

A chave de assinatura fica no segredo de ambiente do GitHub Actions. Nunca a incluas em mensagens, ficheiros do repositório ou artefactos. O fluxo Android da aplicação antiga usa outro pacote.
