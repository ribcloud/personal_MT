# Android — Finanças MT

App nativa em Kotlin + Jetpack Compose (tema Cosmic Dark), offline-first, com o
mesmo log de operações da web (`docs/SYNC.md`).

- **Pacote:** `mz.ribcloud.financasmt`
- **minSdk:** 26 (Android 8.0) · **targetSdk/compileSdk:** 35
- **Código:** `android/app/src/main/java/mz/ribcloud/financasmt/`
  - `data/ops/Ops.kt` + `Json.kt` — projeção determinística (port de `src/lib/ops.ts`)
  - `data/local/AppDatabase.kt` — Room (`ops` + `meta`) como fonte de verdade/outbox
  - `data/sync/SyncManager.kt` — sync write-once em `users/{uid}/ops/{opId}` + migração
  - `data/repo/Commands.kt` — comandos que emitem ops (mesmos tipos/payloads da web)
  - `update/UpdateRepository.kt` — verificação, download, SHA-256 e instalação do APK
  - `ui/screens/*` — Login, Dashboard, Transações/Carteiras, Dívidas, Metas, Orçamentos, Recorrentes, Conta
- **Testes de projeção:** `android/app/src/test/java/mz/ribcloud/financasmt/OpsProjectionTest.kt`

## Atualização in-app (fora da Play Store)

1. A app consulta `https://github.com/ribcloud/personal_MT/releases/latest/download/latest.json`
   (no arranque, a cada 12h via WorkManager e no botão "Procurar atualização").
2. Se `versionCode` > `BuildConfig.VERSION_CODE`, mostra diálogo + notificação.
3. "Atualizar" descarrega o APK da Release, verifica o SHA-256 e abre o instalador
   do Android (é preciso permitir "Instalar apps desconhecidas" para a Finanças MT).
4. A primeira instalação é manual (APK da Release); depois o próprio app atualiza-se.

## Assinatura e release

Repository secrets (GitHub → Settings → Secrets and variables → Actions):

| Secret | Conteúdo |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | keystore `.jks` em base64 (uma linha) |
| `ANDROID_KEYSTORE_PASSWORD` | password do keystore |
| `ANDROID_KEY_ALIAS` | `financasmt` |
| `ANDROID_KEY_PASSWORD` | password da chave |

O keystore de release (RSA 4096, PKCS12, validade 30 anos) está guardado fora do
repositório em `C:\Users\User\financas-mt-keys\` — **não perder**. A mesma chave
tem de assinar todas as versões futuras.

Publicar uma versão:

```bash
git tag android-v1.0.0
git push origin android-v1.0.0
```

O workflow `Android Release` testa, compila o APK assinado, verifica a assinatura,
gera `latest.json` (versionCode, versionName, apkUrl, sha256, size, notes) e
publica a GitHub Release com os dois ficheiros. O workflow `Android CI` corre em
cada push para `android/**` e publica um APK debug como artifact.

Também é possível lançar o release à mão: Actions → Android Release → Run workflow
(`version_name`, `version_code`, `notes`).
