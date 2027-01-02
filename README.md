# Kingshot: Construtor de Reino para Roblox

App web que mostra o reino em 3D e gera o lugar do Roblox (`.rbxlx`).

## Visual de desenho e mapa

- **Formas:** além do bloco, a cena usa rampa (`wedge`), cilindro em pé (`cylinder`) e
  esfera (`ball`). A web e o Roblox saem do mesmo código (`PartBuilder`, campo `shape`).
- **Contorno:** em tudo que tem altura, na web e no Roblox, em qualquer aparelho. Chão,
  estradas e o capim miúdo ficam sem. Na web é um casco escuro em volta de cada peça; no
  Roblox é um `Highlight` por construção e um para o cenário (o Roblox mostra até 255).
- **Árvores e plantas:** só pinheiros facetados, em quatro formatos (de sempre, alto, largo
  e novo) e três tons de verde (`pineTrees.ts`). Arbustos, feno e repolhos são blocos; nada
  redondo na vegetação. As manchas do chão são círculos.
- **Luz:** na web, material de desenho com três degraus; no Roblox, só peças lisas, cor
  mais viva e menos névoa (o Roblox não aceita shader próprio).
- **Vila:** caminhos curvos de terra em dois anéis em volta do castelo, cada construção virada
  para a rua dela, com um caminho da porta até lá.
- **Vale fechado:** fora da área jogável o chão vira planalto, com poucas rochas grandes de
  contorno irregular (caixas e rampas deitadas), topo claro chanfrado, contrafortes
  inclinados, pedras e pinheiros no pé (`kingdomMountains.ts`).
- **Neblina:** quanto mais longe, mais a cor das rochas some na névoa, e sete camadas
  translúcidas com tufos de nuvem na borda escondem o fim do mapa, na web e no Roblox.
- **Nuvens:** cúmulos com relevo, feitos de folhas deitadas com textura, que passam devagar
  com a sombra no chão e ficam transparentes sobre os prédios (`clouds.ts`).
- **Cores:** montanhas de pedra cinza quente com topo quase branco, paredes claras e neutras
  e chão em quatro verdes em manchas (claro no aberto, médio na vila, escuro nas matas e ao
  pé das montanhas, oliva nas roças).
- **Faixas de nível:** telhados e bandeiras mudam a cada 5 níveis do Castelo: palha, telha,
  azul, verde e dourado (`castleTheme.ts`).
- **Espaço próprio:** árvore, pedra e planta não atravessam montanha, muralha, estrada,
  terreno ou roça, e a muralha para encostada na rocha (`overlap.ts`, conferido no PR).
- **Vida no campo:** plantações, feno, lenha e barracas (`kingdomVillageProps.ts`).
- **Dia e noite:** luar azul claro, postes com luz quente e janelas acesas.
- **Celular e tablet:** sem raios de sol, sem sombra no cenário e sem vegetação miúda
  no Roblox; menos pixels e sombra menor na web.
- **Só na horizontal:** no Roblox, `ScreenOrientation = LandscapeSensor`; na web, um aviso
  pede para girar o aparelho.
- **Barra do topo (Roblox):** começa depois dos botões oficiais e do recorte da câmera do
  celular, medindo a faixa livre (`ScreenInsets.TopbarSafeInsets`).

## Mapa do Mundo

O botão **Mundo** (canto de baixo, à direita) sai do Castelo para um mapa grande, visto de
cima: arraste para andar, aproxime com pinça ou roda do mouse e toque num lugar para ver
nome, nível e coordenadas. **Castelo** volta para a vila e **Meu reino** centraliza no seu. Na
pinça (no Mundo e na vila), o ponto do chão entre os dois dedos fica parado sob eles.

- **Tamanho:** 6400 × 6400 studs, cinco regiões (Campos Gerais, Serra da Pedra Alta, Mata
  das Araucárias, Cerrado do Ipê e Chapada Seca), ruínas, roças, garimpos, acampamentos e
  criaturas (anta, queixada, lobo-guará e onça-pintada) com nível.
- **Dados:** `src/game/worldMapSpec.ts` vale para a web e o Roblox e sempre gera o mesmo
  mapa. A web está em `src/components/WorldViewport.tsx`; o Roblox, em
  `src/game/worldLuau.ts` (scripts `KingshotMundo`, `KingshotMundoDados` e os numerados `KingshotMundoCenario1…` e
  `KingshotMundoChao1…`, porque um script do Roblox aceita menos de 200 mil caracteres).
- **Jogadores:** até 12 no mesmo servidor, cada um na sua vaga, vista no mesmo ponto por
  todos; vaga sem ninguém é um lote livre. Configure o tamanho do servidor como 12 no
  Creator Hub.
- **Bases Bot:** 60, de níveis 2 a 25.
- **Posições sorteadas:** cada servidor sorteia onde ficam as 72 bases, uma por setor do
  mapa, sem encostar em montanha ou lugar, nunca coladas e sem região vazia. Perto de cada
  jogador há Bots de todas as forças. Na web o sorteio é um por aparelho.
- **Desempenho:** no Roblox as peças são criadas só no aparelho do jogador, em blocos de
  128 studs perto da câmera; na web, em grupos instanciados de 256 studs. A vegetação vem de
  blocos prontos repetidos, o que saiu da tela há pouco fica guardado para voltar, e celular
  e tablet não montam capim miúdo, flores e cogumelos.
- **Seu reino:** cinco versões, uma a cada 5 níveis do Castelo (casa de palha, casarão,
  fortaleza, cidadela e palácio), sem torres nos cantos.
- **Regiões:** cada uma tem a sua mistura de pinheiros e de detalhes no chão: Campos Gerais
  abertos e claros, com flores; Mata das Araucárias fechada e escura, com tocos, troncos e
  cogumelos; Serra com pinheiros altos e pedras; Cerrado com árvores claras e capim dourado;
  Chapada com pouca árvore, pedra e capim seco.
- **Trocas de cena:** a tela do carregamento de entrada cobre tudo antes de a cena mudar
  (ir ao Mundo, voltar e visitar uma base). Ao sair de uma visita, o jogador volta ao mesmo
  ponto e à mesma base do Mundo; visita aberta pelo Placar volta para o Placar.
  Tempos e desenho em `src/game/screenTransition.ts`.
- **Borda:** neblina e bancos de nuvem fecham o mapa e a câmera tem limite, então não dá para
  ver o vazio em volta.
- **Nuvens:** poucas nuvens passam sobre o mapa, mais transparentes no centro da tela e com o
  zoom perto. Todos os jogadores veem as mesmas nos mesmos pontos.
- **Dia e noite:** o mesmo ciclo da vila; de noite as janelas do seu reino acendem.
- **Coleta:** toque numa roça (Comida) ou num garimpo (Ouro) e envie uma equipe. A carroça
  vai, trabalha e volta; a carga entra no reino, mesmo se você sair do jogo nesse meio tempo.
  São 1 equipe (Castelo 1 a 4), 2 (5 a 14) ou 3 (15 em diante), e o lugar descansa 5 minutos
  depois. Regras em `src/game/gathering.ts`; no Roblox, o Script `KingshotColeta` (DataStore
  `KingshotColeta_v1`) decide os tempos e entrega a carga.
- **Bases Bot:** dez castelos vermelhos com nome e nível, de 2 (perto) a 25 (longe). O ataque
  usa o seu exército inteiro como uma equipe (uma por vez) e só sai se a força das tropas for
  igual ou maior que a da base; vencendo, o saque de Ouro e Comida chega na volta, sem perder
  soldados. A base descansa 10 minutos. Regras em `src/game/gathering.ts` (`BOT_RULES`).
- **Ainda não faz:** atacar criaturas, acampamentos e outros jogadores.

## Testes

Rodam sozinhos em cada pull request e em cada envio para o `main` (workflow **Testes**):
testes, lint, build e a geração do arquivo do Roblox sem publicar.
Os testes também compilam todo o código Luau do arquivo com o compilador oficial
(`scripts/check-luau.ts`), antes de juntar e de novo antes de publicar: um erro de sintaxe
só apareceria no console do Roblox, com o jogo já no ar.
O check que resume tudo é o `ci-ok`.

## Publicar no Roblox

A publicação é manual. Na aba **Actions**, abra **Publicar no Roblox**, clique em
**Run workflow**, escolha a branch e o tipo:

- **Saved:** salva a versão no Roblox sem mostrar aos jogadores.
- **Published:** publica para os jogadores.

Recomendado: enviar primeiro como **Saved**, conferir no Studio e depois publicar.

Para conferir uma mudança antes de juntar, escolha a branch dela com **Saved** e abra o
lugar no Studio. **Published** só funciona a partir da `main`.

O envio substitui o lugar inteiro pelo reino inicial gerado pelo código. O que foi
editado só no Studio não é mantido.

### Segredos do repositório

| Nome                 | O que é                    |
| -------------------- | -------------------------- |
| `ROBLOX_API_KEY`     | Chave da Open Cloud        |
| `ROBLOX_UNIVERSE_ID` | ID da experiência (jogo)   |
| `ROBLOX_PLACE_ID`    | ID do lugar dentro do jogo |

A chave precisa da API **universe-places** com a operação **Write** para este jogo.
Os servidores do GitHub mudam de IP, então deixe a chave sem restrição de IP.

## Capturas de tela

A pasta `public/assets/aistudio` (envios do AI Studio) não entra no repositório
nem no site publicado.

## Editando no AI Studio

Antes de continuar no AI Studio, importe o projeto do GitHub outra vez, para um envio
de lá não desfazer o que foi mudado aqui.
