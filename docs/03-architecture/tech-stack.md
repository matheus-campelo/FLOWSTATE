# Tech Stack — FLOWSTATE

Decisão de engine **pendente de benchmark do M0** — ver [ADR 0001](adr/0001-engine-selection.md). Recomendação atual: **Three.js + Capacitor**, com critério de troca para Unity escrito antes.

| Camada | Escolha / candidatos | Estado |
|---|---|---|
| Engine/render | Three.js (WebGL2; WebGPU onde a WebView suportar, como bônus — feature só-WebGPU nunca estrutural) | Recomendado, ADR 0001 |
| Empacotamento | Capacitor (WebView nativa + plugins: ads, IAP, push, haptics, review prompt) | Recomendado |
| Alternativas avaliadas | Unity URP (plano B), Godot 4 mobile, React Native (descartado p/ 3D), PWA/TWA (descartado p/ lojas) | ADR 0001 |
| Linguagem | TypeScript estrito | Decidido se rota web |
| Build | Vite (build web = teste/A/B instantâneo) | Decidido se rota web |
| Testes | Vitest + simulação determinística; CI desde o dia 1 | Decidido |
| Assets | GLB (meshopt) + KTX2, Git LFS | Decidido |
| Analytics/crash | SDK com eventos próprios (funil, retenção, A/B) + crash reporting — fornecedor decide no M3 (Firebase/GameAnalytics/Sentry candidatos) | Pendente M3 |
| Ads/IAP | Mediação (AdMob/AppLovin MAX candidatos) + IAP nativo via plugin; RevenueCat candidato | Pendente M3 |
| Backend/live ops | Config remota + estado local primeiro, sync opcional depois (Firebase/PlayFab/UGS candidatos) | Pendente M3 |
| CI/CD mobile | GitHub Actions / Fastlane candidatos | Pendente M0/M4 |
| Versionamento | Git + Git LFS | Aprovado |

Sem métrica não há gate: analytics nasce no M3 (antes, em teste fechado), com consentimento/ATT e políticas das lojas desde o desenho.
