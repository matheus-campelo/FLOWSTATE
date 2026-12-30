# Arquitetura de Sistemas — FLOWSTATE

> **Experimento do M0** · A [ADR 0002](adr/0002-parkour-rotas-e-disputa.md) documenta a ramificação de entrada para o duelo e a corrida livre. `AraraRace` e `AraraScene` compartilham as superfícies de `AraraCourse`. A HFSM e o streamer por faixas continuam no modo clássico.

**Candidato M0 de 29/12/2026.** No caminho padrão, `AraraInput` alimenta o alvo contínuo e uma intenção descartável. Em cada passo de 1/60 s, `Athlete` calcula velocidade, interpreta o contexto, resolve apoio e contato e emite eventos. `AraraRace` avança os dois atletas e interpola a chegada. A rival reproduz alvos e gestos gravados na mesma física. Em Livre o segundo corpo fica parado e oculto. Não há ajuste de tempo por resultado.

Cada atleta é dono do saldo, risco, elos, multiplicador, validade e melhor sequência. Máscaras por interação e volta impedem crédito repetido. A passagem da asa usa `qte` e o tempo físico. O pulso visual de até 50 ms altera a câmera sem parar o relógio. Pausa não executa passos. `arara-guidance.ts` lê distâncias e alcance do gesto. As duas bordas móveis de decolagem reutilizam os buffers da pista. Partículas e vetores temporários permanecem pré-alocados. As atualizações do HUD dependem da mudança de valor. Auditoria de alocações e custo térmico em aparelho continuam N/D. Ver [comandos, limites e resultados](../04-production/voo-m0/candidato.md).

Versão 0.4 — 29/12/2026. Decisões são hipóteses com critério de revisão; spike com evidência derruba qualquer uma. Engine: Three.js + Capacitor ([ADR 0001](adr/0001-engine-selection.md) aceita); sistemas abaixo são agnósticos de engine de propósito (critério de escape).

## 1. Modality State Machine (FSM)
Física/comportamento por esporte sem acoplar um ao outro: estados `ParkourState`, `SkateState`, `SurfState`, `SnowboardState`, `TransitionState` sobre o mesmo corpo. Cada estado consome um `InputBuffer` único e aplica seu `MovementProfile` (aceleração, gravidade, curva de pulo, resposta lateral, multiplicador de FOV).
- Controller **cinemático custom** por zona; colisão simples e previsível (AABB/cápsula) — runner pede justiça e determinismo, não simulação física pesada.
- **Passo fixo** de simulação desacoplado do render; input com buffer/coyote declarados ([01-core-loop-and-controls.md](../01-gdd/01-core-loop-and-controls.md)).

## 2. World & Chunk Streamer
- Chunks curados por zona com slots de entrada/saída garantidos (≥1 trilha válida, validado por teste).
- **Object pooling total:** zero alocação por frame nos caminhos quentes; nada de criar/destruir durante a corrida.
- **Biome Transition Controller:** pré-carrega o pool da próxima zona durante a atual; chunk de fronteira coreografado (a manobra de troca) sem hitch nem loading.

## 3. Pipeline visual cartoon (Hi-Fi Rush) em mobile
- **Iluminação compartilhada.** O [ADR 0003](adr/0003-iluminacao-pbr.md) registra o caminho do M0. Tanto o duelo quanto a pista clássica usam `RacePipeline`. Cada cena filtra uma única sonda RGBE local em PMREM. O sol acompanha o atleta e a luz hemisférica preenche as sombras.
- **Materiais.** As malhas sólidas usam `MeshStandardMaterial`. O albedo recebe cor sRGB e as normais usam dados lineares. Na segunda camada de UV, uma tabela ORM guarda oclusão no vermelho, rugosidade no verde e metalicidade no azul. Céu, contorno e decalques de contato têm funções específicas. As geometrias procedurais da cidade compartilham materiais e selecionam o detalhe por distância.
- **Contorno inverted hull** só em personagem/obstáculos/props de perto, com LOD por distância; alternativa de pós só se o hull estourar draw calls — decidir por medição no M0.
- Oclusão de contato sob os atletas, sombra direcional PCF, névoa exponencial na cor do horizonte e ACES com saída sRGB. O HDR em meia precisão, o antialiasing e o brilho seletivo seguem os [limites por qualidade](mobile-performance.md). A cena de corrida dispensa reflexos dinâmicos e desfoque de velocidade.

## 4. Meta-game, live ops e A/B
Estado local primeiro (offline funciona, live ops degrada com graça); **config remota** para tuning de negócio; eventos de analytics com nome/propriedades/pergunta registrados; A/B com atribuição por instalação, amostra mínima e métrica primária declaradas antes.

## 5. Estrutura de código (prevista, rota web)
```
game/                # projeto da engine (após ADR 0001)
src/
├── core/            # loop, input touch, câmera, estado, config remota
├── track/           # chunks, gerador, zonas, transições
├── modes/           # parkour/ skate/ surf/ snowboard (FSM)
├── character/       # animação procedural, cosméticos
├── meta/            # missões, moedas, passe, ranking, eventos
├── monetization/    # ads, IAP, remove-ads
├── analytics/       # eventos, funil, A/B
├── render/          # iluminação PBR, contorno, céu, presets
└── ui/              # HUD, menus, resultado, loja
```
Um dono por sistema; comunicação por eventos/contratos tipados. Se o critério de escape da ADR 0001 disparar (migração para Unity), a estrutura equivalente vive em `game/` e este doc é atualizado no mesmo PR.

## Sistemas — relatório Gemini 29/12/2026 (independente de engine)

- **HFSM em 2 camadas:** máquina superior de modalidade (parkour/skate/surf/snowboard/transição) injeta perfil físico; sub-máquina locomotora (grounded/airborne/slide/grind-wallrun/stumble/dead). Blackboard desacoplado + event bus: estados leem sensores e comandam movimento/animação; testável sem cena.
- **Gerador determinístico com validação de solvabilidade** (máscaras de faixa + fórmulas físicas + simulador CI de 10k chunks/esporte) — detalhe em [02-modalities-spec.md](../01-gdd/02-modalities-spec.md).
- **Offline-first com outbox:** núcleo 100% offline; ganhos/missões em fila local encriptada, sync por delta com validação no servidor ao reconectar; IAP e ligas exigem conexão. Economia orientada a dados (catálogos remotos com cache versionado), transações idempotentes com validação de recibo server-side.
- **Integridade de placar sem servidor em tempo real:** digest da corrida (semente, duração, distância, transições, combo máx., picos de velocidade) + sanity check físico no servidor antes de gravar.
- **Wrappers por interface** para ads/IAP/backend/analytics/leaderboard — troca de provedor sem tocar gameplay. Um único SDK de mediação por binário.
