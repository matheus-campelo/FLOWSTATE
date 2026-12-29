# Lições do BROOMMATES aplicadas ao FLOWSTATE

Versão 0.1 — 29/12/2026. O BROOMMATES (co-op extraction em Godot, M3 jogável, onda visual de 28/12/2026) ensinou caro. Este documento registra o que transfere — para não pagar duas vezes pela mesma lição.

## O que transfere (e vira regra aqui)

1. **Gate de diversão cedo, humano e com critério escrito.** No BROOMMATES, o playtest de 24/12 ("não há diversão real em dividir a vassoura") valeu mais que meses de sistema. Aqui: cada zona prova diversão em caixa cinza com gente de fora antes de ganhar arte ou conteúdo.
2. **Direção de arte travada antes de modelar.** O mago virou "gnomo fofo" porque "toy" foi otimizado sem o "doidinho" — brief errado iterado 20 vezes continua errado. Aqui: referência visual aprovada pelo Matheus por zona/modo antes de produzir asset.
3. **Nota honesta, sem inflar.** Swarm se autoavaliou 7,5–8,0; auditoria independente deu ~5,7; revisores deram 4,1–5,8 por família. Aqui: revisor independente em entrega visual, defeito residual declarado, ninguém declara vencedor abaixo da barra.
4. **Print antes/depois e close-up de junção.** "Olhos desencaixados e partes descoladas" só apareceu porque o Matheus olhou. Aqui: toda entrega visual com prints nas mesmas câmeras + close-ups, olhados por quem entrega.
5. **Um dono por asset/sistema.** Integração da iter.2 só funcionou com dono único; frentes paralelas no mesmo arquivo viram conflito. Aqui: dono nomeado por sistema e por asset.
6. **Sequencial, sem saturar a máquina.** Oito frentes simultâneas levaram o load da VM a 30+ e derrubaram o próprio ferramental; o Matheus mandou um de cada vez, mesmo demorando o dia todo. Aqui: marcos sequenciais, uma frente pesada por vez.
7. **Iteração paramétrica tem teto.** Vinte iterações de parâmetro entregaram ~5/10 em todas as famílias; o salto era escultura/material. Aqui: quando o tuning bate no teto, muda-se a abordagem (forma, sistema, referência), não se gira o mesmo botão.
8. **Legibilidade e saturação alta.** Correção permanente: cor de identidade saturada, leitura em thumbnail e em velocidade. Realismo lavado não passa.
9. **CI e testes desde o dia 1.** Suíte verde (714/714) foi o que permitiu integrar sem medo; CI vermelho da main virou bloqueio de aceitação. Aqui: testes e orçamento de performance medidos desde o M0.
10. **Repo como fonte única.** GDD, contratos, decisões e licenças no repo; base defasada e decisão fora do repo custaram retrabalho. Aqui: documento vivo, decisão registrada ou não aconteceu.
11. **Licença e proveniência de tudo.** Só CC0/CC-BY comercial ou próprio, registrado. Vale igual para fotogrametria e asset de IA.
12. **Orçamento medido, não desejado.** Tris, draw calls e fps com teto numérico e medição em cena real desde cedo — "otimiza depois" não existe.
13. **Checklist verde não é diversão e runner de desvio não é FLOWSTATE — âncoras humanas mandam (lição do próprio FLOWSTATE, 29/12/2026).** Mesmo com revisor independente sem `fork`, o rascunho de M1 recebeu `"7,6/10"` por entregar CI verde, `54–60 DC` e features mecânicas, apesar de ter sido construído sobre a base superada `GameApp`/`WorldRenderer` que o Matheus já havia avaliado como **Nota 2/10** (`63bc915`), enquanto o Voo da Arara (`6c3e8d6`) foi ancorado como **Nota 4/10** com o diagnóstico adicional de estar *"muito Subway Surfers, precisando de identidade, dinamicismo, manobras, etc"*. Regra permanente em [barra-de-qualidade.md](barra-de-qualidade.md): CI verde vale **0 pontos extras**, Hard Caps por âncora/identidade (`≤3,0` greybox; `≤4,5` nível Voo da Arara atual; **`≤5,0` "Síndrome de Subway Surfers"** quando o loop ainda é desviar de obstáculos estáticos em corredor reto com câmera rígida e sem manobras ativas encadeáveis nem identidade própria), nota limitada pelo gargalo `min(subnotas) + 1,0` e proibição de construir marco novo sobre base superada.

## O que NÃO transfere

- **Estética claymation tátil** — é a identidade do BROOMMATES; o FLOWSTATE é cartoon gráfico estilo Hi-Fi Rush. Não misturar.
- **Godot/Forward+ e seu pipeline** — aqui é runner mobile em Three.js + Capacitor (ADR 0001), teto e ferramentas diferentes.
- **Friendslop co-op e extraction loop** — FLOWSTATE é runner solo mobile; social é ranking/evento, não co-op.
- **Escala de mundo por ilhas/módulos** — aqui a pista é infinita por chunks procedurais; o problema técnico é feel/performance mobile.
- **Preço/posicionamento Steam US$ 7,99** — mobile free-to-play (rewarded ads + IAP cosmético, sem pay-to-win); quem decide é retenção/CPI no soft launch.
