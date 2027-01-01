# Voo da Arara · teste no celular

Estado em 31/12/2026 — **sem resultado físico ou humano ainda**. Esta ficha registra o protocolo do [M0](../../ROADMAP.md). O [M0b](m0b.md) mede a hipótese de diferenciação separadamente. Use os arquivos da mesma revisão em todos os ensaios.

## Jogar ou medir

Na raiz, `npm --prefix game run build:standalone` cria `game/qa-artifacts/FLOWSTATE-Voo-da-Arara.html`. Acrescentar `-- --m0b` cria `FLOWSTATE-M0b.html`. Os dois contêm os recursos necessários. Use um navegador com WebGL 2. Alguns gerenciadores de arquivos do celular só mostram uma prévia do HTML.

Para servir a versão web na rede local de confiança, execute `npm --prefix game run build` e `npm --prefix game run preview -- --host 0.0.0.0`. Abra o endereço de rede informado pelo Vite no celular no mesmo Wi-Fi. Encerre o servidor com Ctrl+C depois do teste. O servidor de prévia expõe somente o build. Para fechar o requisito nativo, repita em builds Capacitor no Galaxy A54 e no iPhone 12.

| Sessão | Voo da Arara | Experimento isolado |
| --- | --- | --- |
| Partida normal | `/` | `/?m0b=1` |
| Desempenho e resumo local | `/?medir=1` | `/?m0b=1&medir=1` |
| Investigar um gesto com autorização da pessoa | `/?medir=gestos` | `/?m0b=1&medir=gestos` |

No HTML offline, acrescente somente `?medir=1` ou `?medir=gestos` ao nome do arquivo já aberto. Na pausa ou no resultado, expanda **Dados desta sessão** e use **Salvar JSON** ou **Copiar**. Sem permissão de área de transferência, selecione o texto e use a cópia do aparelho. Não há envio automático. Os dados do ensaio ficam na memória até recarregar ou fechar a página. A preferência de som e o recorde da corrida padrão continuam separados.

- O modo simples registra o tempo entre apresentações solicitadas ao navegador por `requestAnimationFrame`, contagens de desenho e até 64 tentativas com semente, configurações iniciais, primeira rota, primeiro tropeço, últimas 32 manobras e resultado. No M0b consulte também `result.trial` para passagem, velocidade, pouso, grind e primeiro erro.
- Só o modo de gestos inclui as últimas 1.024 amostras do contato aceito na pista, em pixels CSS, com tempo relativo ao início do gesto, instante da simulação, posição e ação lida. Toque nos menus, texto digitado e identificação da pessoa não entram no arquivo. Guarde o JSON localmente fora do Git.
- Para reproduzir a [issue #4](m0-intencao.md) no Windows, defina `$env:FLOWSTATE_QA_GESTOS` com o caminho absoluto do arquivo, execute `npm --prefix game test -- --run src/core/input-trace.test.ts` e depois `Remove-Item Env:FLOWSTATE_QA_GESTOS`. O teste reproduz o reconhecedor. Evite misturar teclado com toque. Uma divergência identifica a partida, o passo e a fase do contato. Registre à parte qual era a intenção da pessoa. Não se pode deduzi-la das coordenadas.

## Medição técnica

1. Anote revisão, modelo, sistema, navegador ou WebView, preset, taxa da tela, estado inicial de bateria, temperatura ambiente e modo de energia. Meça a abertura a frio até o menu e a primeira ação jogável. Filme o toque e a resposta para medir latência e reinício. Proposta de retry inferior a 1 s.
2. Rode em retrato, uma mão, no mercado e no mural, com e sem rival. Verifique desvio lateral longo, correção curta, diagonal para saltar, rasteira e continuação após interrupção. Registre primeiro gesto divergente e metro. Faça também uma gravação curta da passagem em cada telefone.
3. Colete pelo menos 15 min contínuos e **30 min no A54** em carga real. Faça outra tomada sem gravador de tela. Se houver pausas, quedas ou reinícios, anote-os. A soma das corridas não equivale a uma corrida ininterrupta. Compare cada minuto, sobretudo após o décimo, e o preset que de fato foi usado. Anexe a captura do profiler nativo para CPU, GPU, memória, aquecimento e apresentação.
4. Aplique o [contrato móvel](../03-architecture/mobile-performance.md). Verifique 60 fps, p95 ≤16,7 ms, tempo de trabalho sustentado ≤11 ms, até 150 chamadas, alvo térmico abaixo de 100 mil triângulos, pico de RAM abaixo de 600 MB, base e app no orçamento, menu frio em menos de 4 s e início jogável em até 5 s. Registre toda quebra de teto. Dados ausentes ficam N/D.

**Leitura do arquivo.** `perf.total` usa todos os intervalos ativos, sem limitar engasgos pela simulação. Os 60 blocos mais recentes incluem o minuto em curso. A resolução é de 0,01 ms e `p95Ms` é nulo sem amostra ou se o percentil cair na classe de 100 ms ou mais. Veja `frames`, `maxMs` e `over100`. `longestUninterruptedMs` separa interrupções. `assetsReadyMs` marca a carga dos recursos do cenário. `sceneReadyCpuMs` inclui a preparação gráfica da largada enviada pela CPU após a carga. Um toque antecipado tem prioridade sobre o segundo desenho de preparação. `firstDrawCpuMs` e `firstMotionCpuMs` medem do início da função de partida ao envio do primeiro desenho e ao primeiro envio após a simulação avançar. A apresentação no vidro, o consumo total de RAM e o tempo de GPU precisam de medição externa.

## Observação sem indução

Cinco pessoas externas para A, **outras cinco** para B. Nenhuma demonstração ou explicação dos controles. Entregue o celular já na capa. Não abra a ajuda. Aguarde uma reação espontânea ao resultado antes de conversar. Se a pessoa precisar de socorro, anote a intervenção. Use códigos anônimos.

**A · Corrida padrão.** Observe se em até 5 s a pessoa entende como agir. Depois da primeira morte registre a explicação dela para o erro, a percepção de justiça e se pede ou inicia outra corrida sozinha. Para passar, pelo menos três das mesmas cinco precisam satisfazer os três critérios.

| Código | Aparelho e preset | O que fez até 5 s | Rota e primeira falha | Fala literal e justiça | Repetiu sem convite | Três critérios |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | | | | | | |
| A2 | | | | | | |
| A3 | | | | | | |
| A4 | | | | | | |
| A5 | | | | | | |

**B · Experimento.** Não mostre o nome do arquivo, o vídeo, o relatório ou as respostas esperadas. Após a primeira tentativa, faça estas perguntas na ordem e transcreva as palavras da pessoa.

1. “O que você fez no jogo?”
2. “O que você faz aqui que não faz nos outros runners?”

| Código | Aparelho e preset | Rota e ações voluntárias | Primeira falha | Resposta 1 | Resposta 2 | Repetiu sem convite | Reconheceu ambos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B1 | | | | | | | |
| B2 | | | | | | | |
| B3 | | | | | | | |
| B4 | | | | | | | |
| B5 | | | | | | | |

Depois das respostas, classifique se a pessoa percebeu espontaneamente **a sequência de manobras e como a passagem influenciou a ação seguinte**. Reconhecer só uma mudança de cenário não basta. Mínimo de três entre cinco. Não converter esta amostra em projeção de retenção. Permanecem obrigatórios o teste A, o teste B, o aparelho, a revisão independente e a decisão de Matheus.
