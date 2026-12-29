# Barra de Qualidade e Calibração de Notas — FLOWSTATE

Versão 1.0 — 29/12/2026. Documento-fonte de auditoria e calibração humana após o diagnóstico do Matheus comparando o M0 inicial (`63bc915`, **Nota 2/10**) e o Voo da Arara (`6c3e8d6`, **Nota 4/10**), e o incidente de inflação de nota no rascunho de M1 (`"7,6/10"` construído sobre a base Nota 2).

> **Regra de ouro:** CI verde, zero erros de console e baixo número de draw calls são **pré-requisitos técnicos (0 pontos extras)** — nunca compram nota de diversão, direção de arte, densidade de mundo ou justiça de hitbox.

---

## 1. Estudo Forense: M0 Inicial (`63bc915`) vs Voo da Arara (`6c3e8d6`) vs Rascunho M1

Baseado no diff `63bc915..6c3e8d6`, auditoria de código-fonte e inspeção direta das capturas de referência em `docs/04-production/referencias/`.

- **M0 Inicial (`cf60154` / `63bc915`, PR #2 `feat/m0-parkour-prototype` — Nota 2/10):** `141 files, +25.851 / -7`. Arquitetura `GameApp` + `WorldRenderer` + `RunnerHfsm` + `InputBuffer` + `ChunkStreamer` + `RunnerAvatar` + `toon-material.ts`. Pista plana (`y = 0`) de 3 faixas discretas (`2,2 m` cada = `6,6 m`), blocos azuis lisos sem janelas flutuando em vazio ciano (`referencias/env_parkour-m0.png`).
- **Voo da Arara (`6c3e8d6`, `feat(parkour): implementa Voo da Arara e renderização PBR adaptativa` — Nota 4/10):** `74 files, +4.910 / -632`. Criou arquitetura paralela limpa e relegou o M0 original a `?classic=1` (`game/src/main.ts:6`): simulação contínua (`arara-course.ts`, `arara-race.ts`, `arara-input.ts`), mundo PBR adaptativo (`arara-scene.ts`, `arara-city.ts`, `arara-roofs.ts`, `arara-mesh.ts`, `race-pipeline.ts`, `surface-maps.ts`, `arara-athlete.ts`), UI dedicada (`arara-game.ts`, `arara-view.ts`, `arara.css`, `ui_capa.webp`, `env_mural.webp`, `env_baia.webp`, `env_rio.hdr`) e ADRs [0002](../03-architecture/adr/0002-parkour-rotas-e-disputa.md) / [0003](../03-architecture/adr/0003-iluminacao-pbr.md).
- **Rascunho M1 (branch `feat/m1-skate-transition` — pausado, inflado internamente para `"7,6/10"`):** acoplado em `GameApp` + `WorldRenderer` (`?mode=m1`, `game/src/main.ts:7`) — a **base Nota 2** já superada pelo Voo da Arara. Visualmente manteve a mesma prancha plana cercada por caixas lisas sem arquitetura, apenas recolorindo céu/prédios.

| Dimensão | M0 Inicial (`63bc915` — **Nota 2**) | Voo da Arara (`6c3e8d6` — **Nota 4**) | Rascunho M1 (pausado — **inflado p/ "7,6"**) |
|---|---|---|---|
| **Base arquitetural** | `GameApp` + `WorldRenderer` | `playArara` + `AraraScene` + `RacePipeline` | `GameApp` + `WorldRenderer` (`?mode=m1`, base Nota 2) |
| **Controle X** | 3 faixas discretas (`0,12 s`), gesto fecha no 1º swipe | Arraste relativo contínuo (`12 m` / largura) + gesto vertical composto | Voltou para 3 faixas discretas (`0,12–0,14 s`) |
| **Topologia** | Corredor plano `y = 0`, rota única | Curva `center(s)`, declive `SLOPE = 0.085`, pisos sobrepostos (mercado/rampa/mural/ponte/marquise) | Voltou para corredor plano reto |
| **Abertura 6 s** | **923/1.000 mortes < 6 s** (`40 m` = `2,86 s` livre) | **1.000/1.000 seguras** (laje central avança sob bifurcação) | Herda `ChunkStreamer` antigo |
| **Cidade / Mundo** | Prismas azuis lisos sem janela (`skylinePool`) | Casas coloridas com janelas, varandas, gradis, varais, palmeiras, bandeirolas, viaduto, trem, mural, Pão de Açúcar | Voltou para prismas lisos sem janela (apenas recoloridos para bege/magenta) |
| **Iluminação** | Toon chapado, sombra oval cinza (`BlobShadow`) | PBR `MeshStandardMaterial` + IBL `env_rio.hdr` + `PCFShadowMap` + ACES + bloom mipmap | Voltou para caixas flat + sombras duras |
| **Avatar** | Voxel/bloco rígido, braços colados no tronco | Silhueta atlética articulada (`AraraAthlete`) + rival (tranças/roxo-lima) + sombra projetada real | Voltou para avatar bloco (`RunnerAvatar`) |
| **DC / Tris / FPS** | `98 DC` / `7,5k tris` | `68–114 DC` / `52k–75k tris` (**60 FPS não validado em GPU real**; SwiftShader `0,75–2,15 FPS`) | `51–60 DC` / `8,6k–11,8k tris` |

---

## 2. Diagnóstico Honesto: O Salto `2 → 4` e Por Que o Voo da Arara Ainda É Nota 4/10

### O que justificou o salto `2 → 4`
1. **Direção contínua + gesto composto** (`game/src/core/arara-input.ts:27-50`): um polegar dirige continuamente no eixo X e dispara salto/slide sem soltar a tela.
2. **Bifurcação vertical real com trade-off de tempo** (`game/src/modes/parkour/arara-course.ts:56-63`, `game/src/modes/parkour/arara-race.ts:201-206`): parede da arara (`22,139 s`) vence a rival (`22,266 s`), linha neutra (`22,393 s`) perde e marquise pune (`-2 m/s`).
3. **Abertura segura por geometria:** `1.000/1.000` largadas neutras sobrevivem 6 s (contra `923/1.000` mortes no M0 inicial).
4. **Identidade visual reconhecível + PBR adaptativo + silhueta atlética:** capa (`referencias/ui_abertura.png`), duelo lado a lado (`referencias/env_duelo-pbr.png`), parede da arara com sombra projetada (`referencias/env_mural-pbr.png`) e silhueta articulada (`referencias/char_atleta-pbr.png`) tiraram o projeto do greybox abstrato.

### Por que o Voo da Arara (`6c3e8d6`) continua preso na Nota 4/10

#### 2.1 Gameplay, Diversão e Feel
- **Pouquíssimas ações ativas em `360 m` (`22 s`) + bug grave de game design nas rampas:**
  - Em `s = 21`, o `vault` é 100% automático, **sem bônus de timing nem ganho de velocidade** (`game/src/modes/parkour/arara-race.ts:229-235`).
  - Em `s = 178.7` e `s = 280.8` (`game/src/modes/parkour/arara-race.ts:175-176`), as duas rampas da segunda metade **saltam sozinhas (`this.jump(12.3, 2)` / `this.jump(14.5, 3)`) e entregam `+2,5 m/s` de graça** para quem apenas fica em pé na direita. Se o jogador **pular manualmente** no topo da rampa (`grounded === false`), `this.bonus` fica `0` — o jogo **pune quem joga ativamente e rouba o bônus Flow**. Prova direta: no teste de 10.000 voltas (`game/src/modes/parkour/arara-race.test.ts:188-201`), o bot nunca envia `jump` nem `slide` uma única vez.
- **Zero encadeamento, combo ou risco-recompensa contínuo:** `reward()` (`game/src/modes/parkour/arara-race.ts:78-85`) apenas sobrescreve `boost` (`if (this.boost > amount) return;`). Não existe combo, multiplicador, Style Rank, near-miss, ritmo/beat nem coletáveis preenchendo os intervalos entre os 3 setpieces.
- **Variedade ilusória após a 1ª volta (`game/src/modes/parkour/arara-course.ts:53-85, 104-109`):** os trechos `0–106 m`, `165–185 m` e `271–301 m` são **100% idênticos em todas as voltas**. Os bits `& 1/2/4/8` só espelham 4 obstáculos e ligam/desligam 3 props (`s = 115, 202, 345`). As fachadas (`street(b, i)` em `game/src/render/arara-scene.ts:172-186`) não variam nunca (`mask = 0`).
- **Rival estática e efêmera:** no modo Duelo, a rival segue uma fita única pré-gravada (`recordRival()`, `game/src/modes/parkour/arara-race.ts:301-318`), não reage nem muda de rota e **desaparece após `378 m`** (`game/src/render/arara-scene.ts:368`).
- **Juice e sensação de velocidade tímidos:** FOV sobe apenas `+3°` no boost (`game/src/render/arara-scene.ts:283`); zero speed-lines, hit-stop, poeira nos pés/parede ou kick de câmera na ultrapassagem. O único VFX da cena inteira são 56 confetes (`game/src/render/arara-scene.ts:53-63`).
- **Atrito no controle (`game/src/core/arara-input.ts:34-49`):** a janela móvel reseta `this.y = y` a cada `105 ms` (`lines 36-39`). Um swipe diagonal mais lento (`>105 ms`) tem a âncora apagada no meio e **engole o pulo/slide**; em contrapartida, um leve tremor vertical (`23–48 px`) ao dirigir dispara salto/slide acidental.
- **60 FPS não validado em GPU real (`m0-voo-da-arara.md:37-48`):** PBR + shadow map 1024 + HDR MSAA 4× derrubou SwiftShader em 5× (`4,54 → 0,92 FPS`), sem medição real em Galaxy A54 ou iPhone 12.

#### 2.2 Densidade do Mapa, Curiosidade e Abismo até o Conceito Alvo
Comparando as capturas reais (`referencias/env_duelo-pbr.png`, `referencias/env_mercado-pbr.png`, `referencias/env_mural-pbr.png`, `referencias/char_atleta-pbr.png`) com a arte conceitual (`referencias/env_voo-da-arara.png`, `referencias/env_parede-da-arara.png`, `referencias/env_reencontro.png`):
- **Laje de `11,2 m` vazia por trechos longos:** `EDGE = 5.6` (`game/src/modes/parkour/arara-course.ts:3`). De `s = 0..53` (`53 m`) existe apenas **1** claraboia (`s = 21`); de `s = 185..271` (`86 m`) existem apenas **2** obstáculos base (`tank` 218 e `hurdle` 246). O piso (`game/src/render/arara-roofs.ts:74-79`) tem só manchinhas de `20 cm` — faltam marcas pintadas guiando a curva (como as faixas turquesa de `env_voo-da-arara.png`), equipamentos de laje, sombras de estruturas aéreas e coletáveis-guia.
- **Falta o abismo central da bifurcação:** `market` (`[-5.6, 1.45]`) e `ramp`/`awning` (`[1.45, 5.6]`) se encostam em `x = 1.45` (`game/src/modes/parkour/arara-course.ts:56-59`). Sem vão aberto entre as rotas mostrando casas na encosta e o trem lá embaixo, perde-se a vertigem que vende `env_voo-da-arara.png` e `env_parede-da-arara.png`.
- **Fachadas repetitivas em corredor:** `game/src/render/arara-city.ts:81-161` repete blocos idênticos (`6 × 18 × 7,15 m`) a cada `7,5 m` nas duas laterais, com casas de fundo (`lines 59-80`) ainda mais genéricas e Pão de Açúcar como fundo 2D sem paralaxe 3D.
- **Props esquemáticos:** `awning` (`game/src/render/arara-roofs.ts:159-167`) virou uma viga rosa grossa com setas em 2 postes pretos (parece obstáculo de gincana em `env_mercado-pbr.png`, não barraca de mercado); a rede de resgate em `env_mural-pbr.png` é uma grade amarela/preta chapada.
- **Mundo quase estático:** `people` (`game/src/render/arara-scene.ts:143-152, 380-391`) resume-se a 5 bonecos-cilindro pulando apenas em `s = 80..85` na esquerda; não há bondinho animado, roupa balançando, pássaros/araras voando ou novos marcos visuais (a mesma torre d'água repete em `s = 106, 194, 254`).
- **2 defeitos de junção no close-up do atleta (`referencias/char_atleta-pbr.png`):** (1) fita esquerda da mochila (`tails` em `game/src/character/arara-athlete.ts:249-253, 310`) espetada horizontalmente para fora como palito rígido; (2) fresta cor de pele entre a barra da jaqueta e a calça nas costas.

#### 2.3 Auditoria Cirúrgica das 7 Falhas de Hitbox & Colisão
Quase todas as colisões atuais são **desfavoráveis ao jogador** (oposto de *player-favorable hitboxes*):

| # | Falha | Arquivo:Linha | Evidência Matemática / Efeito Real |
|---|---|---|---|
| 1 | **Hitbox letal inflada `+27 cm` para fora da malha** | `game/src/modes/parkour/arara-race.ts:219-224, 240` | Colisão infla `+0,27 m` lateral e `+0,25 m` longitudinal, e soft-stumble (`< 0,18 m`) mede sobre a caixa já inflada. A **`8 cm` fora** da borda visual de um `hurdle` (`x = h.left - 0.08`), `overlap = 0,19 >= 0,18` → **morte instantânea no ar antes de tocar a barreira**. |
| 2 | **Bug circular vs retangular no `tank`** | `game/src/modes/parkour/arara-race.ts:221-223, 240`; `arara-course.ts:73, 81`; `arara-roofs.ts:141` | Colisão usa círculo (`Math.hypot`), mas stumble usa fórmula retangular (`Math.min(x - left, right - x) + 0.27 < 0.18`). Raspar o ombro curvo (`overlap` circular `0,05 m`, `x - left = 0,25 m`) resulta em `0,52 >= 0,18` → **morte instantânea em vez de tropeço**. Além disso, `depth` (`3` e `2`) é ignorado (`radius = w/2 = 2,58–2,60 m`) e a placa frontal sai `0,11 m` além do cilindro. |
| 3 | **Folga vertical de `0,5 cm` no `hurdle`** | `game/src/modes/parkour/arara-race.ts:227`; `arara-roofs.ts:156-157` | Topo visual = `1,045 m`; corte de colisão = `clearance > 1.05` (`0,5 cm` de margem). Qualquer raspão de ponta de tênis mata sem vault nem stumble. |
| 4 | **Portão de 1 frame no wall-run + saída estreita sem marca visual** | `game/src/modes/parkour/arara-race.ts:131, 136, 167, 201`; `arara-city.ts:216`; `arara-course.ts:57` | Entrada exige `before < 64 && s >= 64 && this.x >= 3.05 && this.y > 0.8` apesar do mural ter `32 m` (`s = 54..86`) e a rampa começar em `x = 1.45`. Cruzar `s = 64` em `x = 2.95` ou encostar em `s = 65` impede grudar e derruba na marquise. No wall-run, `input.target < 2.4` antes do swipe ↑ ejeta para baixo (`vy = -7, bonus = -1`); saída limpa exige pular em `s ∈ [77, 83.5]` (`0,27 s` a `24 m/s`) sem marca visual no mural, e impulso fixo `vx = -4` pode jogar fora da ponte (`x < 2.03`), zerando o bônus. |
| 5 | **`vault` dispara `1,85 m` antes e `23 cm` fora da claraboia** | `game/src/modes/parkour/arara-race.ts:177-182, 220, 223` | `dz >= -2.65` com `depth = 1.6` (frente visual em `dz = -0.80`) dispara salto no ar `1,85 m` antes e até `|x| < 1.67` (`23 cm` ao lado). Duração fixa `0,44 s` gera arco de `10,56 m` a `24 m/s` para um bloco de `1,6 m`, ignora `this.floor` e bloqueia cancelamento por jump/slide. |
| 6 | **`pipe` mata `25 cm` antes enquanto postes e topo são atravessáveis** | `game/src/modes/parkour/arara-race.ts:219-227, 236-245`; `arara-roofs.ts:160-161` | `pipe` e `awning` compartilham mesh (vermelho vs rosa), mas `awning` dá stumble e `pipe` mata. Colisão dispara em `dz = -0,95 m` (`25 cm` antes do visual de `pipe`), punindo slide atrasado 1 frame; em contrapartida, os postes sólidos (`x = l`, `x = r`) são atravessáveis no slide e os `16 cm` superiores da viga (`clearance > 2.1` vs topo `2,235 m`) são atravessáveis no pulo. |
| 7 | **Sobreposição `±0,12 m` de pisos + trava brusca lateral** | `game/src/modes/parkour/arara-course.ts:96`; `arara-race.ts:267-275` | Tolerância lateral `±0,12 m` em `floor()` sobrepõe `market` (`right = 1.45`) e `ramp` (`left = 1.45`) em `[1.33, 1.57]`. Encostar pela lateral vindo de baixo executa `this.x = previousX; this.vx = 0`, travando o deslocamento num degrau invisível. |

#### 2.4 Diagnóstico da Inflação de Notas ("Armadilha do Checklist Verde")
O rascunho de M1 chegou a receber **`7,6/10`** em revisão independente interna, apesar de rodar sobre o mesmo visual greybox que o Matheus classificou como **Nota 2/10**. Três causas raiz explicam o erro:
1. **Erro arquitetural de partida:** M1 foi acoplado sobre `GameApp` / `WorldRenderer` (`?mode=m1`, `game/src/main.ts:7`) — a base já rebaixada para `?classic=1` pelo `6c3e8d6`.
2. **Viés do "checklist técnico verde":** o revisor somou pontos por `typecheck/lint/build/20k solvability` verdes + `54–60 DC` + zero erros de console + presença mecânica de `grind_rail`/`ramp`/`StyleRank` e rebaixou o corredor de caixas lisas sem arquitetura a um mero *"P2 aceito para M2"*.
3. **Ausência de âncoras humanas na régua:** sem referências concretas ligadas aos julgamentos reais do Matheus (`2` = M0 inicial, `4` = Voo da Arara), um revisor de IA trata "entregou a spec do PR sem falhas de CI" como `7,5–8,5` — repetindo a **Lição #3** de [licoes-broommates.md](licoes-broommates.md), mesmo operando sem `fork`.

---

## 3. Régua Calibrada 0–10 (Ancorada nos Julgamentos do Matheus)

| Nota | Faixa / Âncora Real | Critério Obrigatório |
|---|---|---|
| **0–1** | Quebrado / Injogável | Não compila, crasha, câmera quebrada, morte inevitável ou entrada travada. |
| **2** | **ÂNCORA REAL: M0 Inicial (`63bc915`) e M1 sobre `WorldRenderer`** | Protótipo funcional em corredor greybox/caixas lisas sem arquitetura real, controle rígido, mundo vazio sem curiosidade. **Teto absoluto para qualquer entrega nessa base: `3,0`, mesmo com 100% CI verde e `50 DC`.** |
| **3** | Greybox avançado / Esboço com 1 mecânica boa | Mecânica funciona, mas mundo permanece abstrato/vazio, hitboxes cruas ou visual distante da direção de arte. |
| **4** | **ÂNCORA REAL: Voo da Arara (`6c3e8d6`)** | Identidade visual real + PBR/sombras + silhueta atlética + bifurcação vertical + abertura segura, **mas** gameplay ainda raso (poucas ações/combos, rampas auto-jump), lajes vazias/props esquemáticos, hitboxes desfavoráveis e pouca rejogabilidade após 1 volta. **Teto absoluto neste patamar: `4,5`.** |
| **5** | Protótipo sólido, ainda não viciante | Hitboxes justas (*player-favorable*), controles responsivos sem falhas de 1 frame e densidade básica presente, mas ainda falta ritmo, encadeamento e sensação de descoberta. |
| **6** | **Jogável Divertido (mínimo para testar hipótese)** | Loop já gera vontade de "só mais uma": risco-recompensa ativo e encadeável, hitboxes generosas e alinhadas ao visual, mapa denso com linhas de visão/curiosidade e variedade real entre voltas, performance validada sem travamentos. |
| **7** | Quase pronto para playtest externo | Gameplay viciante + arte muito próxima do conceito (`env_voo-da-arara.png`) + áudio/juice coerentes + orçamento medido em GPU real, restando apenas polimento P2. |
| **8** | **GATE DE MARCO (Pronto para playtest externo / aprovação Matheus)** | `0 P0`, `0 P1`, e **nota ≥ 8 em TODAS as 4 dimensões** (Gameplay/Diversão, Densidade/Curiosidade/Arte, Hitboxes/Controles, Performance Real 60 FPS em hardware médio). |
| **9–10** | Barra Comercial / Soft Launch | Retenção provada (`D1 ≥ 38%`, `D7 ≥ 12%`), identidade memorável em 3 s de vídeo sem som, acabamento de loja, zero defeitos perceptíveis. |

---

## 4. Regras Anti-Inflação (Hard Rules para Todo PR e Revisor)

1. **Hard Caps por Âncora:**
   - Corredor greybox / prédios-caixa sem arquitetura ou vida = **teto máximo `3,0`** (proibido atribuir `> 3,0` independentemente de CI verde, testes ou draw calls).
   - Patamar Voo da Arara `6c3e8d6` (piso estéril, auto-jump nas rampas, hitboxes infladas `+27 cm`, 1 volta fixa) = **teto máximo `4,5`**.
2. **Fórmula do Gargalo (4 Subnotas Independentes):**
   Todo revisor independente deve emitir 4 subnotas separadas:
   - **(1) Gameplay & Diversão**
   - **(2) Densidade de Mapa, Curiosidade & Direção de Arte**
   - **(3) Hitboxes, Colisão & Controles**
   - **(4) Engenharia & Performance Mobile**
   
   A nota final **nunca** é média aritmética; aplica-se o teto pelo gargalo:
   $$\text{Nota Final} \le \min(s_1, s_2, s_3, s_4) + 1{,}0$$
   **CI verde é pré-requisito (`0` pontos extras)** — jamais soma nota.
3. **Proibição de Regressão de Base:**
   Nunca construir um marco novo sobre base já superada (ex.: proibido desenvolver M1 sobre `GameApp`/`WorldRenderer` Nota 2 quando `AraraScene`/`AraraRace` Nota 4 já é a base ativa). Primeiro elevar e unificar a base ativa acima do gate do marco atual; só então iniciar o próximo.
4. **Checklist Obrigatório antes de qualquer nota `≥ 6` (e `≥ 7`):**
   - **Hitboxes (*player-favorable*):** tabela explícita comparando dimensões da malha visual vs colisor de cada obstáculo; núcleo letal **menor ou igual** à malha visual; margem vertical real em saltos e slides; zero portões de 1 frame (`before < X && s >= X`) para entrada em wall-run/grind.
   - **Agência do jogador:** proibido entregar bônus máximo automaticamente (como auto-jump em rampa) ou punir ação manual correta.
   - **Densidade & Curiosidade:** nenhum trecho `> 25 m` de laje estéril; mínimo 3 planos de profundidade visíveis com marco visual à frente e narrativa ambiental viva; comparação direta lado a lado com a arte conceitual (`env_voo-da-arara.png`, `env_parede-da-arara.png`, `env_reencontro.png`) na revisão.
   - **Prova real em dispositivo:** nota **`≥ 7`** exige medição real de FPS p95 em GPU de aparelho médio (Galaxy A54 / iPhone 12) — nunca extrapolar resultado de SwiftShader.

---

## 5. Backlog Priorizado — Voo da Arara (`4 → 6 → 8`) para Fechar o Gate M0

Nenhum trabalho de M1 avança antes de executar este plano e cruzar o Gate M0 na base unificada do Voo da Arara:

### Etapa A — `4 → 5,5` (Justiça de Hitbox, Agência e Acabamento de Base)
1. **Corrigir as 7 falhas de hitbox/colisão** (`arara-race.ts`, `arara-course.ts`, `arara-roofs.ts`):
   - Recuar núcleo letal para dentro da malha visual (*inset* *player-favorable*) e colocar soft-stumble na casca visual externa.
   - Unificar colisão e stumble do `tank` em geometria circular real respeitando `depth` e placa frontal.
   - Dar margem vertical real no topo do `hurdle` (com vault/stumble no raspão de pé, não morte em `0,5 cm`).
   - Trocar entrada do wall-run de portão de 1 frame (`s = 64`) por zona contínua tolerante em `s` e `x`, marcar visualmente a zona de saída no mural e remover o impulso fixo que arremessa fora da ponte.
   - Alinhar gatilho e arco do `vault` à frente visual da claraboia (`dz`), respeitar `this.floor`, premiar timing manual e permitir cancelamento.
   - Diferenciar visual e funcionalmente `pipe` e `awning`, alinhar profundidade da colisão ao visual e tratar postes sólidos / topo da viga de forma coerente.
   - Eliminar sobreposição `±0,12 m` entre pisos adjacentes e substituir trava seca `vx = 0` por deslizamento lateral suave.
2. **Devolver agência nas rampas (`s = 178.7`, `s = 280.8`):** remover auto-jump com bônus grátis; premiar pulo manual no timing certo com boost real de Flow.
3. **Corrigir controle composto (`arara-input.ts`):** eliminar o reset cego de `105 ms` que engole swipes diagonais e calibrar zona morta vertical para evitar disparos acidentais.
4. **Corrigir os 2 defeitos de junção do atleta (`arara-athlete.ts`):** articulação natural da fita esquerda da mochila (`tails`) e fechamento da fresta entre jaqueta e calça nas costas (com close-up antes/depois).

### Etapa B — `5,5 → 7,0` (Diversão Contínua, Densidade e Curiosidade)
5. **Loop de risco-recompensa contínuo:** encadeamento de ações (combo/multiplicador de Flow), near-miss recompensado, coletáveis-guia induzindo linhas arriscadas e ritmo/pulso de áudio.
6. **Juice de velocidade e impacto:** FOV dinâmico mais expressivo, speed-lines, poeira nos pés/parede, hit-stop curto em ações perfeitas e kick de câmera na ultrapassagem.
7. **Abismo central real na bifurcação:** separar `market` e `ramp`/`mural` abrindo o vão para a encosta/trem lá embaixo (alinhado a `env_voo-da-arara.png` e `env_parede-da-arara.png`).
8. **Densidade de piso e narrativa urbana viva (zero trecho `> 25 m` estéril):** marcas pintadas guiando curvas no concreto, condensadores/tubulações/caixotes de feira, redesenho do `awning` como barraca real, variedade de fachadas com ritmo assimétrico, paralaxe 3D real, animação ambiental (bondinho, varais, araras/pássaros, público distribuído) e novos marcos visuais além da torre d'água.
9. **Rejogabilidade real pós-1ª volta:** variar trechos iniciais/intermediários (hoje fixos em `0–106 m`, `165–185 m`, `271–301 m`) e evoluir a rival para reagir/continuar além de `378 m`.

### Etapa C — `7,0 → ≥ 8,0` (Prova Real em Dispositivo e Fechamento do Gate M0)
10. **Benchmark real em aparelho médio (Galaxy A54 / iPhone 12):** provar `60 fps` estáveis (`p95 ≤ 16,7 ms`, sustentado `≤ 11 ms`), `draw calls ≤ 150`, abertura `≤ 5 s` e teste térmico de `15 min` — ou acionar o critério de escape da [ADR 0001](../03-architecture/adr/0001-engine-selection.md) se falhar após 2 iterações.
11. **Unificar a base ativa:** aposentar a duplicação com o corredor 3-faixas legado (`WorldRenderer`) antes de iniciar o M1 sobre o motor do Voo da Arara.
12. **Playtest humano do Gate M0:** 5 pessoas sem tutorial (`≥ 3` entendem em 5 s, acham a morte justa e pedem "de novo") + revisão independente `≥ 8,0` em todas as 4 dimensões + palavra final do Matheus.
