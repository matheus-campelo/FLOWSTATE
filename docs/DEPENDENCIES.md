# DEPENDENCIES — FLOWSTATE

Registro obrigatório de todas as dependências de código, SDKs e assets do projeto, conforme [AGENTS.md](../AGENTS.md). Nenhuma biblioteca ou asset externo entra no build sem linha registrada aqui.

Atualizado em: **29/12/2026** (M0 Parkour jogável — `feat/m0-parkour-prototype`, Node `22.23.5` / npm `12.2.2`, `git-lfs` `3.4.1`).

---

## 1. Dependências de Runtime (`game/package.json` → `dependencies`)

| Pacote | Versão instalada | Licença | Finalidade | Risco / Nota |
|---|---|---|---|---|
| `three` | `0.188.0` | MIT | Engine 3D WebGL2 (renderização toon/cel-shading, câmera, malhas procedurais) — [ADR 0001](03-architecture/adr/0001-engine-selection.md) | Baixo. Isolada em `src/render/` e `src/character/`; proibida via ESLint em `core/`, `track/`, `modes/`, `meta/`, `monetization/`, `analytics/`. |
| `@capacitor/core` | `8.7.2` | MIT | Bridge nativa iOS/Android sobre WebView para `com.flowstate.runner` | Baixo. Versão 8.x travada para compatibilidade com Node 22 (v9.x exige Node >=24). |
| `@capacitor/app` | `8.1.3` | MIT | Ciclo de vida do app (background/foreground, pausa automática, botão voltar Android) | Baixo. Encapsulado em `src/platform/`. |
| `@capacitor/haptics` | `8.0.3` | MIT | Feedback tátil leve (salto, stumble, transição, moedas) | Baixo. Encapsulado atrás de `IHapticsProvider`. |
| `@capacitor/preferences` | `8.0.2` | MIT | Persistência chave-valor nativa offline-first (recorde local, flags, save) | Baixo. Não armazenar segredos sensíveis sem encriptação. |
| `@capacitor/screen-orientation` | `8.0.3` | MIT | Travar orientação retrato (portrait) em dispositivos móveis | Baixo. Reforçado nativamente em `AndroidManifest.xml` e `Info.plist`. |
| `@capacitor/splash-screen` | `8.0.3` | MIT | Controle da splash screen nativa (`#191438`) no cold start | Baixo. |
| `@capacitor/status-bar` | `8.0.6` | MIT | Estilo e overlay da barra de status no mobile | Baixo. |

---

## 2. Dependências de Desenvolvimento (`game/package.json` → `devDependencies`)

| Pacote | Versão instalada | Licença | Finalidade | Risco / Nota |
|---|---|---|---|---|
| `@capacitor/cli` | `8.7.2` | MIT | CLI de sync/build dos projetos nativos Capacitor (`cap sync`) | Baixo. Alinhado ao `@capacitor/core@8.7.2`. |
| `@capacitor/android` | `8.7.2` | MIT | Plataforma nativa Android para Capacitor | Baixo. Projeto `game/android/` criado, portrait travado em `AndroidManifest.xml` e APK debug validado (`4,33 MB`). |
| `@capacitor/ios` | `8.7.2` | MIT | Plataforma nativa iOS para Capacitor | Baixo. Projeto `game/ios/` criado e `UISupportedInterfaceOrientations` travado em portrait em `Info.plist`. |
| `typescript` | `5.9.3` | Apache-2.0 | Compilador/verificador de tipos estrito (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`) | Baixo. Mantido em 5.9.x para compatibilidade com `typescript-eslint@8.79.0` (`<6.1.0`). |
| `vite` | `7.3.8` | MIT | Bundler/dev server web com suporte a `BASE_PATH` e code splitting | Baixo. Compatível com Node 22. |
| `vitest` | `4.1.12` | MIT | Framework de testes unitários e simulador de solvabilidade (CI) | Baixo. |
| `@vitest/coverage-v8` | `4.1.12` | MIT | Cobertura de código via V8 no Vitest | Baixo. |
| `@types/three` | `0.188.0` | MIT | Tipagens TypeScript para `three` | Baixo. Versão alinhada a `three@0.188.0`. |
| `@types/node` | `22.20.8` | MIT | Tipagens TypeScript para APIs Node (configs e scripts) | Baixo. Alinhado ao Node 22. |
| `eslint` | `9.39.5` | MIT | Linter JS/TS e guardrail de fronteira arquitetural (ADR 0001) | Baixo/médio: npm emite aviso de fim de suporte para ESLint 9; migração para ESLint 10 fica planejada em manutenção dedicada. |
| `@eslint/js` | `9.39.5` | MIT | Regras recomendadas oficiais do ESLint | Baixo. Alinhado a `eslint@9.39.5`. |
| `typescript-eslint` | `8.79.0` | MIT | Parser e regras recomendadas de TypeScript para ESLint | Baixo. |

> **Nota sobre ferramentas nativas/binários:** `git-lfs` `3.4.1` está instalado e configurado no repositório para binários futuros (`.gitattributes`).

> **Nota sobre GitHub Actions:** os workflows em `.github/workflows/` usam apenas actions oficiais (`actions/checkout@v4`, `actions/setup-node@v4`, `actions/setup-java@v4`, `actions/upload-artifact@v4`, `android-actions/setup-android@v3`). O deploy do GitHub Pages usa `git` puro para a branch `gh-pages` com `GITHUB_TOKEN`, evitando actions de terceiros.

> **Nota sobre `npm install` no npm 12:** o `postinstall` de `esbuild@0.28.2` (dependência transitiva do Vite) é bloqueado por padrão pela política `allowScripts` do npm 12; o binário pré-compilado (`@esbuild/linux-x64`) funciona normalmente em `vite build` e `vitest`.

---

## 3. Política de Assets, Áudio e Proveniência

Qualquer asset binário ou procedural externo adicionado ao projeto deve cumprir **todos** os critérios abaixo antes do merge:

1. **Licenças permitidas:** apenas **CC0**, **CC-BY (uso comercial permitido, atribuição registrada abaixo)**, **criação própria 100% original**, ou **geração por IA com proveniência declarada** (ferramenta, prompt/parâmetros, data, revisão humana). Licenças `NC`, `ND`, `SA` não aprovadas ou de origem incerta são **proibidas**.
2. **Git LFS obrigatório:** binários (`.glb`, `.gltf`, `.fbx`, `.blend`, `.png`, `.tga`, `.psd`, `.hdr`, `.ktx2`, `.wav`, `.ogg`, `.mp3`, `.mp4`, `.webp`, `.woff`) são versionados via Git LFS (ver `.gitattributes`). Fontes brutas ficam em `raw-assets/`.
3. **Um dono por asset:** todo asset tem um responsável único e segue os prefixos `env_`, `prop_`, `char_`, `veh_`, `fx_`, `ui_`.
4. **Orçamento:** respeitar [asset-budget.md](02-art-and-audio/asset-budget.md) e [mobile-performance.md](03-architecture/mobile-performance.md) (bundle alvo ≤100 MB, alerta CI >130 MB, bloqueio CI >160 MB).

### Registro de Assets (M0+)

| Asset / Prefixo | Origem / Ferramenta | Licença | Dono | Data | Status |
|---|---|---|---|---|---|
| `ui_capa.webp` | ImageGen, 1672 × 941. Com os três estudos de direção, compor capa horizontal sem texto com atleta de fones e jaqueta laranja saltando, rival de tranças, arara e cidade costeira | IA | FLOWSTATE | 29/12/2026 | Revisão humana pendente |
| `env_baia.webp` | ImageGen, 1774 × 887. A partir do primeiro estudo, pintar horizonte amplo da baía, mar, cidade, morro e bondinhos, sem interface nem atletas | IA | FLOWSTATE | 29/12/2026 | Revisão humana pendente |
| `env_mural.webp` | ImageGen, 1983 × 793. A partir do estudo da parede, criar textura frontal de mural turquesa com arara azul e amarela e penas acompanhando a corrida | IA | FLOWSTATE | 29/12/2026 | Revisão humana pendente |
| `ui_veloz.woff`, `ui_icon.svg` | Desenho vetorial original. Fonte de títulos criada com [contornos próprios](../raw-assets/arara/ui_veloz.py) e fontTools 4.61.1 (MIT, ferramenta de autoria) | Próprio | FLOWSTATE | 29/12/2026 | No build |
| `env_rio.hdr` | Sonda de luz RGBE 512 × 256 gerada localmente por [bake-sky.mjs](../game/scripts/bake-sky.mjs) com céu, sol e reflexos do bairro | Próprio | FLOWSTATE | 29/12/2026 | No build |
| Mapas de superfície e contato | Microtextura, normais, tabela ORM, emissão e decalque produzidos por [surface-maps.ts](../game/src/render/surface-maps.ts) | Próprio | FLOWSTATE | 29/12/2026 | Em memória |
| `env_duelo-pbr.png`, `env_mural-pbr.png`, `env_mercado-pbr.png`, `char_atleta-pbr.png`, `env_classico-pbr.png` | Capturas dos dois modos em Chromium com qualidade Alta | Captura própria | FLOWSTATE | 29/12/2026 | Documentação |
| Ícones de reinício, troféu e raio e composição do resultado | SVGs originais em [arara-view.ts](../game/src/ui/arara-view.ts) e composição em CSS com a capa já registrada, com assistência de IA | Próprio | FLOWSTATE | 31/12/2026 | No build |
| Tábua, sinalização de pouso, trilho e bandeirolas do M0b | Rig de skate do próprio projeto, pose em `arara-athlete.ts` e malhas procedurais em [m0b-deck.ts](../game/src/render/m0b-deck.ts) e `arara-city.ts`, com assistência de IA | Próprio | FLOWSTATE | 31/12/2026 | Experimento em memória |
| Fichas, claraboia, asfalto pintado, vegetação, trem, aves e atleta revisado | Procedural original em `arara-{city,mesh,roofs,scene,athlete}.ts` com assistência de IA. Inclui modelo chanfrado da bolsa, fones, tênis, animação de corrida e apoios articulados na claraboia, nos trilhos e na tirolesa | Próprio | FLOWSTATE | 31/12/2026 | Em memória |
| Toldos do mercado e elásticos | Lona listrada, frente recortada e resposta ao impacto em [arara-roofs.ts](../game/src/render/arara-roofs.ts) e [arara-scene.ts](../game/src/render/arara-scene.ts). Desenho procedural produzido em código com assistência de IA | Próprio | FLOWSTATE | 31/12/2026 | Em memória |
| Atletas, cidade, obstáculos, efeitos e áudio | Malhas e materiais Three.js em `arara-*.ts`, síntese WebAudio em `sfx-synth.ts` | Próprio | FLOWSTATE | 29/12/2026 | No build |
| `env_duelo.png`, `env_mural-jogavel.png`, `env_mercado-jogavel.png`, `ui_abertura.png`, `char_atleta.png`, `voo-da-arara.mp4` | Capturas do jogo em Chromium e vídeo da simulação a 20 fps por FFmpeg, sem áudio | Captura própria | FLOWSTATE | 29/12/2026 | Documentação |

Os [originais das texturas](../raw-assets/arara/) ficam fora do pacote. A versão web usa os derivados WebP de mesmo nome em `game/public/arara/`. Todos os arquivos são locais. As imagens de estudo e a apresentação continuam fora do jogo.

### Referências de pré-produção do [Voo da Arara](04-production/m0-voo-da-arara.md)

Material de planejamento fora do build, em [referencias/](04-production/referencias/). Responsável pela direção de arte do FLOWSTATE, Matheus. Registro de 29/12/2026. A captura é própria. A ferramenta ImageGen gerou os estudos de composição por IA. Instruções de geração resumidas abaixo. Matheus gostou da primeira imagem. A sequência completa aguarda revisão humana.

| Arquivo | Origem e instruções |
| --- | --- |
| `env_parkour-m0.png` | QA do commit `63bc915` com `game/scripts/visual-qa.mjs`, Chromium, semente 42, captura de corrida 390 × 844 |
| `env_voo-da-arara.png` | ImageGen, 941 × 1672, referência do avatar em `06-closeup-avatar.png` do mesmo QA. Reimaginar o atleta de jaqueta laranja e mochila turquesa em terceira pessoa, cel shading, cidade costeira brasileira, mercado à esquerda, mural da arara à direita, trem amarelo abaixo e torre ao fundo |
| `env_parede-da-arara.png` | ImageGen, 941 × 1671, com a primeira arte. Avançar a câmera, pé na parede vertical, asa pintada atrás do corredor, trem cruzando o vão e terraço de pouso à vista |
| `env_reencontro.png` | ImageGen, 941 × 1672, com os dois estudos anteriores. Reunir os atletas na torre, rival de tranças em ameixa e lima, torcida, posição e pausa no HUD |
| `FLOWSTATE-Voo-da-Arara.pdf` | Apresentação própria com os três estudos e diagrama vetorial do percurso. Montagem em ReportLab com Open Sans (Apache 2.0) e exportação por Ghostscript |
