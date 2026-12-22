# Letras Vivas

Jogo gratuito de alfabetização em português do Brasil, para celulares e tablets Android.

A criança ouve a palavra, arrasta cada letra até o lugar e descobre os sons, as sílabas e o significado, com figuras animadas e frases curtas.

**[Baixar a versão mais nova](https://github.com/IuriCunha/Iuri/releases/latest)** · [Sugerir uma palavra](https://github.com/IuriCunha/Iuri/issues/new?template=nova-palavra.yml)

| Montar | Descobrir | Escolher |
|---|---|---|
| ![Letras espalhadas para montar a palavra](docs/montar.png) | ![Palavra montada, com figura e frase](docs/descobrir.png) | ![Painel com o alfabeto](docs/alfabeto.png) |

## Como é o jogo

- **Método fônico:** cada letra toca o seu som, e as palavras são faladas por sílabas (BO - LA, BOLA).
- **100 palavras** em dois níveis, de A a Z, sorteadas a cada partida ou escolhidas pelo alfabeto.
- **Sem pressão:** não há cronômetro nem pontos negativos; o erro só devolve a letra ao lugar.
- **Sem anúncios, compras, cadastro ou coleta de dados.**
- **Funciona sem internet**, com a voz em português instalada no aparelho.

## Instalar

1. No aparelho com Android 7 ou superior, [baixe o arquivo `.apk`](https://github.com/IuriCunha/Iuri/releases/latest).
2. Abra o arquivo e, se o Android pedir, autorize a instalação.
3. Se o jogo avisar que falta a voz em português, toque em **Instalar voz**.

Para atualizar, segure a engrenagem da tela inicial por 3 segundos e toque em **Procurar atualização**.

## Privacidade

O jogo não envia dados da criança. O app consulta o GitHub no máximo uma vez por dia para saber se há versão nova. As palavras e frases são faladas pelo serviço de voz do aparelho, que pode usar a internet.

## Para quem desenvolve

- `app/src/main/assets/www/`: o jogo (HTML, CSS e JavaScript), com as palavras em `palavras.json`
- `app/src/main/java/`: app Android, voz e atualizador
- `ferramentas/gerar_sons.py`: gera os sons que faltarem para palavras novas
- `./gradlew assembleRelease`: gera o APK em `app/build/outputs/apk/release/`

Etapas e forma de trabalho em [PROJETO.md](PROJETO.md). Autores e licenças de figuras, fonte e sons em [CREDITOS.md](CREDITOS.md).
