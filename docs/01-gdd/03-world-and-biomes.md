# Mundo, Biomas e Geração Procedural

> **Ciclo completo de 4 biomas (31/12/2026)** · O motor unificado cicla continuamente `Parkour (Urbano) → Skate (Orla Pôr-do-Sol) → Surf (Arrebentação) → Snowboard (Montanha Alpina) → Parkour`. Cada zona possui pista base de 360 m (`16` variantes + pool procedural de `64` segmentos determinísticos por semente/volta) com atalho escondido por zona e curva sawtooth auditada.

## 1. Ciclo de biomas
**Urbano (parkour) → Orla/ladeira (skate) → Costa (surf) → Alpino (snowboard) → Urbano…** Cada zona dura ~60 s em ciclo padrão (`ZoneDirector`) com pré-aquecimento (`transition:prepare`) ~15 s antes do portal; a fronteira é a transição jogável com QTE não-letal (`"CRASH!"`, `"SPLASH!"`, `"FREEZE!"`, `"DROP!"`). Ordem pode variar por corrida/evento; a sequência canônica ensina o jogo progressivamente.

## 2. Chunks procedurais
- Pista montada de **segmentos curados por zona** (`AraraCourse`, `SkateCourse`, `SurfCourse`, `SnowboardCourse`) validados pelo simulador CI (`solvability-simulator.test.ts`: `10.000` combinações por esporte em velocidades mín/média/máx), encadeados com dificuldade crescente por distância/velocidade.
- Cada trecho declara **rotas seguras e linhas de risco/atalho** válidas — combinação impossível é bug de geração, não azar do jogador.
- **Pooling total:** zero alocação por frame nos caminhos quentes; `InstancedMesh` pré-alocados por zona, bitsets `Uint32Array(4)` sem overflow 32-bit, culling das zonas inativas e zero realocação no retry (`renderer.info.memory` invariante).
- **Transição:** `ZoneDirector` pré-aquece a próxima zona (`prewarmZone`) ~15 s antes do portal e transfere velocidade + `ComboChain` aberta com `1,2 s` de invulnerabilidade pós-transição.
- Eventos/live ops variam bioma (noite, chuva, onda gigante, neve fofa) e zonas temáticas sazonais — ver [04-economy-and-liveops.md](04-economy-and-liveops.md).

Arquitetura do streamer: [system-architecture.md](../03-architecture/system-architecture.md).
