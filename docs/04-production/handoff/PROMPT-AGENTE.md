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
- Abra a raiz que contém .git/, HANDOFF.md e game/. Confirme com
  git rev-parse --show-toplevel, git status -sb e git branch -vv.
- Parta da main atualizada. O PR #5 define o roteiro v0.5. A integração de
  b1e4f64 contém as quatro zonas experimentais. Comece pela issue #4 e
  pelos critérios de controle e diferenciação do M0 em ROADMAP.md.
- M0 (Voo da Arara) aguarda aparelho, playtests, revisão independente
  e decisão de Matheus. A nota anterior por proxy é histórica.
- Matheus autorizou o M0b isolado após estabilizar os controles. O trecho
  de 278 m está em ?m0b=1. Leia docs/04-production/m0b.md, m0-intencao.md
  e testes-em-aparelho.md. A issue #4 tem replays controlados e aguarda
  gestos reais. Não abrir M1 por causa da publicação web.
- M1 (skate) e M2 (surf+snowboard, 4 zonas): implementados e integrados, mas
  SEM revisão independente de gate.
- M3 (meta-game, monetização, analytics, config remota) e M4 (soft launch, ASO,
  empacotamento nativo): NÃO iniciados.
- Consulte o changelog.md e a CI do commit publicado para as verificações
  atuais. A medição em Chromium no Windows não substitui A54 e iPhone 12.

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
1. Retomar pelo gate pendente do M0. Conferir o ambiente em HANDOFF.md §8.
   Para repetir a verificação dentro de game/, rodar em sequência:
   npm run typecheck, npm run lint, npm test -- --run, npm run test:solvability,
   npm run build e npm run budget. Registrar o resultado no changelog.
2. Na raiz, rodar node game/scripts/visual-qa.mjs e revisar as capturas
   01–24, inclusive os close-ups. Corrigir defeitos visuais.
3. Respeitar a ordem de aprovação dos gates. O código experimental de M1
   e M2 não substitui a validação de M0 nem a revisão independente.
4. M3 e M4 dependem dos gates anteriores e dos critérios de matar/pivotar
   escritos antes de cada marco.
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
