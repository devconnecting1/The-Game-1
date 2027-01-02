# Guia do projeto para o Claude

Kingshot: Construtor de Reino. Um app web (Vite, React, Three.js) que mostra o reino em 3D e
gera o lugar do Roblox (`.rbxlx`) a partir do mesmo código TypeScript. Leia este guia antes de
mudar o jogo.

## Regras do dono do projeto

- Responder em português.
- Usar só o modelo Claude Sonnet 5.6. Sem subagentes e sem outros modelos ou ferramentas de IA.
- **Não rodar nada localmente**, a única exceção é o Three.js para ver e conferir o que foi
  feito. Sem testes, lint, build, servidor ou instalação na sessão além do que o Three.js
  precisar. Ler e editar arquivos e usar git, pode. O resto roda no GitHub.
- Ao acompanhar o GitHub Actions, olhar no máximo a cada 3 minutos.
- **Juntar no `main` e publicar no Roblox só com o "sim" dele, a cada vez.**
- Mandar imagens (antes e depois) conforme cada parte fica pronta.
- Seguir o design que o jogo já tem.
- O jogo é só na horizontal, precisa funcionar bem em computador, tablet e celular, e nada
  pode ficar atrás dos botões do próprio Roblox.
- Trazer uma recomendação junto de cada mudança.
- Nomes e marcas fictícios sempre brasileiros.
- No app, nenhum ícone ou link para o GitHub. O contato é por WhatsApp.
- Atualizar a documentação no mesmo PR da mudança.

## Como a web e o Roblox se sincronizam

**Não existe sincronização ao vivo.** A web e o Roblox são dois programas separados, cada um
com o seu salvamento (web: `localStorage`; Roblox: DataStore). O que os mantém parecidos é o
código:

1. Parte é **gerada** do mesmo TypeScript. Mudou o arquivo, mudou nos dois.
2. Parte é **copiada à mão** para dentro do Luau. Mudou um lado, é preciso mudar o outro.
3. Parte existe **só de um lado**.

O Roblox só muda quando o `.rbxlx` é gerado de novo e enviado (ver "Publicar").

### 1. Gerado sozinho

| Na web                                  | Vira no Roblox                         | Quem gera           |
| --------------------------------------- | -------------------------------------- | ------------------- |
| `sceneSpec.ts`, `kingdomTerrainSpec.ts` | Cenário fixo do `Workspace`            | `rbxlxBuilder.ts`   |
| `kingdomBuildingsSpec.ts`               | `KingshotPrefabs` (obras e muralha)    | `kingshotPrefabs.ts` |
| `constructionTimers.ts`                 | Tempos de obra e andaimes              | `kingshotLuau.ts`   |
| `screenTransition.ts`                   | `KingshotTela` (carregamento e troca de cena) | `rbxlxBuilder.ts` |
| `worldMapSpec.ts`                       | `KingshotMundoDados`, `…Cenario1…` e `…Chao1…` (Mundo) | `worldLuau.ts` |
| `PLOT_FOUNDATIONS` (`kingdomTerrainSpec.ts`) | Terrenos girados e caminhos no `Workspace` | `rbxlxBuilder.ts`   |
| `pineTrees.ts`                          | Pinheiros da vila, das montanhas e do Mundo | pelos dois acima    |
| `clouds.ts`                             | Folhas das nuvens (vila, borda e Mundo) | `rbxlxBuilder.ts`, `cloudLuau.ts` |
| `GATHER_RULES` e `BOT_RULES`            | Regras da coleta e do ataque           | `worldLuau.ts`      |
| `CUTAWAY_PART_PREFIXES` e `OPTIONAL_FURNITURE_PARTS` (`buildingInteriors.ts`) | O que some quando o prédio abre | `kingshotLuau.ts` |
| Produção base e móveis                  | Números do cartão "Produção automática" | `kingshotLuau.ts`  |

(Os arquivos estão em `src/game/`.)

Visual (pedido do dono):

- Árvores são só pinheiros facetados (`pineTrees.ts`): quatro formatos e três tons. Plantas,
  feno e arbustos são blocos. Não usar árvore redonda, amarela nem formas circulares na
  vegetação e nas roças.
- As manchas do chão são **círculos** (o dono pediu para manter): verde escuro sob as matas,
  oliva em volta das roças e garimpos. Na Base as das matas são fixas (`WOOD_PATCHES`). No
  Roblox, o gramado do Mundo é compensado no cliente (`worldLuau.ts`) para ficar como na web.
- Contorno de desenho em tudo que tem altura; chão, estradas e o capim miúdo ficam sem. No
  Roblox, peça nova da vila com altura precisa entrar em `isScenery` (`rbxlxBuilder.ts`); no
  Mundo, detalhe miúdo entra em `WORLD_MIUDEZAS`.
- Construções não olham todas para o mesmo lado: cada uma vira para a rua que a serve (`yaw` em
  `PLOT_DEFINITIONS`, copiado para `PLOT_DEFS` no Luau). O terreno gira junto e um caminho em
  curva sai da porta até a rua (`PLOT_FOUNDATIONS` em `kingdomTerrainSpec.ts`: tamanho, porta e
  ponto de chegada). Mudou um prédio de lugar ou de giro, ajuste o ponto de chegada;
  `villagePaths.test.ts` acusa caminho solto, terreno em cima de rua e prédio na montanha.
- Mapa do Mundo: abre no Castelo 5 (`WORLD_UNLOCK_KEEP_LEVEL`, `kingdomState.ts`). O botão fica
  trancado antes disso, na web e no Roblox, e o servidor recusa o envio de equipes e ataques.
- Peça colorida de telhado ou bandeira precisa de cor de telhado do `KPAL` (ou azul real, na
  bandeira) em todos os estágios; senão o tema do Castelo não pinta.
- Nuvens (pedido do dono): realistas, nunca discos ou bolas. São placas invisíveis com
  `Texture` (`cloud` na peça); a web desenha a textura por ruído e o Roblox usa a de fumaça
  que vem no programa (`rbxasset`), então o desenho dos gomos não é idêntico nos dois.
- O cenário e as manchas do chão do Mundo vão em módulos numerados, por causa do limite de
  200 mil caracteres por script.
- O Mundo tem 6400 studs de lado (`WORLD_HALF`). Web e Roblox só montam o que está perto da
  câmera.
- As bases (12 jogadores e 60 Bots) são sorteadas por servidor: um jogador e cinco Bots em
  cada um de 12 pedaços do mapa, um por setor, longe de montanha e de lugar. A regra está em
  `drawBases` (`worldMapSpec.ts`) e é repetida em `gatherLuau.ts` (atributo `MundoBases`).
  O mato embaixo das bases sai depois (`clearAroundBases` na web, `buildScenery` no Roblox).
  Nada pode contar com a posição de uma base antes do sorteio.
- As divisas das regiões são onduladas (`getRegion`), com uma faixa misturada; a mesma conta
  está em `regionAt` (`worldLuau.ts`): mude os dois.
- Interiores: Cozinha, Abrigo, Quartel e Castelo (Salão do Trono) abrem ao tocar (sem telhado) e
  têm quatro móveis cada.
  No Quartel os móveis dão poder e vagas no lote de treino; a janela de tropas abre pelo botão
  **Treinar** do painel, e a aba **Interior** volta. Peça nova do Quartel que fica do 2º andar
  para cima precisa de um prefixo de `CUTAWAY_PART_PREFIXES.barracks`.
- Castelo: o toque no prédio abre o salão; **Visão Geral** abre a janela de status e evolução, e
  **Interior** volta. Atalhos (guia, obras, recomendações) abrem a janela direto. Os móveis dão
  ouro, comida e poder. Peça nova acima das paredes do salão precisa de um prefixo de
  `CUTAWAY_PART_PREFIXES.keep`.
- Reaproveitar o que não muda: a vegetação vem de blocos prontos por região
  (`buildTile`/`expandBlock` em `worldMapSpec.ts`), repetidos com giro. A conta de
  `expandBlock` é repetida no Roblox (`buildScenery` em `worldLuau.ts`): mude os dois. Quando
  só um reino muda, redesenhe os lugares (`redrawPlaces`), não o bloco inteiro.

Cuidados:

- O Roblox guarda cada obra em **5 desenhos**, um por estágio (níveis 1, 5, 10, 15 e 20). O
  desenho em `kingdomBuildingsSpec.ts` só pode depender do estágio (`getVisualTier`), nunca do
  nível exato.
- Peça com `plotId` não entra no cenário fixo: o Roblox desenha pelo prefab, só para o jogador.
- Peça nova da muralha precisa de um nome coberto por `MUTABLE_WALL_PREFIXES`
  (`rbxlxBuilder.ts`) e pela limpeza no começo do servidor (`kingshotLuau.ts`). Hoje
  `CastleMerlon` e `CastleButtress` não estão cobertos. Não aparece porque o que se publica é o
  reino inicial, que só tem a cerca.
- Forma nova (além de bloco, `wedge`, `cylinder`, `ball`) precisa ser ensinada à web, ao
  `.rbxlx`, aos prefabs e ao Mundo.
- Cor de telhado e bandeira: muda pelo nível do **Castelo** (`castleTheme.ts`). Telhado novo
  precisa de um nome que `themeRole` reconheça e das cores de telhado do `KPAL`. No Roblox a
  linha do prefab leva `t=N` e o cliente pinta com `_themes[_tier]`.
- Espaço próprio: árvore, pedra e planta que atravessam algo fixo são retiradas na montagem
  (`overlap.ts`). Objeto de várias peças deve ser criado dentro de `b.group(...)`. Muralha e
  montanha não se atravessam; `overlap.test.ts` acusa no PR.

### 2. Copiado à mão: mude os dois lados

Quase tudo abaixo está em `src/game/kingshotLuau.ts`, às vezes **duas vezes** (no servidor,
`buildKingshotServerLuau`, e no cliente, `buildKingshotClientLuau`).

| Na web                                              | No Luau                                                |
| --------------------------------------------------- | ------------------------------------------------------ |
| `PLOT_DEFINITIONS` (`kingdomState.ts`)              | `PLOT_DEFS` (servidor e cliente)                       |
| `TOWER_SPECS`, `RESOURCE_PLOT_SPECS`, `TROOP_SPECS` | `TOWER_STATS`, `RESOURCE_STATS`, `TROOP_STATS`         |
| `INTERIOR_FURNITURE` (`buildingInteriors.ts`)       | `INTERIOR_FURNITURE`, `CLIENT_INTERIOR_FURNITURE`      |
| `getUpgradeCost`, `getVisualTier`, níveis liberados | funções e constantes com o mesmo papel                 |
| Produção e poder (`computeKingdomTotals`)           | `computeResourceRatesPerMinute` e o `0.22` do cartão   |
| Primeiros passos (`REQUIRED_BASE_RESOURCE_PLOTS`)   | `REQUIRED_BASE_RESOURCES` e `CLIENT_REQUIRED_BASE_RESOURCES`      |
| Câmera da vila (`cameraLimits.ts`)                  | `CAM_*` e `FREE_CAM_*` no cliente                      |
| Câmera do Mundo (`components/WorldViewport.tsx`)    | `MIN_DIST`, `MAX_DIST`, `FOV` em `worldLuau.ts`        |
| Nuvens do Mundo (`worldCloudAt`, `borderBankAt`)    | `Nuvens.update` e `montarBanco` em `cloudLuau.ts`      |
| Dia e noite, postes, nuvens (`dayNightCycle.ts`)    | `SKY_KEYS`, `getLampFactor`, `CLOUD_*`                 |
| Lógica da coleta e do ataque (`gathering.ts`)       | `gatherLuau.ts`                                        |
| Telas e botões (`App.tsx`, `components/`)           | HUD e janelas do cliente, escritos à parte             |

### 3. Só de um lado, ou diferente de propósito

- Visual: a web usa material de desenho e um casco escuro como contorno; o Roblox usa
  `Highlight` e não aceita shader próprio. A aparência nunca fica idêntica.
- Cores de dia e noite: os horários são os mesmos, mas cada lado tem os seus valores de luz.
- Bases dos jogadores no Mundo e ataque entre jogadores só existem no Roblox. Cada jogador
  tem uma de 12 vagas (o número fica no salvamento; o lugar é sorteado em cada servidor), no
  mesmo ponto para todos; o seu Castelo vai para a sua (`Casa` em `worldLuau.ts`) e as viagens
  contam a partir dela. Vaga sem ninguém aparece como lote livre. Na web o jogador é sempre a
  vaga 1, num sorteio guardado no aparelho (`worldHome.ts`). O tamanho do servidor no Creator Hub precisa ser 12. O servidor decide a batalha:
  leva 10% (no máximo o saque do Bot do mesmo nível), protege por 8 h quem foi saqueado, não
  deixa atacar Castelo abaixo do Nv 5 nem aliado. Os números estão em `BOT_RULES`.
- A visita de demonstração (`webVisitDemo.ts`) é só da web.
- Ranking e visita entre jogadores de verdade só existem no Roblox (DataStore); na web são
  demonstração.

### Relação entre reinos

Ninguém escolhe a relação: ela sai sozinha, nesta ordem. Mesma aliança é **aliado** (azul) e
não dá para atacar; atacar deixa **inimigo** (vermelho) até 24 h depois da batalha
(`BOT_RULES.rivalSeconds`); amigo do Roblox é **amarelo**; o resto é **neutro**. A regra está em
`resolveCastleRelation` (web) e copiada à mão em `liveRelationOf` (`worldLuau.ts`); o servidor
confere a aliança e guarda o prazo em `gatherLuau.ts`. Na web não há amigos do Roblox:
`WEB_DEMO_FRIEND_ID` faz esse papel. Os textos das recomendações do cartão vêm de
`CASTLE_REC_TEXT` nos dois lados; o desenho do cartão é escrito à parte.

## Onde a web e o Roblox divergem hoje

As que o teste de paridade conhece estão em `KNOWN_DIFFERENCES`
(`src/game/webRobloxParity.test.ts`).

1. **Poder:** a web recalcula tudo e soma o bônus da muralha (600 + 450 por estágio). O Roblox
   vai somando a cada ação e não soma esse bônus do mesmo jeito. O teste não cobre.
2. **Alcance das torres:** web 42, 56 e 48; Roblox 52, 66 e 58. Nenhum lado usa no jogo ainda.

## Como conferir antes de ver no Roblox

1. **Three.js (a única coisa que se roda na sessão):** renderize a cena para ver peças, posições,
   tamanhos e cores, e mande as imagens. Isso **não** confere o Luau, as telas, a luz do Roblox
   nem o toque.
2. **Pull request:** o workflow **Testes** roda testes (com a paridade), compila o Luau, roda
   lint e build e gera o `.rbxlx` sem publicar. O check que resume é o `ci-ok`.
3. **Studio:** em **Publicar no Roblox**, escolha a branch e **Saved**, abra o lugar no Studio,
   aperte Play e olhe o Output (mensagens `[Kingshot]`). Só o dono publica ou manda publicar.

**O CI compila o Luau, mas não o executa.** Ele é texto dentro do TypeScript:
`scripts/check-luau.ts` pega erro de sintaxe (no PR e antes de publicar); erro de lógica só
aparece no Studio. Cuidado com `${` e barras invertidas dentro desses textos: um `\n` do Luau
se escreve `\\n` no TypeScript.
Os testes de `rbxlxBuilder.test.ts` procuram trechos exatos do Luau. Pelo histórico, o topo do cliente está perto do limite de variáveis
locais do Luau: ponha código novo dentro de `do ... end`.

### O que o teste de paridade cobre

`src/game/webRobloxParity.test.ts` lê o que o gerador escreve e compara com a web: cenário fixo
(peças, posições, tamanhos, cores), obras em todos os níveis, muralha, torres, recursos, tropas,
móveis, terrenos, custos, produção, câmeras, horários de dia e noite, postes, nuvens, Mapa do
Mundo e regras da coleta e do ataque.

`src/game/screenParity.test.ts` confere as telas que já foram igualadas: linhas do "Bônus da
Cidade" (a lista é `CITY_BONUS_LABELS`), a barra do topo no Mundo, o "Ouro/h" da volta ao jogo
e contornos que riscam o texto. Ao igualar outra tela, acrescente a conferência ali.

Não cobre: o comportamento dos scripts, o desenho das telas, as cores de luz, rotação no cenário
fixo e no Mundo, nem uma constante nova que ninguém ligou ao teste. Ao copiar um valor novo para
o Luau, **acrescente a comparação no teste**. Se ele falhar, corrija o lado errado; não aumente a
lista de diferenças para passar.

## Publicar

Manual, na aba **Actions**, workflow **Publicar no Roblox**:

- **Saved:** salva a versão no Roblox sem mostrar aos jogadores. Vale para qualquer branch.
- **Published:** publica para os jogadores. Só a partir do `main`.

A publicação troca o lugar inteiro pelo reino inicial gerado pelo código; o que foi editado só
no Studio se perde. Usa os segredos `ROBLOX_API_KEY`, `ROBLOX_UNIVERSE_ID` e `ROBLOX_PLACE_ID`
do repositório. Nunca escreva o valor deles em arquivo, conversa ou log. O servidor local
(`server.ts`) também tem uma rota que publica; ela vale a mesma regra: só com o sim dele.

Cada jogador tem o progresso salvo em DataStore (`KingshotPlayerSave_v1`, `KingshotColeta_v1`).
Ao mudar o formato, leia os salvamentos antigos sem perder nada.

## Outros cuidados

- O projeto nasceu no AI Studio, que não puxa as mudanças sozinho: reimporte antes de continuar
  por lá.
- Antes de começar, veja os PRs abertos: `kingshotLuau.ts`, `App.tsx` e
  `BaseplateViewport.tsx` costumam ser mexidos por várias frentes ao mesmo tempo.
