# FLOWSTATE (nome provisório)

> **Infinite runner mobile** onde a corrida nunca para — e o esporte muda no meio dela: **parkour** pelos telhados, **skate** na ladeira, **surf** na arrebentação, **snowboard** na montanha, numa corrida infinita só, com zonas/biomas se alternando sem loading. **A transição é o diferencial** — nenhum runner grande faz isso.

**Meta declarada (Matheus, 29/12/2026):** "um banger na App Store e Play Store".
**Honestidade desde o dia 1:** banger é probabilidade baixa. Subway Surfers passa de 4,5 bilhões de downloads acumulados com mais de uma década de live ops e aquisição paga; a maioria dos runners morre sem tração. Este repo traduz "banger" em metas mensuráveis (retenção D1/D7, CPI, ASO, clip viral de 15s) e gates de matar/pivotar por métrica — não em promessa. Ver [`docs/MERCADO_ASO.md`](docs/MERCADO_ASO.md).

**Pivot registrado:** nasceu em 29/12/2026 como mundo aberto AAA em Three.js no navegador; no mesmo dia o Matheus pivotou: *"Na verdade faremos um infinite runner pra celular"*. A direção visual foi corrigida no mesmo dia pelo Matheus: **cartunesco estilizado estilo Hi-Fi Rush** (cel shading, contorno, cor saturada) — realismo fora do escopo; cartoon roda melhor no celular e lê melhor em tela pequena e em clip.

## Estado

**Fase: documentação (29/12/2026).** Nenhum código ainda — por decisão. Primeiro trava-se visão, rota técnica e gates; depois o M0 prova o feel **no celular** em semanas.

| Marco | Entrega | Gate |
|---|---|---|
| M0 | Protótipo parkour jogável no celular (touch, 60 fps aparelho médio) | Feel aprovado por gente de fora |
| M1 | Skate + primeira transição parkour↔skate | Transição legível e divertida |
| M2 | Surf + snowboard — 4 zonas alternando na corrida | Corrida completa sem tédio, clip de 15s que vende |
| M3 | Meta-game: progressão, cosméticos, monetização, analytics | D1 ≥ 35% em teste fechado |
| M4 | Soft launch + ASO/criativos | D1/D7/CPI na meta → escalar, pivotar ou matar |

Detalhe em [`docs/ROADMAP.md`](docs/ROADMAP.md). Cada marco tem critério de matar/pivotar escrito **antes** de começar.

## Rota técnica (resumo)

**Three.js + Capacitor** (WebView nativa) como rota inicial: reaproveita a stack, um código para iOS/Android/web, iteração rápida. Critério de troca escrito em [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md): se o M0 não segurar 60 fps estáveis em aparelho médio ou a latência de touch matar o feel, avalia-se Unity/Godot mobile **antes do M2** — trocar cedo é barato; depois do soft launch, não.

## Como rodar (quando existir)

Pré-requisitos previstos: Node 20+, Capacitor CLI, Android Studio / Xcode.

```bash
npm install
npm run dev        # Vite dev server (navegador, para iterar rápido)
npm run build      # build web
npx cap sync       # sincroniza para iOS/Android
npm test           # Vitest — desde o dia 1, sem exceção
```

## Estrutura do repositório

```
flowstate/
├── README.md
├── docs/
│   ├── GDD.md               # visão, pilares, 4 zonas, controles touch, meta-game, gates
│   ├── ARQUITETURA.md       # rota técnica, performance mobile, chunks, analytics, ads/IAP
│   ├── DIRECAO_ARTE.md      # cartoon estilo Hi-Fi Rush, legibilidade em velocidade
│   ├── ROADMAP.md           # M0→soft launch com gates por métrica
│   ├── MERCADO_ASO.md       # concorrentes, benchmarks, ASO, criativos, viralidade
│   ├── LICOES_BROOMMATES.md # o que transfere do projeto anterior
│   └── CONTRATOS.md         # código, assets/licenças, PR com prints, testes
├── src/                     # (futuro) código do jogo
├── assets/                  # (futuro) modelos/texturas com licença registrada
└── tests/                   # (futuro) testes automatizados
```

## Regras da casa (herdadas do BROOMMATES)

1. **Gate de diversão cedo e humano.** O que não diverte em caixa cinza não diverte com gráfico premium.
2. **Um dono por asset/sistema.** Nada de duas frentes no mesmo arquivo.
3. **PR com prints antes/depois.** Nota visual sem print olhado não existe.
4. **Nota honesta, sem inflar.** Revisor independente; defeito residual se declara.
5. **Sequencial, sem saturar a máquina.** Uma frente pesada por vez.
6. **Direção de arte travada antes de modelar.** Referência aprovada primeiro.
7. **Licença registrada de tudo.** Só CC0/CC-BY comercial ou próprio.
8. **Repo é a fonte única.** Decisão fora do repo não aconteceu.
9. **Métrica manda.** Retenção e CPI decidem escalar, pivotar ou matar — não opinião.
