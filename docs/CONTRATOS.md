# Contratos — FLOWSTATE

Versão 0.1 — 29/12/2026. Padrões que valem desde o primeiro commit. Mudança de contrato é decisão registrada aqui, não hábito novo silencioso.

## 1. Código

- TypeScript estrito, sem `any` sem justificativa em comentário.
- Um dono por sistema (ver estrutura em `ARQUITETURA.md`); comunicação entre sistemas por eventos/contratos tipados.
- Simulação em passo fixo desacoplado do render; nada de lógica de gameplay dentro de callback de render.
- Sem alocação por frame nos caminhos quentes (movimento, física, streaming) — GC hitch quebra o pilar do fluxo.
- Feature nova nasce com preset de qualidade pensado: o que degrada no baixo/médio está declarado no PR.

## 2. Assets e licenças

- Só **CC0/CC-BY comercial**, arte própria ou geração de IA modificada com proveniência declarada. Nada de asset sem origem.
- Todo asset externo registrado em `docs/DEPENDENCIES.md` (criado com o primeiro asset): nome, origem, autor, licença, modificação feita.
- Formato: GLB (meshopt/Draco), texturas KTX2, escala em metros, pivô padronizado por tipo, LOD quando aplicável.
- Asset cru não entra: retopo/LOD, material PBR conferido, print de aprovação na cena-régua antes do merge.
- Um dono por asset; quem altera, atualiza o registro.

## 3. Naming

- Arquivos de código: `kebab-case.ts`; classes/tipos: `PascalCase`; funções/variáveis: `camelCase`.
- Assets: prefixo por tipo — `env_` (cenário), `prop_`, `char_`, `veh_` (prancha/skate), `fx_`, `ui_`. Nome descreve o que é, não quem fez.
- Branches: `feat/`, `fix/`, `docs/`, `spike/` + slug curto. Spike não mergeia sem virar decisão registrada.

## 4. Pull requests

- PR pequeno e focado, no padrão que funcionou no BROOMMATES: o que muda, por quê, como foi provado.
- **Entrega visual exige prints antes/depois** nas mesmas câmeras + close-ups de junção. Sem print olhado, sem merge.
- Entrega de sistema exige número: fps, draw calls, tris, tempo de física — medidos, não estimados.
- Nota de qualidade só com revisor independente; defeito residual declarado no corpo do PR.
- Merge só com palavra do Matheus enquanto o projeto for dele solo; CI verde é pré-condição, não favor.

## 5. Testes

- Vitest desde o dia 1: unidade para matemática de movimento/onda/clima; simulação determinística para regressão de sensação (trajetórias gravadas).
- Orçamento de performance como teste: cena-régua roda e falha se estourar teto de draw calls/tris/tempo.
- Gate humano não é substituído por teste automatizado — teste prova que não quebrou; gente prova que diverte.

## 6. Documentação

- Decisão de design/arquitetura/arte registrada no doc correspondente no mesmo PR que a implementa.
- GDD é fonte única de design; este arquivo é fonte única de padrão; `DEPENDENCIES.md` é fonte única de licença.
- Documento desatualizado é bug: quem muda o comportamento, atualiza o doc.
