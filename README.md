# FLOWSTATE (nome provisório)

> Um mundo aberto dinâmico onde o fluxo nunca para: você corre pelos telhados da cidade, desce de skate pela ladeira, pega a prancha na praia, surfa a onda até a foz do rio, sobe de teleférico e desce a montanha de snowboard — **sem tela de loading, sem trocar de jogo**. A transição entre parkour, skate, surf e snowboard é o jogo.

**Ambição declarada:** gráficos realistas nível AAA em Three.js no navegador.
**Honestidade desde o dia 1:** AAA de verdade (Riders Republic, Steep) roda em engine nativa com equipes de centenas. No navegador, o teto real é outro — e este repo existe para chegar o mais perto possível dele com técnica, não com marketing. O que é alcançável, o que não é, e o caminho incremental estão em [`docs/DIRECAO_ARTE.md`](docs/DIRECAO_ARTE.md). Nenhuma nota visual neste projeto é declarada sem print olhado e revisor independente (lição do BROOMMATES).

## Estado

**Fase: documentação inicial (29/12/2026).** Nenhuma linha de código do jogo ainda — por decisão. Primeiro trava-se visão, arquitetura e gates; depois o M0 (protótipo de movimento parkour) prova ou mata a ideia em semanas, não meses.

| Marco | Entrega | Gate |
|---|---|---|
| M0 | Protótipo parkour numa quadra vertical | Diversão de movimento com gente de fora |
| M1 | Skate na mesma cidade | Transição parkour↔skate fluida |
| M2 | Costa + surf | Onda surfável divertida |
| M3 | Montanha + snowboard | Descida completa sem loading |
| M4 | Mundo conectado (3 zonas, clima dinâmico) | Sessão de 20 min sem tédio nem travamento |

Detalhe em [`docs/ROADMAP.md`](docs/ROADMAP.md). Cada marco tem critério de matar/pivotar escrito **antes** de começar.

## Como rodar (quando existir)

Pré-requisitos previstos: Node 20+, navegador com WebGPU (Chrome/Edge) ou WebGL2 (fallback com qualidade reduzida).

```bash
npm install
npm run dev      # Vite dev server
npm run build    # build de produção
npm test         # testes (Vitest) — desde o dia 1, sem exceção
```

## Estrutura do repositório

```
flowstate/
├── README.md
├── docs/
│   ├── GDD.md               # visão, pilares, 4 modos, mundo, progressão, gates
│   ├── ARQUITETURA.md       # Three.js/WebGPU, física, streaming, água, neve, performance
│   ├── DIRECAO_ARTE.md      # realismo em web: teto real, referências, assets, luz, clima
│   ├── ROADMAP.md           # M0→M4 com gates de diversão e critérios de matar/pivotar
│   ├── LICOES_BROOMMATES.md # o que transfere do projeto anterior e o que não transfere
│   └── CONTRATOS.md         # código, assets/licenças, naming, PR com prints, testes
├── src/                     # (futuro) código do jogo — ver ARQUITETURA.md
├── assets/                  # (futuro) modelos/texturas com licença registrada
└── tests/                   # (futuro) testes automatizados
```

## Regras da casa (herdadas do BROOMMATES)

1. **Gate de diversão cedo e humano.** Movimento que não diverte em caixa cinza não diverte com ray tracing.
2. **Um dono por asset/sistema.** Nada de duas frentes editando o mesmo arquivo.
3. **PR com prints antes/depois.** Nota visual sem print olhado não existe.
4. **Nota honesta, sem inflar.** Revisor independente nas entregas visuais; defeito residual se declara.
5. **Sequencial, sem saturar a máquina.** Uma frente pesada por vez.
6. **Direção de arte travada antes de modelar.** Referência aprovada primeiro, asset depois.
7. **Licença registrada de tudo.** Só CC0/CC-BY (ou próprio), com origem em `docs/DEPENDENCIES.md` quando o código nascer.
8. **Repo é a fonte única.** Decisão fora do repo não aconteceu.
