# Letras Vivas

Etapas, regras e forma de trabalho: [PROJETO.md](PROJETO.md).

Jogo de alfabetização em português do Brasil para Android (celular e tablet).

- `app/src/main/assets/www/` — o jogo (HTML, CSS, JavaScript)
- `app/src/main/assets/www/palavras.json` — palavras e sílabas
- `app/src/main/assets/www/sons/` — sons das letras e sílabas (método fônico)
- `ferramentas/gerar_sons.py` — gera os sons que faltarem para palavras novas
- `app/src/main/java/` — app Android mínimo: tela cheia e voz do Google

Gerar o APK: `./gradlew assembleRelease` (sai em `app/build/outputs/apk/release/`).
