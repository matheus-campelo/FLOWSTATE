# Orçamento de Assets Mobile (Asset Budget)

Tetos medidos, não desejados (lição do BROOMMATES). Orçamento de frame completo em [mobile-performance.md](../03-architecture/mobile-performance.md); asset novo declara custo em MB/tris no PR.

| Categoria | Limite alvo | Observações |
|---|---|---|
| Personagem jogável | 5.000–8.000 triângulos | 1–2 materiais; contorno inverted hull incluído na conta |
| Prancha / skate / equipamento | 800–1.500 triângulos | Atlas compartilhado com o personagem |
| Obstáculo comum | 300–1.200 triângulos | Sem geometria oculta; pooling obrigatório |
| Props de cenário (perto) | ≤1.500 triângulos | Longe: sem contorno, LOD agressivo |
| Texturas | 512²–1024² em atlas (KTX2) | Cor chapada dispensa textura onde der; residentes ≤256 MB |
| Draw calls/frame | ≤150 (cena cheia, contorno incluído) | Instancing/batching; medir na cena-régua |
| Triângulos visíveis | ≤600 mil | Aparelho de referência: Galaxy A54 / iPhone 12 |
| Áudio | Loops curtos comprimidos | Custo em MB declarado; stems por zona |

Regras: GLB (meshopt), escala em metros, pivô padronizado, licença registrada em `docs/DEPENDENCIES.md`, um dono por asset, print de aprovação na cena-régua da zona antes de entrar.
