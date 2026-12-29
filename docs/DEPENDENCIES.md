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
2. **Git LFS obrigatório:** binários (`.glb`, `.gltf`, `.fbx`, `.blend`, `.png`, `.tga`, `.psd`, `.hdr`, `.ktx2`, `.wav`, `.ogg`, `.mp3`, `.mp4`) são versionados via Git LFS (ver `.gitattributes`). Fontes brutas ficam em `raw-assets/`.
3. **Um dono por asset:** todo asset tem um responsável único e segue os prefixos `env_`, `prop_`, `char_`, `veh_`, `fx_`, `ui_`.
4. **Orçamento:** respeitar [asset-budget.md](02-art-and-audio/asset-budget.md) e [mobile-performance.md](03-architecture/mobile-performance.md) (bundle alvo ≤100 MB, alerta CI >130 MB, bloqueio CI >160 MB).

### Registro de Assets (M0+)

| Asset / Prefixo | Origem / Ferramenta | Licença | Dono | Data | Status |
|---|---|---|---|---|---|
| *Nenhum asset externo no M0* | 100% procedural (malhas Three.js + WebAudio sintetizado) | Próprio | FLOWSTATE | 29/12/2026 | Ativo no protótipo M0 (bundle web `0,703 MB`, APK debug `4,33 MB`). |
