# Arquitetura — FLOWSTATE

Versão 0.1 — 29/12/2026. Decisões aqui são hipóteses com dono e critério de revisão; spike técnico pode derrubar qualquer uma com evidência.

## 1. Stack

| Camada | Escolha | Por quê |
|---|---|---|
| Engine/render | **Three.js** com **WebGPU** primário e **WebGL2** fallback | WebGPU dá compute shaders (água, neve, partículas) e menos overhead de draw call; WebGL2 mantém alcance. Qualidade degrada por preset, nunca quebra |
| Linguagem | **TypeScript** estrito | Jogo grande sem tipos vira lama em 3 meses |
| Build | **Vite** | Dev rápido, HMR, build moderno |
| Testes | **Vitest** (unit) + testes de simulação determinística | CI desde o dia 1 (lição BROOMMATES) |
| Assets | glTF/GLB + KTX2 (textura comprimida) + meshopt/Draco | Padrão web, streaming viável |

## 2. Física e character controller

Decisão mais importante do M0. Opções:

- **Rapier (WASM):** rápido, determinístico, bom suporte a character controller cinemático, raycast e sensores. Custo: integração e peso do WASM; curva de aprendizado.
- **cannon-es:** simples, JS puro, mas lento e instável para mundo grande e alta velocidade.
- **Custom (kinematic próprio):** controle total da sensação (parkour/skate pedem muita trapaça boa), sem dependência; custo: colisão robusta em mundo aberto é trabalho sério e fácil de subestimar.

**Recomendação:** Rapier para colisão/mundo + camada custom de movimento por modo (parkour, skate, surf, snowboard são máquinas de estado sobre o mesmo corpo). Sensação de jogo de esporte é 80% trapaça bem tunada; a física resolve contato, o design resolve diversão. Spike no M0 compara Rapier vs. custom em uma quadra vertical antes de travar.

Regras: simulação em passo fixo (60 Hz) desacoplada do render; determinismo onde possível (replay/fantasma futuro); CCD ou substeps em alta velocidade para não atravessar parede a 80 km/h.

## 3. Mundo: streaming, chunks e LOD

- Vale dividido em **chunks** (ex.: 128×128 m) com LOD por distância: geometria simplificada, textura menor, props somem por importância.
- **HLOD/impostores** para cidade distante; instancing agressivo (árvores, prédios, postes, pedras = poucas draw calls).
- Carregamento assíncrono com orçamento por frame (nunca travar o fluxo — pilar 1); zona atual sempre residente, vizinhas em pré-carga na direção do movimento.
- Terreno: heightmap com splat por bioma (neve/areia/asfalto/grama) e detalhe procedural próximo; cidade como malhas instanciadas sobre o terreno, não terreno esculpido prédio a prédio.
- Colisão simplificada separada da malha visual (proxy barato por chunk).

## 4. Água e ondas surfáveis (o sistema mais arriscado)

Surf exige onda que seja **geometria jogável**, não só shader bonito:

- Superfície do oceano: malha com deslocamento por **soma de ondas de Gerstner** (parâmetros vindos do sistema de clima: swell, vento, maré) — a mesma função matemática roda na GPU (visual) e na CPU (física da prancha), garantindo que o que se vê é o que se surfa.
- Onda "quebrando" perto da costa: perfil assimétrico por profundidade (shoaling simplificado), espuma por curvatura/velocidade no shader.
- Prancha: flutuação por amostragem de altura/inclinação da superfície em vários pontos; carving por borda; tubo é leitura de geometria, não script.
- WebGPU compute para espuma/partículas de spray; fallback WebGL2 reduz partículas, não a onda.

Critério de sucesso do M2: jogador pega onda, desce a parede e faz cutback sem instrução — se a onda não "empurra", não há surf, há piscina bonita.

## 5. Neve e terreno de montanha

- Terreno com neve por altitude/inclinação + mapa de profundidade dinâmico (acumula/derrete com clima e hora).
- Rastro do snowboard: deformação local via render target (compute no WebGPU; textura dinâmica no fallback) com spray de partículas proporcional a velocidade/borda.
- Powder vs. gelo: atrito e arrasto lidos do mapa de neve — condição de jogo, não só cor.

## 6. Personagem e animação

- Esqueleto único para os 4 modos; animações base (correr, cair, montar) + **procedural por cima**: IK de pés na prancha/skate, inclinação do corpo por aceleração, braços de equilíbrio, olhar para a direção da linha.
- Transições de modo são estados da máquina de animação com blend — nunca corte seco.
- Ragdoll leve ou tombo animado na queda (comédia sem custo de simulação total; lição do BROOMMATES).

## 7. Visual realista: pipeline

- **PBR** completo (albedo/normal/roughness/AO), materiais por bioma com variação procedural para não repetir textura.
- **Iluminação:** sol direcional com sombras em cascata (CSM), **HDRI** para ambiente/reflexos, céu físico ou gradiente com nuvens volumétricas baratas (raymarch de baixa resolução, só WebGPU/preset alto).
- **Pós:** tonemapping ACES, exposição automática, bloom contido, SSAO/GTAO, motion blur leve opcional, profundidade de campo só em foto/cutscene (nunca atrapalhando leitura), **TAA** (WebGPU) ou FXAA/SMAA (fallback); upscaling dinâmico de resolução (FSR-like) para segurar 60 fps.
- **Clima dinâmico** alimenta luz, céu, mar e neve pelo mesmo estado — uma fonte de verdade.

## 8. Orçamento de performance (contrato, não desejo)

Alvo: **60 fps em GPU discreta modesta** (ex.: GTX 1060/equivalente) em 1080p preset médio; 30 fps estáveis em integrada recente preset baixo. Orçamentos iniciais, medidos em cena real a cada marco:

| Métrica | Teto (preset médio) |
|---|---|
| Draw calls | ≤ 800 |
| Triângulos visíveis | ≤ 2,5 M |
| Texturas residentes | ≤ 512 MB (KTX2) |
| Tempo de física | ≤ 3 ms/frame |
| Streaming | ≤ 2 ms/frame, sem hitch > 50 ms |

Preset baixo/médio/alto/ultra desde o M0 — qualidade escala, jogabilidade não. Se um sistema estoura o orçamento, ele volta para a prancheta; não se "otimiza depois" (lição BROOMMATES: teto medido desde cedo).

## 9. Estrutura de código (prevista)

```
src/
├── core/        # loop, input, câmera, estado global, clima
├── world/       # chunks, streaming, terreno, cidade, vegetação
├── physics/     # Rapier, colisão, sensores
├── modes/       # parkour/ skate/ surf/ snowboard/ transições
├── character/   # esqueleto, animação procedural, IK
├── water/       # oceano, ondas, espuma
├── render/      # pós, luz, céu, presets de qualidade
├── ui/          # HUD mínimo, menus, boletim de condições
└── debug/       # ferramentas, overlays de performance (fora do build final)
```

Um dono por sistema; interface entre sistemas por eventos/contratos tipados, não acesso direto a internals alheios.
