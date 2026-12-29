# Direção de Áudio

## 1. Trilha adaptativa por esporte
Base rítmica única (BPM compartilhado — a energia Hi-Fi Rush) com camadas (*stems*) que entram/saem conforme a modalidade ativa e o nível de combo, sem corte na transição:
- **Parkour:** percussão urbana / funk-rock percussivo.
- **Skate:** baixo marcante, guitarras punk/pop.
- **Surf:** synths abertos, atmosfera solar.
- **Snowboard:** eletrônica energética / guitarras para sensação de velocidade.

## 2. SFX e feedback
Cada ação chave (pulo, grind, near-miss, transição perfeita, coleta, queda) com resposta imediata e leve variação de pitch contra fadiga. Transição perfeita tem assinatura sonora própria — é o momento do clip. Haptics curtos em impacto/transição (plugin nativo), respeitando a configuração do aparelho.

## 3. Orçamento
Áudio comprimido (ogg), stems em loop curto; custo em MB declarado por asset e registrado como os demais (ver [asset-budget.md](asset-budget.md)). Música licenciada/própria com proveniência registrada — nada de faixa comercial sem licença.

## Trilha adaptativa — relatório Gemini 29/12/2026

- **FMOD Studio, BPM constante 124–128**, vertical layering: bateria+baixo contínuos; 4 stems por esporte (funk-rock parkour, punk-synth skate, surf-rock surf, electro-rock snowboard) com crossfade quantizado no compasso via parâmetro `ActiveSport`.
- `ComboIntensity` (0–1) abre camadas conforme o Style Rank; callbacks de batida sincronizam pulso emissivo do cenário e o selo ON BEAT.
- Orçamento: SFX curtos decompress-on-load (mono 22 kHz), médios compressed-in-memory, stems em streaming, 16–24 vozes reais máx. em aparelho fraco.
- Ressalva: FMOD é recomendação do relatório acoplada à rota Unity; com a engine decidida em Three.js + Capacitor ([ADR 0001](../03-architecture/adr/0001-engine-selection.md)), a implementação é WebAudio próprio com os mesmos stems/BPM e callbacks de batida.
