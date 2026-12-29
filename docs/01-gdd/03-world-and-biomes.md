# Mundo, Biomas e Geração Procedural

> **Cidade do M0** · [Voo da Arara](../04-production/m0-voo-da-arara.md) começa com 360 m fixos. O mesmo bairro volta com 15 combinações de passarelas e obstáculos. A semente seleciona a combinação de cada volta. O gerador por blocos de três faixas continua em `?classic=1`.

## 1. Ciclo de biomas
**Urbano (parkour) → Orla/ladeira (skate) → Costa (surf) → Alpino (snowboard) → Urbano…** Cada zona dura ~20–40 s de corrida; a fronteira é a transição jogável (set-piece natural: píer, foz gelada, fim da neve). Ordem pode variar por corrida/evento; a sequência canônica ensina o jogo e a primeira transição acontece antes de 30 s.

## 2. Chunks procedurais
- Pista montada de **segmentos curados por zona** (biblioteca de padrões de obstáculo validados como vencíveis por teste), encadeados com dificuldade crescente por distância/velocidade.
- Cada chunk declara **slots de entrada/saída livres** (pelo menos 1 trilha válida) — combinação impossível é bug de geração, não azar do jogador.
- **Pooling total:** zero alocação por frame nos caminhos quentes; nada de criar/destruir objeto durante a corrida (GC hitch mata feel e retenção).
- **Transição:** chunk de fronteira coreografado com pré-carga do pool da próxima zona durante a atual — sem hitch, sem loading.
- Eventos/live ops variam bioma (noite, chuva, onda gigante, neve fofa) e zonas temáticas sazonais — ver [04-economy-and-liveops.md](04-economy-and-liveops.md).

Arquitetura do streamer: [system-architecture.md](../03-architecture/system-architecture.md).
