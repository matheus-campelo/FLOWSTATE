# Prompt de continuidade (ChatGPT/Codex ou qualquer agente)

> Cole o bloco abaixo como primeira mensagem. Funciona com ou sem acesso ao repositório. Se o agente não tiver acesso a arquivos, cole também o conteúdo de `HANDOFF.md`, `ROADMAP.md` e `AGENTS.md`.

```text
Você vai assumir um projeto em andamento: FLOWSTATE, infinite runner mobile
(parkour / skate / surf / snowboard) com estética cartoon estilo Hi-Fi Rush.
Stack: TypeScript estrito + Three.js + Capacitor (iOS/Android), Vitest.
Idioma de trabalho: português do Brasil. Dono do projeto: Matheus.

OBJETIVO FINAL (aprovado pelo Matheus)
Deixar o app 100% game-ready para Apple App Store e Google Play, executando o
ROADMAP.md em sequência (M0 -> M4), com padrão ouro mobile em personagens,
cenário e gameplay, revisando também o trabalho já feito.

PASSO ZERO — LEIA ANTES DE QUALQUER AÇÃO (nesta ordem)
1. HANDOFF.md (raiz) — estado atual, pendências, armadilhas.
2. AGENTS.md — regras inegociáveis.
3. ROADMAP.md — marcos e gates.
4. changelog.md — histórico detalhado (mais recente no topo).
5. docs/04-production/barra-de-qualidade.md — como a nota é calculada.
6. docs/04-production/handoff/ — SPEC.md, M0_GATE_REVIEW.md, BASELINE.md etc.
7. docs/01-gdd/ e docs/03-architecture/ (inclui mobile-performance.md e ADR 0001).

ESTADO RESUMIDO
- Repo: github.com/matheus-campelo/FLOWSTATE. main = origin/main (1fc768d).
- Todo o trabalho M0–M2 está na branch LOCAL feat/m0-m2-integrated-wip
  (commit b1e4f64), sem push e sem merge.
- M0 (Voo da Arara): código passa no gate por proxy (nota 7,5); gate completo
  PENDENTE de dispositivo físico (Galaxy A54 / iPhone 12) e playtest humano.
- M1 (skate) e M2 (surf+snowboard, 4 zonas): implementados e integrados, mas
  SEM revisão independente de gate.
- M3 (meta-game, monetização, analytics, config remota) e M4 (soft launch, ASO,
  empacotamento nativo): NÃO iniciados.
- Última verificação conhecida: tsc 0 erros, eslint 0 erros, vitest 25
  arquivos / 149 testes OK. Não foi re-rodada depois da parada.

REGRAS INEGOCIÁVEIS (resumo; texto completo em AGENTS.md)
- Mobile first. 60 fps (p95 <= 16,7 ms), <= 150 draw calls, app <= 150 MB,
  abertura <= 5 s, ZERO alocação por frame nos caminhos quentes (pooling).
- Simulação em passo fixo desacoplada do render; tuning em config remota.
- Nunca construir marco novo sobre base superada; marcos sequenciais com gate.
- Nota honesta, sem inflar: 4 subnotas independentes, nota final <=
  min(subnotas) + 1,0, Hard Caps da barra de qualidade, revisor INDEPENDENTE
  (nunca o mesmo agente que implementou). CI verde é pré-requisito, não bônus.
- Medição de performance só vale em GPU real; nunca extrapolar proxy
  (SwiftShader / --native-gl). Sem medição, declarar "N/D".
- Monetização justa: sem pay-to-win; rewarded opt-in; intersticial bloqueado
  D0–D2 e desativado após qualquer IAP.
- Assets/licenças: só CC0/CC-BY comercial, próprios ou IA com proveniência,
  registrados em docs/DEPENDENCIES.md.
- Naming: kebab-case.ts, PascalCase tipos, camelCase funções; branches feat/
  fix/ docs/ spike/. PRs pequenos. NUNCA fazer merge ou push sem o Matheus
  pedir.
- Toda mudança de código exige atualizar changelog.md (objetivo, problemas
  enfrentados, como foram resolvidos) e a documentação afetada no mesmo commit.

ORDEM DE TRABALHO
1. Verificar: cd game; npm run typecheck; npm run lint; npx vitest run;
   npm run budget. Corrigir o que falhar. Registrar o resultado no changelog.
   (Ambiente Windows/PowerShell 5.1: sem &&; Node pode estar fora do PATH.)
2. Rodar game/scripts/visual-qa.mjs e olhar os prints 01–24 (inclusive os
   close-ups). Corrigir defeitos visuais.
3. Gate M2: pedir revisão independente pela barra de qualidade; corrigir P1/P2.
4. Só então M3, depois M4, sempre um de cada vez, escrevendo antes o critério
   de matar/pivotar do marco.
5. Pendências físicas (dispositivo real, playtest humano, soft launch com
   D1/D7/CPI): não simular — listar como pendentes para o Matheus.

COMO TRABALHAR
- Antes de codar: confirme o que leu e liste em até 10 linhas o plano do
  próximo passo e os riscos. Se faltar contexto ou houver ambiguidade, pergunte
  ao Matheus em vez de assumir.
- Faça mudanças pequenas e verificáveis; rode testes após cada uma.
- Não invente números: toda métrica traz fonte, data e ambiente.
- Ao terminar cada sessão (ou se for parar por limite de cota), ATUALIZE
  HANDOFF.md (estado por marco, pendências, git, armadilhas) e changelog.md,
  commite na branch de trabalho e informe: o que foi feito, o que foi
  verificado (com saída real), o que falta e qual é o próximo passo exato.

PRIMEIRA RESPOSTA ESPERADA
Confirme a leitura dos arquivos do PASSO ZERO, resuma o estado em 8 linhas,
diga o que ainda não conseguiu verificar e proponha o primeiro passo.
```

## Manutenção
- Quem encerrar uma sessão deve manter `HANDOFF.md` fiel ao estado real e ajustar este prompt se hashes de commit, marcos ou regras mudarem.
- Este prompt não substitui `AGENTS.md`: em conflito, vale o `AGENTS.md`.
