# Gato & Pinguins

Um jogo de labirinto arcade para navegador. Controle o gato, persiga os pinguins e não deixe que os ovos atrapalhem sua rota.

## Como jogar
- **Cada toque/pressionamento** nas setas ou em **W A S D** move o gato exatamente **uma casa**. Para andar várias casas, pressione repetidamente.
- Em smartphones e tablets, use as setas grandes na tela: cada toque avança uma casa. Também é possível deslizar o dedo sobre o labirinto para mover uma casa na direção do gesto.
- Os pinguins agora circulam pelo labirinto com mais velocidade e fogem com mais força quando o gato se aproxima.
- O corredor horizontal central atravessa o labirinto de uma lateral à outra; ao sair por uma borda, o personagem reaparece na borda oposta, como no Pac-Man.
- Encoste nos pinguins para capturá-los: eles derretem em uma poça gelada.
- O gato começa com **7 vidas**, mostradas como corações no HUD. Encostar em um ovo tira **1 vida** (cada ovo só causa dano uma vez); com zero vidas, a partida termina.
- Os pinguins deixam ovos pelo caminho. Cada ovo dura **5 segundos**; depois de bater nele, o ovo racha e o gato pode atravessar.

## Trilha sonora
- A música principal fica em `audio/catchase1.mp3` e toca em loop durante a partida. O volume e o liga/desliga ficam no painel abaixo do labirinto.
- Coloque o MP3 enviado com esse nome dentro da pasta `audio/` do repositório para habilitar a trilha.

## Sons
- Efeitos arcade sintetizados no próprio navegador: passos do gato, ovo sendo posto, impacto no ovo, casca quebrando, captura do pinguim, início de partida, perda de vida e fim de jogo.
- Use o botão **EFEITOS: ON/OFF** no rodapé para silenciar ou reativar os efeitos. O botão **TESTAR SOM** toca três notas diretamente no toque, para conferir o áudio do aparelho. Em iPhone/iPad, o áudio é desbloqueado pelo primeiro toque na tela ou no botão de iniciar; se o navegador suspender o áudio, toque novamente em um controle.

## Rodar
Abra `index.html` em um navegador. O jogo usa HTML5 Canvas e JavaScript puro, sem dependências ou etapa de build.

## Publicar no GitHub Pages
Em **Settings → Pages**, escolha **Deploy from a branch**, selecione **main** e **/(root)**, depois salve.
