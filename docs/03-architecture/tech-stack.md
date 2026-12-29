# Tech Stack — FLOWSTATE

Engine **decidida: Three.js + Capacitor** — [ADR 0001](adr/0001-engine-selection.md) aceita em 29/12/2026 pelo critério "100% desenvolvido por IA"; critério de escape para Unity se o benchmark do M0 falhar.

| Camada | Escolha / candidatos | Estado |
|---|---|---|
| Engine/render | Three.js (WebGL2; WebGPU onde a WebView suportar, como bônus — feature só-WebGPU nunca estrutural) | **Decidido, ADR 0001** |
| Empacotamento | Capacitor (WebView nativa + plugins: ads, IAP, push, haptics, review prompt) | **Decidido, ADR 0001** |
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

## Infraestrutura recomendada — relatório Gemini 29/12/2026

| Camada | Recomendação do relatório | Nota |
|---|---|---|
| Mediação de ads | **AppLovin MAX** (bidders AppLovin/AdMob/Unity Ads/Mintegral/Moloco/Liftoff) | Liderança 2026 segundo Tenjin via relatório; nunca 2 SDKs de mediação no mesmo binário; ILRD ao MMP antes de comprar tráfego |
| Backend/save/remote config/leaderboards | **Unity Gaming Services (UGS)** ou **Azure PlayFab** | UGS integra nativo se engine=Unity; PlayFab se A/B estatístico/ML de churn pesarem. Sem servidor próprio no MVP |
| Analytics/crash | **GameAnalytics + Firebase Crashlytics** | Vigiar Android Vitals: crash percebido <1,09%, ANR <0,47% |
| IAP | Unity IAP + validação server-side; RevenueCat se assinaturas complexas | Depende da engine (ADR 0001 pendente) |
| Áudio | FMOD Studio | Ver [audio-direction.md](../02-art-and-audio/audio-direction.md) |
| QA em aparelho real | Firebase Test Lab (game loops) + profiler da rota escolhida | Gate térmico de 30 min |

Estas escolhas pressupõem em parte a rota Unity do relatório; na rota Three.js+Capacitor os equivalentes (plugins Capacitor de ads/IAP, backend próprio leve/Firebase) precisam de spike próprio — não assumir paridade. Engine decidida na [ADR 0001](adr/0001-engine-selection.md); equivalentes web dos SDKs acima precisam de spike próprio.
