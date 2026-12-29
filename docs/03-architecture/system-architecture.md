# Arquitetura de Sistemas — FLOWSTATE

Versão 0.4 — 29/12/2026. Decisões são hipóteses com critério de revisão; spike com evidência derruba qualquer uma. Engine: [ADR 0001](adr/0001-engine-selection.md) (recomendação Three.js + Capacitor, decisão após benchmark M0).

## 1. Modality State Machine (FSM)
Física/comportamento por esporte sem acoplar um ao outro: estados `ParkourState`, `SkateState`, `SurfState`, `SnowboardState`, `TransitionState` sobre o mesmo corpo. Cada estado consome um `InputBuffer` único e aplica seu `MovementProfile` (aceleração, gravidade, curva de pulo, resposta lateral, multiplicador de FOV).
- Controller **cinemático custom** por zona; colisão simples e previsível (AABB/cápsula) — runner pede justiça e determinismo, não simulação física pesada.
- **Passo fixo** de simulação desacoplado do render; input com buffer/coyote declarados ([01-core-loop-and-controls.md](../01-gdd/01-core-loop-and-controls.md)).

## 2. World & Chunk Streamer
- Chunks curados por zona com slots de entrada/saída garantidos (≥1 trilha válida, validado por teste).
- **Object pooling total:** zero alocação por frame nos caminhos quentes; nada de criar/destruir durante a corrida.
- **Biome Transition Controller:** pré-carrega o pool da próxima zona durante a atual; chunk de fronteira coreografado (a manobra de troca) sem hitch nem loading.

## 3. Pipeline visual cartoon (Hi-Fi Rush) em mobile
- **Toon shader custom** (ShaderMaterial/onBeforeCompile): 2–3 bandas via ramp/step sobre N·L, sombra colorida por zona, sem PBR completo; cor chapada por material/vértice.
- **Contorno inverted hull** só em personagem/obstáculos/props de perto, com LOD por distância; alternativa de pós só se o hull estourar draw calls — decidir por medição no M0.
- Sombra blob/contato ou direcional baixa resolução de borda dura; céu/fundo em bandas + névoa colorida por zona; **pós mínimo** (sem bloom pesado).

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
├── render/          # toon shader, contorno, céu, presets
└── ui/              # HUD, menus, resultado, loja
```
Um dono por sistema; comunicação por eventos/contratos tipados. Se a ADR 0001 fechar em Unity/Godot, a estrutura equivalente vive em `game/` e este doc é atualizado no mesmo PR.
