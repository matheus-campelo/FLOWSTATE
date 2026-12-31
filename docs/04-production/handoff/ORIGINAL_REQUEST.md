# ORIGINAL_REQUEST

Revisar o trabalho existente no repositório FLOWSTATE e finalizar a aplicação 100% pronta para publicação na Apple App Store e Google Play Store, executando sequencialmente os marcos do `ROADMAP.md` (do fechamento do M0 ao M4) e elevando modelos de personagens, cenários e gameplay aos padrões ouro da indústria de jogos mobile, com correções e melhorias onde necessário.

Working directory: c:\Users\mathe\Desktop\FLOWSTATE-main\FLOWSTATE
Integrity mode: development

Materiais de referência do repositório: `ROADMAP.md`, `AGENTS.md`, `docs/01-gdd/`, `docs/02-art-and-audio/art-bible.md`, `docs/03-architecture/mobile-performance.md`, `docs/04-production/barra-de-qualidade.md` e `docs/04-production/mercado-aso.md`.

## Requirements

### R1. Revisão do trabalho existente e melhorias necessárias
Revisar o código, assets, testes e documentação já presentes no repositório, corrigindo falhas identificadas (incluindo problemas de hitbox, lacunas de densidade/fluxo, regressões técnicas e desvios das especificações) e introduzindo melhorias necessárias para elevar a experiência ao padrão de lançamento comercial.

### R2. Execução sequencial do ROADMAP.md (M0 a M4) com contrato de performance
Executar os marcos e gates do `ROADMAP.md` em sequência: elevar o M0 ("Voo da Arara") para nota >= 8/10 superando todos os Hard Caps da barra de qualidade; entregar o M1 (Skate, combos com *cash-in* e transição QTE); entregar o M2 (Surf, Snowboard, as 4 zonas completas, transições QTE e atalhos); implementar o M3 (meta-game, monetização justa sem pay-to-win, analytics e configuração remota); e concluir o M4 (prontidão para Soft Launch e ASO). Respeitar o contrato mobile de 60 fps estáveis em aparelho de referência e zero alocação por frame nos caminhos quentes.

### R3. Padrão ouro mobile em personagens, cenários e gameplay
Elevar os modelos de personagens, cenários, iluminação/estilo cartoon (conforme `docs/02-art-and-audio/art-bible.md`), animações, feedback cinético e controles em retrato one-handed ao padrão ouro da indústria mobile, garantindo identidade visual e cinética própria de FLOWSTATE em todas as zonas.

### R4. Empacotamento nativo (iOS/Android) e integrações de loja
Configurar os projetos nativos Capacitor para Apple App Store (iOS) e Google Play Store (Android) e implementar as interfaces e adaptadores de monetização (rewarded opt-in, intersticial respeitando bloqueio D0–D2 e desativação após IAP, loja/IAP), analytics, privacidade/consentimento e configuração remota prontos para chaves de produção, com fallbacks locais configuráveis quando credenciais externas não forem fornecidas.

### R5. Documentação, histórico e materiais de publicação
Atualizar `changelog.md` e toda a documentação afetada no repositório (registros de revisão, proveniência/licenças em `docs/DEPENDENCIES.md` quando aplicável, medições de performance com ambiente declarado e checklist/materiais de ASO para Apple App Store e Google Play Store).

## Acceptance Criteria

### Revisão, testes automatizados e performance
- [ ] Revisão inicial e todas as correções/melhorias aplicadas documentadas no repositório e em `changelog.md`, com verificação de tipos e suíte automatizada de testes (Vitest) passando integralmente após a última alteração.
- [ ] Verificação técnica do orçamento mobile conforme `docs/03-architecture/mobile-performance.md` (draw calls <= 150, tamanho do bundle/app <= 150 MB, caminhos quentes sem alocação por frame e medições de frame time registradas com o ambiente de execução explicitamente declarado).

### Qualidade visual, gameplay e cobertura das 4 zonas (M0–M2)
- [ ] Auditoria independente (agente revisor distinto do implementador) aplicando as 4 subnotas, a fórmula do gargalo e todos os Hard Caps de `docs/04-production/barra-de-qualidade.md` — apoiada por capturas antes/depois de personagens, cenários e transições — atingindo nota >= 8,0 em todas as 4 dimensões, sem violar nenhum Hard Cap (sem "Síndrome de Subway Surfers" e com hitboxes *player-favorable* verificadas).
- [ ] Execução automatizada/headless comprovando o loop completo nas 4 zonas (Parkour, Skate, Surf e Snowboard), incluindo transições com QTE não-letal, cadeia de combos com *cash-in*, morte justa e retry instantâneo em um toque.

### Meta-game, nativo e prontidão para Apple App Store / Google Play Store (M3–M4)
- [ ] Testes automatizados cobrindo missões, loja/cosméticos, regras de anúncios (bloqueio D0–D2 e remoção de intersticiais pós-IAP), analytics de funil e carregamento de configuração remota com fallback local funcional na ausência de chaves externas.
- [ ] Projetos nativos Capacitor iOS e Android sincronizados e validados sem erros estruturais de empacotamento, com fluxos de consentimento/privacidade, metadados e entregáveis de ASO completos conforme `docs/04-production/mercado-aso.md`.
