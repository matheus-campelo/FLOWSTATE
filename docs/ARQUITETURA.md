# Arquitetura — FLOWSTATE

Versão 0.3 — 29/12/2026 (pivot mobile). Decisões são hipóteses com critério de revisão; spike com evidência derruba qualquer uma.

## 1. Rota técnica: avaliação honesta

| Rota | Prós | Contras |
|---|---|---|
| **Three.js + Capacitor (WebView)** ✅ recomendada p/ começar | Reaproveita a stack já decidida; um código iOS/Android/web; iteração e A/B rápidos (web build = teste instantâneo); Three.js maduro para o visual alvo | WebView tem teto de performance e latência de touch piores que nativo; risco de rejeição/review mais chato na App Store se parecer "site embrulhado" (mitigável com plugins nativos reais: ads, IAP, haptics, notificações); GC/JIT podem dar hitch |
| React Native (+ engine 3D) | UI/meta-game nativos bons | 3D de jogo em RN é ecossistema fraco (expo-gl etc.); vira dois mundos (RN + engine) sem ganho no gameplay |
| **Unity** | Padrão da indústria mobile: performance, ads/IAP/analytics maduros, ASO/builds provados, contratação fácil | Troca de stack e linguagem (C#); build/peso maiores; licença e termos a acompanhar; iteração mais lenta que web |
| Godot mobile | Grátis, leve, exporta iOS/Android | Ecossistema de ads/IAP/analytics mobile menor; time já saiu do Godot no pivot |
| PWA empacotada (TWA etc.) | Barata | Lojas tratam pior; iOS praticamente inviável como canal principal |

**Recomendação: Three.js + Capacitor**, com o jogo desenhado para caber no teto da WebView (orçamento abaixo) e plugins nativos para tudo que é loja (ads, IAP, push, haptics, review prompt).

**Critério de troca (escrito antes, vale no M0/M1):** migrar para Unity se, em aparelho médio de referência (ex.: Galaxy A54 / iPhone 12), qualquer um destes falhar após tuning sério:
- 60 fps estáveis (p95 de frame ≤ 16,7 ms) na zona mais pesada, sem hitch perceptível;
- latência touch→resposta visual comparável a runner nativo em teste cego de feel;
- tamanho inicial ≤ 150 MB e abertura até jogar ≤ 5 s;
- ads/IAP/analytics funcionando sem gambiarra que ameace review das lojas.

Trocar no M1 custa semanas; trocar depois do soft launch custa o projeto. Por isso o M0 roda **no celular desde o primeiro dia** — nada de "otimiza depois".

## 2. Stack

| Camada | Escolha | Por quê |
|---|---|---|
| Render | **Three.js** (WebGL2; WebGPU onde a WebView suportar, como bônus) | WebGL2 é o denominador comum mobile; feature que só existe em WebGPU não pode ser estrutural |
| Empacotamento | **Capacitor** | WebView nativa + plugins (ads, IAP, push, haptics) |
| Linguagem | **TypeScript** estrito | Jogo + meta-game + live ops sem tipos vira lama |
| Build | **Vite** | Dev rápido; build web serve para teste/A/B |
| Testes | **Vitest** + simulação determinística | CI desde o dia 1 |
| Assets | GLB (meshopt) + KTX2 | Tamanho e memória mobile |
| Analytics | SDK com eventos próprios (funil, retenção, A/B) — fornecedor decide no M3 | Sem métrica não há gate |
| Ads/IAP | Mediação (ex.: AdMob/equivalente) + IAP nativo via plugin | Rewarded é espinha dorsal da receita |

## 3. Simulação e pista infinita

- **Chunks procedurais:** pista montada de segmentos curados por zona (biblioteca de padrões de obstáculo validados como vencíveis), encadeados com dificuldade crescente; pooling total — zero alocação por frame nos caminhos quentes (GC hitch mata feel e retenção).
- **Movimento:** controller cinemático custom por zona (parkour/skate/surf/snow são máquinas de estado sobre o mesmo corpo); física de colisão simples e previsível (AABB/cápsula contra obstáculos), sem engine física pesada — runner pede justiça e determinismo, não simulação.
- **Passo fixo** de simulação desacoplado do render; input com buffer e janela de tolerância declarados.
- **Transição de zona:** chunk de fronteira coreografado (a manobra de troca) com pré-carga da próxima zona durante a atual — sem hitch, sem loading.

## 4. Orçamento de performance (contrato)

Aparelho de referência: médio Android (Galaxy A54 ou equivalente) e iPhone 12. Medido em cena real a cada marco:

| Métrica | Teto |
|---|---|
| FPS | 60 estáveis (p95 frame ≤ 16,7 ms); preset baixo: 30 estáveis sem quebrar feel |
| Draw calls | ≤ 150 |
| Triângulos visíveis | ≤ 600 mil |
| Texturas residentes | ≤ 256 MB (KTX2) |
| Tamanho inicial do app | ≤ 150 MB (meta 100 MB); assets extras sob demanda |
| Abertura até jogar | ≤ 5 s no aparelho de referência |
| Crash-free | ≥ 99,5% |

Presets de qualidade (baixo/médio/alto) desde o M0: resolução dinâmica, sombras, partículas e pós escalam; jogabilidade e leitura não.

## 5. Visual cartoon (Hi-Fi Rush) e custo em mobile

Direção cartunesca estilizada (correção do Matheus, 29/12/2026; detalhe em [DIRECAO_ARTE.md](DIRECAO_ARTE.md)) — tecnicamente mais barata que realismo, o que ajuda os 60 fps e o tamanho do app:

- **Toon/cel shader custom** em Three.js (ShaderMaterial ou onBeforeCompile): luz em 2–3 bandas via ramp/step sobre N·L, sombra colorida por zona, sem PBR completo nem textura pesada — cor chapada por material/vértice e textura pequena onde houver detalhe gráfico.
- **Contorno:** inverted hull (malha expandida pela normal, cor escura) só em personagem, obstáculos e props de perto — custo é uma passada extra nesses objetos, controlado por LOD/distância (longe, sem contorno). Alternativa de pós (detecção de borda) só se o hull estourar draw calls; decidir por medição no M0.
- **Sombra:** blob/contato barata ou sombra direcional de baixa resolução com borda dura (combina com a linguagem); nada de cascata cara.
- **Céu/fundo em bandas gráficas** + neblina colorida por zona (profundidade e esconde o fim da pista).
- **Pós mínimo:** sem bloom pesado; impacto visual vem de forma, cor, partículas gráficas e câmera — não de pós-processamento.
- Orçamento de draw calls continua valendo com o contorno incluído na conta.

## 6. Meta-game, live ops e A/B (arquitetura)

- **Estado local primeiro** (progresso, cosméticos, missões) com sincronização opcional de conta depois; jogo funciona offline, live ops degrada com graça.
- **Config remota** para tudo que é tuning de negócio: dificuldade, frequência de anúncio, recompensas, eventos, preços de teste — mudar sem update na loja.
- **Eventos de analytics** desde o M3 (antes, em teste fechado): funil da primeira sessão, mortes por obstáculo/zona, retenção, conversão de rewarded/IAP. Sem dado pessoal além do necessário; consentimento/ATT e políticas das lojas desde o desenho.
- **A/B:** atribuição por instalação, amostra mínima e métrica primária declaradas antes de rodar.

## 7. Estrutura de código (prevista)

```
src/
├── core/        # loop, input touch, câmera, estado, config remota
├── track/       # chunks, gerador de pista, zonas, transições
├── modes/       # parkour/ skate/ surf/ snowboard (máquinas de estado)
├── character/   # esqueleto, animação procedural, cosméticos
├── meta/        # missões, moedas, passe, ranking, eventos
├── monetization/# ads, IAP, remove-ads
├── analytics/   # eventos, funil, A/B
├── render/      # luz, céu, pós, presets
└── ui/          # HUD mínimo, menus, resultado, loja
```

Um dono por sistema; comunicação por eventos/contratos tipados.
