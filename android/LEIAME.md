# Aplicativo Android

O aplicativo abre o próprio site em tela cheia, pelo Chrome do aparelho (Trusted Web Activity). Tudo o que muda no site chega ao aplicativo
sozinho; só é preciso gerar outro `.apk` para mudar o nome, o ícone ou o endereço.

- Gerar: com o Android SDK 36 e o Gradle 8.14, `FISCALIZA_CHAVE=<arquivo .jks> FISCALIZA_SENHA=<senha> gradle -p android assembleRelease`
  e copiar `android/app/build/outputs/apk/release/app-release.apk` para `public/fiscaliza.apk`. Suba `versionCode` e `versionName`.
- A chave de assinatura não fica no repositório, que é público. Sem ela não dá para atualizar por cima: o celular exige a mesma assinatura.
- `public/.well-known/assetlinks.json` tem a impressão digital (SHA-256) da chave. Se ela não bater, o aplicativo abre com a barra de endereço.
- Antes de publicar um `.apk` novo, abra-o num Android de verdade ou no emulador (sem aceleração: `ANDROID_I_WANT_MY_TCG=yes emulator -accel off`,
  imagem `system-images;android-30;google_apis;x86_64`) e veja `adb logcat -b crash`. Assinatura certa não garante que ele abre.
