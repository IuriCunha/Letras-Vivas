# Letras Vivas: documento do projeto

Jogo de alfabetização em português do Brasil, instalado por APK em celulares e tablets Android.

## 1. Objetivo

Ajudar a criança a reconhecer letras, seus sons, sílabas e palavras, pelo **método fônico**: ao tocar uma letra, ela ouve o **som** da letra, e não o nome.

Regras dos sons:
- o som segue a posição na palavra: o C de CASA soa "k" e o S soa "z"; em ABELHA, L e H tocam juntos o som "lh";
- consoantes que se prolongam são ditas esticadas (F, S, M...); as curtas (B, P, T...) levam um "â" bem breve, pois não existem sozinhas;
- letras e sílabas são ditas devagar, com pausa entre elas (`RITMO` em `ferramentas/gerar_sons.py`);
- sílabas são ditas como sílabas, nunca soletradas.

Princípios:
- sem cronômetro e sem pontuação negativa;
- o erro apenas devolve a letra ao lugar;
- comemoração a cada acerto;
- sessões curtas, de uma letra do alfabeto por vez;
- sem anúncios, compras, cadastro ou coleta de dados.

O Endless Reader (Originator) é só referência de mecânica e pedagogia. Nome, visual, sons e textos são próprios.

## 2. Ciclo de cada palavra

1. A palavra aparece completa e é falada.
2. As letras se espalham pela tela.
3. A criança arrasta cada letra até o contorno, ouvindo o som dela ao tocar.
4. A palavra é falada por sílabas e depois inteira (BO - LA, BOLA).
5. Uma animação curta mostra o significado, com uma frase simples.

No fim da fase há uma comemoração, com a opção de parar ou continuar.

## 3. Fases

- **Nível 1:** 26 fases, de A a Z, com palavras de até 6 letras.
- **Nível 2:** o alfabeto de novo, com palavras de 7 letras ou mais.
- Todas as fases ficam liberadas.
- **Seta vermelha:** fica sempre no mesmo lugar, à direita. Durante a palavra fica cinza e travada; só libera, pulsando, quando a palavra é completada e a frase termina.
- **Botão de voltar:** disponível o tempo todo; no jogo, pergunta antes de sair (também no voltar do Android).
- Quem toca em jogar recebe um **sorteio**: uma palavra por letra, de A a Z, primeiro do nível 1 e depois do nível 2. As palavras só se repetem depois de todas as da letra saírem. O botão de quadradinhos abre o alfabeto para escolher uma letra e jogar todas as palavras em ordem; a estrela troca de nível.
- Há comemoração a cada 5 letras no sorteio, ao fim de cada letra no nível 1 e a cada 4 palavras no nível 2.

### Nível 1

| Letra | Palavras | Letra | Palavras |
|---|---|---|---|
| A | ASA, AVIÃO, ABELHA | N | NAVE, NINHO, NUVEM |
| B | BOLA, BOLO, BANANA, BONECA | O | OVO, OLHO, OVELHA |
| C | CASA, COPO, CAMA | P | PATO, PIPA, PEIXE |
| D | DADO, DEDO, DENTE | Q | QUATI, QUEIJO, QUADRO |
| E | EMA, ESCADA, ESCOVA | R | REI, RATO, RODA |
| F | FOCA, FADA, FITA | S | SOL, SAPO, SAPATO |
| G | GATO, GALO, GELO | T | TATU, TREM, TOMATE |
| H | HIENA, HARPA, HORTA | U | UVA, URSO, UNHA |
| I | ILHA, IGLU, IOIÔ | V | VACA, VELA, VASO |
| J | JIPE, JACA, JANELA | W | WAFFLE |
| K | KIWI, KART | X | XALE, XAMPU, XÍCARA |
| L | LUA, LOBO, LEÃO | Y | YOGA |
| M | MALA, MESA, MACACO | Z | ZERO, ZEBRA, ZÍPER |

### Nível 2 (uma palavra por letra, para começar)

ABACAXI, BORBOLETA, CACHORRO, DINOSSAURO, ELEFANTE, FORMIGA, GALINHA, HIPOPÓTAMO, IOGURTE, JOANINHA, KETCHUP, LARANJA, MORANGO, NATAÇÃO, ORQUÍDEA, PIRULITO, QUADRADO, RELÓGIO, SORVETE, TARTARUGA, UNICÓRNIO, VASSOURA, WINDSURF, XILOFONE, YAKISOBA, ZOOLÓGICO.

## 4. Etapas

Cada etapa termina com um APK para teste.

| Etapa | O que entra | O que testar | Situação |
|---|---|---|---|
| 1 | App abrindo no aparelho, ASA jogável, voz do Google | Instalar, ouvir, arrastar e encaixar | Aprovada |
| 2 | Ciclo completo da fase A: sílabas, animação, frase, comemoração | Sílabas, figuras, frase e botões | Aprovada, com correção de sons pedida |
| 3 | Sons pelo método fônico, painel do alfabeto e fases B a F | Som de cada letra e sílaba, painel, fases novas | Entregue; sons a ajustar |
| 4 | Fases G a P | Sons, figuras e frases novas | Pronta, aguardando teste |
| 5 | Fases Q a Z | Sons, figuras e frases novas | Pronta, aguardando teste |
| 6 | Nível 2, com palavras maiores | Leitura e encaixe de palavras longas | Pronta, aguardando teste |
| 7 | Área do adulto (voz, velocidade e volume), créditos e guia para gerar e instalar o APK | Ajustes e o guia completo | A fazer |

## 5. Forma de trabalho

1. Uma etapa por vez, com teste e aprovação. As etapas 4 a 6 foram reunidas a pedido, para testar todas as palavras juntas.
2. Correções pedidas no teste entram na etapa seguinte, antes das novidades, ou em um APK extra se forem urgentes.
3. Antes de cada entrega: teste automático com toques simulados em telas de celular e tablet, conferência das imagens e do APK assinado.
4. O que não puder ser verificado sem um aparelho real, como o resultado da voz, é avisado na entrega.
5. Mudança de escopo é combinada antes e registrada neste documento.
6. Cada etapa vira um commit no GitHub.

## 6. Como o app é feito

| Parte | Onde fica |
|---|---|
| Jogo (HTML, CSS, JavaScript) | `app/src/main/assets/www/` |
| Palavras, sílabas e frases | `app/src/main/assets/www/palavras.json` |
| Sons das letras, sílabas, palavras e frases | `app/src/main/assets/www/sons/`, gerados por `ferramentas/gerar_sons.py` (letras e sílabas) e `ferramentas/gerar_falas.py` (palavras e frases) |
| Figuras (SVG) | `app/src/main/assets/www/imagens/` |
| App Android (tela cheia e voz) | `app/src/main/java/app/letrasvivas/` |
| Licenças e autores | `CREDITOS.md` |

- Android 7 ou superior, na horizontal, com layout que se adapta à tela.
- O jogo não acessa a internet. Só o atualizador usa a rede, para consultar e baixar versões no GitHub; por isso o app tem as permissões de internet e de instalar apps.
- Sons das letras e sílabas ficam dentro do app, porque a voz do Google soletra sílabas soltas (dizia "l-h-a") e não faz o som puro das letras. Se faltar um som, a voz do aparelho é usada como reserva.
- Palavras e frases são gravadas com a voz Supertonic (voz 0), por `ferramentas/gerar_falas.py`, e ficam dentro do app. A voz do aparelho só entra se faltar uma gravação. O app e os créditos avisam que a voz é gerada por computador.

## 7. Atualizações

- Um APK novo é instalado **por cima** do anterior, sem desinstalar, porque todos usam a mesma chave de assinatura.
- A chave fica **fora do repositório**, guardada pelo responsável pelo projeto. Sem ela não é possível atualizar o app instalado.
- Versões publicadas pela automação `.github/workflows/publicar.yml`: aba **Actions** > **Publicar versão** > **Run workflow**.
- O app consulta o GitHub no máximo uma vez por dia. Havendo versão nova, a engrenagem do início ganha um ponto vermelho; a área do adulto baixa e instala.
- O projeto não tem fins comerciais.

## 8. Ideias para mais adiante

- Aumentar o banco para no mínimo 10 palavras por letra (só quando for pedido). K, W e Y têm poucas opções em português.
- Pedidos de palavras novas chegam pelo formulário **Sugerir uma palavra**, nas Issues do GitHub.
