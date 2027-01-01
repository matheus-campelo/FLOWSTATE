# HANDOFF — FLOWSTATE (estado em 01/01/2027)

> Comece pela `main` atualizada. Leia `AGENTS.md`, `ROADMAP.md` e este guia. A tarefa prioritária é a [issue #4](https://github.com/matheus-campelo/FLOWSTATE/issues/4).

## 1. Missão em curso
Pedido do usuário (Matheus), aprovado: **finalizar o app 100% game-ready para Apple App Store e Google Play**, seguindo o `ROADMAP.md` (M0 → M4) em sequência, com padrão ouro mobile em personagens, cenário e gameplay, e revisão do trabalho existente. Texto verbatim: `docs/04-production/handoff/ORIGINAL_REQUEST.md`.

Decisões do usuário na entrevista: (1) ciclo completo do roadmap M0–M4; (2) implementar projetos nativos Capacitor iOS/Android + adaptadores prontos para chaves reais, com fallbacks locais; (3) sem dispositivos/recursos extras — só repo + verificações automatizadas + revisão independente; (4) sem restrições de abordagem.

## 2. Como o trabalho foi conduzido
O [time anterior](docs/04-production/handoff/PEERS.md) parou por cota (429) em 31/12, por volta de 13h30 UTC. O último agente ativo era o *M2 Wave 2 Integrator*. A integração das quatro modalidades está registrada em `b1e4f64`.

## 3. Estado por marco
| Marco | Estado | Evidência |
|---|---|---|
| M0 Voo da Arara | Gate pendente de medição em aparelho, playtest e revisão conforme a barra de qualidade. A avaliação anterior por proxy é histórica. | [Revisão anterior](docs/04-production/handoff/M0_GATE_REVIEW.md) |
| M1 Skate | Implementado e integrado. Gate pendente. | [Skate](docs/01-gdd/modalities/skate.md) |
| M2 Surf + Snowboard (4 zonas) | Implementado e integrado. A revisão independente do gate continua pendente. | [Changelog](changelog.md) |
| M3 Meta-game/monetização/analytics/config remota | **Não iniciado** | — |
| M4 Soft launch/ASO + empacotamento nativo | **Não iniciado** (pastas `game/android` e `game/ios` existem do M0 original, sem adaptadores de loja/ads/IAP) | — |

**Atualização de 01/01/2027** — [Jogo no GitHub Pages](https://matheus-campelo.github.io/FLOWSTATE/) e [M0b isolado](https://matheus-campelo.github.io/FLOWSTATE/?m0b=1). Matheus autorizou o experimento depois da estabilização dos controles e solicitou a publicação na main. Entregues os [replays da issue #4](docs/04-production/m0-intencao.md), a [linha de 278 m](docs/04-production/m0b.md), apoios articulados, HUD, resultados e a preparação da primeira corrida. Consulte o [changelog](changelog.md) para as verificações atuais. A publicação web não aprova o marco.

**Verificação local na nova raiz em 31/12/2026** — Windows, Node 22.23.5, npm 11.6.4, código de `b9ffe60`. Typecheck, lint, 149 testes em 25 arquivos, 31 testes da seleção de solvabilidade, build e orçamento passaram. O bundle web tem 2.167.295 bytes. O Vite avisou sobre o tamanho do arquivo do Three.js. Ver [changelog](changelog.md). As medições em celular continuam pendentes.

## 4. Arquitetura vigente (resumo)
- `game/src/main.ts` único caminho (fork `?classic=1` e greybox 3-faixas foram removidos e arquivos legados deletados).
- Sim em passo fixo: `modes/{parkour,skate,surf,snowboard}/`, `core/{combo-chain,kinetic-qte,arara-input,contracts,event-bus}`, `track/zone-director.ts` (ciclo parkour→skate→surf→snowboard→parkour), `track/solvability*` (10.000 combinações × 4 esportes).
- Render: `render/arara-{scene,city,mesh,roofs,course}`, `race-pipeline.ts` (tiers high/medium/low/minimal), `skate|surf|snowboard-scenery.ts`.
- Personagem: `character/arara-athlete.ts` (esqueleto `Bone`, 1 outline `SkinnedMesh`, 15 fps stepped), `skate-rig`, `surf-snow-rig`.
- Áudio: `audio/adaptive-music.ts`. UI: `ui/arara-{game,view}.ts`, `arara.css`, `hud-state.ts`.
- QA visual: `game/scripts/visual-qa.mjs` (checkpoints 01–24; fallback Windows de browser; `--native-gl` para GPU do host).

## 5. Pendências priorizadas (próximos passos)
1. **Retomar pelo M0**. Usar o [protocolo em aparelho](docs/04-production/testes-em-aparelho.md) para verificar a issue #4 com gestos reais, o desempenho sustentado e as duas turmas de cinco pessoas. O gesto original não estava disponível. Rodar `node game/scripts/visual-qa.mjs` após o build e repetir separadamente com `--native-gl` mais `--start`, `--moves`, `--layouts`, `--report` e `--m0b`. Preservar os marcos seguintes congelados até aprovação integral.
2. **Pendências do M0**. Verificar o relato de que `bounce_awning` não emite `player:vault` e o toldo não reage. Faltam o teste com cinco pessoas e a medição térmica de 15–30 min em Galaxy A54/iPhone 12. Performance real é N/D. A faixa de 14,0–21,1 ms p95 no preset `high` veio do proxy de desktop, conforme a [revisão anterior](docs/04-production/handoff/M0_GATE_REVIEW.md).
3. **Gates de M1 e M2**. Depois do M0, validar cada marco em sequência com revisão independente pela [barra de qualidade](docs/04-production/barra-de-qualidade.md), quatro subnotas, limites e capturas antes/depois. Corrigir achados P1/P2.
4. **M3**: missões, loja/cosméticos (sem pay-to-win), rewarded opt-in, intersticial bloqueado D0–D2 e desligado após qualquer IAP, analytics de funil, config remota com fallback local, consentimento/privacidade. Interfaces/adaptadores + testes Vitest; critério de matar/pivotar escrito antes do marco. Mecânicas de retenção: ver ROADMAP v0.5.
5. **M4**: `cap sync` iOS/Android validado, metadados e ASO conforme `docs/04-production/mercado-aso.md`, medições de performance com ambiente declarado, `docs/DEPENDENCIES.md` atualizado.
6. Gate por métrica (D1/D7/CPI) só existe com dados reais de soft launch — não declarar sucesso sem eles.

## 6. Estado do Git

A base de continuidade é a `main` de [matheus-campelo/FLOWSTATE](https://github.com/matheus-campelo/FLOWSTATE). O [PR #5](https://github.com/matheus-campelo/FLOWSTATE/pull/5) definiu o roteiro v0.5. O código das quatro zonas veio de `b1e4f64` e a organização local de `ae4af4e`. Os relatórios em `docs/04-production/handoff/` registram etapas anteriores. Consulte o roteiro para a ordem vigente dos gates.

Na raiz de um checkout limpo, prepare uma branch de trabalho a partir da versão publicada.

```bash
git switch main
git pull --ff-only
git lfs pull
git switch -c fix/m0-validacao-em-aparelho
npm --prefix game ci
```

Retome uma branch já iniciada com `git switch <branch>`. Os comandos de teste e build estão no [README](README.md#como-rodar). O [prompt de continuidade](docs/04-production/handoff/PROMPT-AGENTE.md) pode ser usado ao abrir outra sessão do Codex.

## 7. Regras que o próximo agente deve respeitar
`AGENTS.md` (mobile first; 60 fps p95 ≤16,7 ms; ≤150 draw calls; ≤150 MB; zero alocação por frame; cartoon Hi-Fi Rush; sem pay-to-win; só assets CC0/CC-BY registrados em `docs/DEPENDENCIES.md`). Regra do usuário: **atualizar `changelog.md` a cada mudança** (objetivo, problemas, correções). Nota honesta, sem inflar; CI verde é pré-requisito, não bônus.

## 8. Ambiente local

Use Node 22+ com npm. Se os comandos não forem encontrados nesta máquina, ative o Node portátil preservado de `M0-tools` apenas na sessão atual do PowerShell. Execute na raiz do projeto.

```powershell
$env:Path = "$env:USERPROFILE\AppData\Local\Programs\FLOWSTATE\node-v22.23.5\bin;$env:APPDATA\npm;$env:Path"
node --version
npm.cmd --version
npm.cmd --prefix game run dev
```

Em outros ambientes, siga o [README](README.md#como-rodar). As dependências ficam em `game/node_modules/`. Builds e capturas locais ficam em `game/dist/` e `game/qa-artifacts/`, ignorados pelo Git.

- Evidências visuais do baseline (PNG) ficaram em `C:\Users\mathe\.gemini\antigravity\scratch\teamwork\512f733e-d7bc-4b6c-a032-6d7eaff41d40\.agents\teamwork\orch_flowstate\baseline-qa\` (não copiadas por tamanho); os prints atuais são regenerados por `visual-qa.mjs` em `game/qa-artifacts/`.
- Arquivos de contexto copiados: `docs/04-production/handoff/` (SPEC 55 KB com requisitos mineirados, SPEC_REVIEW, BASELINE, M0_GATE_REVIEW, PEERS, relatórios JSON).
