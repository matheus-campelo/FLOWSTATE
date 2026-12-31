# HANDOFF — FLOWSTATE (estado em 31/12/2026)

> Leia este arquivo primeiro, depois `AGENTS.md`, `ROADMAP.md` e `changelog.md` (histórico detalhado, mais recente no topo). Contexto bruto do time anterior está em `docs/04-production/handoff/`.

## 1. Missão em curso
Pedido do usuário (Matheus), aprovado: **finalizar o app 100% game-ready para Apple App Store e Google Play**, seguindo o `ROADMAP.md` (M0 → M4) em sequência, com padrão ouro mobile em personagens, cenário e gameplay, e revisão do trabalho existente. Texto verbatim: `docs/04-production/handoff/ORIGINAL_REQUEST.md`.

Decisões do usuário na entrevista: (1) ciclo completo do roadmap M0–M4; (2) implementar projetos nativos Capacitor iOS/Android + adaptadores prontos para chaves reais, com fallbacks locais; (3) sem dispositivos/recursos extras — só repo + verificações automatizadas + revisão independente; (4) sem restrições de abordagem.

## 2. Como o trabalho foi conduzido
Run do Teamwork (coordenador `512f733e-…`, orquestrador `f4388da5-…`) com ondas de implementadores e revisores (ver `handoff/PEERS.md`). O run **parou por cota (429) em 31/12 ~13:30 UTC**; o último agente ativo era o *M2 Wave 2 Integrator*. Tudo que foi produzido está **no working tree, não commitado em `main`** (ver §6).

## 3. Estado por marco
| Marco | Estado | Evidência |
|---|---|---|
| M0 Voo da Arara | Código + proxy **PASS** (s1 8.0, s2 8.0, s3 8.5, s4 proxy 8.5; s4 oficial 6.5 → nota final 7.5). Gate completo **CONDICIONAL — PENDING PHYSICAL DEVICE** | `handoff/M0_GATE_REVIEW.md` |
| M1 Skate | Implementado (sim, rig, cenário, `ZoneDirector`, música adaptativa) e integrado | `changelog.md`, `docs/01-gdd/modalities/skate.md` |
| M2 Surf + Snowboard (4 zonas) | Implementado e integrado (`SurfRace`, `SnowboardRace`, `SurfSnowRig`, cenários, HUD/QTE, QA visual 21–24, docs). **Último passo concluído pelo Wave 2 Integrator; sem revisão independente de gate M2 ainda** | topo do `changelog.md` |
| M3 Meta-game/monetização/analytics/config remota | **Não iniciado** | — |
| M4 Soft launch/ASO + empacotamento nativo | **Não iniciado** (pastas `game/android` e `game/ios` existem do M0 original, sem adaptadores de loja/ads/IAP) | — |

Última verificação registrada no changelog (antes da parada): `tsc --noEmit` 0 erros, `eslint .` 0 erros, `vitest run` 25 arquivos / 149 testes OK, `test:solvability` 31 testes OK. **Nesta sessão final não foi possível re-rodar** (Node/npx fora do PATH do ambiente) — **primeira ação do próximo agente: rodar `cd game; npm run typecheck; npm run lint; npx vitest run; npm run budget` e registrar o resultado.**

## 4. Arquitetura vigente (resumo)
- `game/src/main.ts` único caminho (fork `?classic=1` e greybox 3-faixas foram removidos e arquivos legados deletados).
- Sim em passo fixo: `modes/{parkour,skate,surf,snowboard}/`, `core/{combo-chain,kinetic-qte,arara-input,contracts,event-bus}`, `track/zone-director.ts` (ciclo parkour→skate→surf→snowboard→parkour), `track/solvability*` (10.000 combinações × 4 esportes).
- Render: `render/arara-{scene,city,mesh,roofs,course}`, `race-pipeline.ts` (tiers high/medium/low/minimal), `skate|surf|snowboard-scenery.ts`.
- Personagem: `character/arara-athlete.ts` (esqueleto `Bone`, 1 outline `SkinnedMesh`, 15 fps stepped), `skate-rig`, `surf-snow-rig`.
- Áudio: `audio/adaptive-music.ts`. UI: `ui/arara-{game,view}.ts`, `arara.css`, `hud-state.ts`.
- QA visual: `game/scripts/visual-qa.mjs` (checkpoints 01–24; fallback Windows de browser; `--native-gl` para GPU do host).

## 5. Pendências priorizadas (próximos passos)
1. **Estabilizar**: rodar typecheck/lint/testes/budget; corrigir o que quebrar; rodar `visual-qa.mjs` e olhar os prints 21–24.
2. **Gate M2**: revisor independente (agente distinto) aplicando `docs/04-production/barra-de-qualidade.md` (4 subnotas, Hard Caps, `min+1`), com prints antes/depois. Corrigir P1/P2 achados.
3. **Pendências conhecidas do M0**: `bounce_awning` não emite `player:vault` (squash do toldo não dispara — P2 menor); playtest humano de 5 pessoas e medição em Galaxy A54/iPhone 12 (térmico 15–30 min) permanecem `PENDING PHYSICAL DEVICE` — **declarar como N/D, nunca extrapolar do proxy SwiftShader/`--native-gl`**. `high` tier oscilou 14,0–21,1 ms p95 no proxy desktop.
4. **M3**: missões, loja/cosméticos (sem pay-to-win), rewarded opt-in, intersticial bloqueado D0–D2 e desligado após qualquer IAP, analytics de funil, config remota com fallback local, consentimento/privacidade. Interfaces/adaptadores + testes Vitest; critério de matar/pivotar escrito antes do marco. Mecânicas de retenção: ver ROADMAP v0.4.
5. **M4**: `cap sync` iOS/Android validado, metadados e ASO conforme `docs/04-production/mercado-aso.md`, medições de performance com ambiente declarado, `docs/DEPENDENCIES.md` atualizado.
6. Gate por métrica (D1/D7/CPI) só existe com dados reais de soft launch — não declarar sucesso sem eles.

## 6. Estado do Git
- Branch base: `main` = `origin/main` @ `1fc768d`. Há ~45 arquivos modificados/novos/deletados **não commitados** (≈ +8,7k/−6,7k linhas). Foram salvos numa branch local `feat/m0-m2-integrated-wip` (commit WIP, **sem push, sem merge** — merge só com a palavra do Matheus).
- Existe também worktree `C:/Users/mathe/Desktop/FLOWSTATE-main/M0` na branch `feat/m0-voo-da-arara-manobras` (6 commits à frente de origin/main; trabalho anterior de manobras — conferir sobreposição antes de integrar).
- Remotos relevantes: `origin/feat/m1-skate-transition`, `origin/docs/m0-diferencial-linha-multiesporte`.
- Comandos git que gravam em `.git` precisam rodar fora do sandbox neste ambiente.

## 7. Regras que o próximo agente deve respeitar
`AGENTS.md` (mobile first; 60 fps p95 ≤16,7 ms; ≤150 draw calls; ≤150 MB; zero alocação por frame; cartoon Hi-Fi Rush; sem pay-to-win; só assets CC0/CC-BY registrados em `docs/DEPENDENCIES.md`). Regra do usuário: **atualizar `changelog.md` a cada mudança** (objetivo, problemas, correções). Nota honesta, sem inflar; CI verde é pré-requisito, não bônus.

## 8. Ambiente / armadilhas
- Windows PowerShell 5.1 (sem `&&`). Node/npm não estavam no PATH na última sessão — localizar instalação ou instalar antes de rodar qualquer coisa.
- Evidências visuais do baseline (PNG) ficaram em `C:\Users\mathe\.gemini\antigravity\scratch\teamwork\512f733e-d7bc-4b6c-a032-6d7eaff41d40\.agents\teamwork\orch_flowstate\baseline-qa\` (não copiadas por tamanho); os prints atuais são regenerados por `visual-qa.mjs` em `game/qa-artifacts/`.
- Arquivos de contexto copiados: `docs/04-production/handoff/` (SPEC 55 KB com requisitos mineirados, SPEC_REVIEW, BASELINE, M0_GATE_REVIEW, PEERS, relatórios JSON).
- Cota do Teamwork reseta em ~101 h; para retomar com o mesmo time, o coordenador é `512f733e-d7bc-4b6c-a032-6d7eaff41d40` (pode não sobreviver a reinício — preferir novo agente lendo este arquivo).
