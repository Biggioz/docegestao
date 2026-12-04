# UX-TEST-001 — validação contínua de usabilidade

Aprovado em 04/12/2026. Complementa GOV-SYNC-001 e DIR-UX-QUALITY-001. Consultar a versão vigente do Blueprint e especificações antes de alterar fluxos. Esta instrução não comprova testes executados.

## Procedimento de cada incremento
1. Identificar tarefa real e resultado útil. Conferir código e testes existentes antes de propor mudanças.
2. Revisar jornada com perfis sintéticos (iniciante, experiente, mobile, produção com vários produtos). Registrar hipóteses, não resultados de participantes.
3. Priorizar bloqueio, erro financeiro/operacional, perda de dados e atrito recorrente; evitar redesenho por preferência estética.
4. Reutilizar componentes existentes. Uma ação principal textual por momento; rótulos claros, ajuda contextual, menus secundários, feedback real e erros recuperáveis. Não ocultar custo parcial/estimado nem riscos materiais.
5. Executar testes existentes e casos novos em ambiente fictício. Validar teclado, foco, nomes acessíveis, contraste, zoom, 320/360/390px e desktop, rede instável e retomada de rascunho. Verificar a versão local e Sites quando afetadas.
6. Validar com participantes reais mediante consentimento; observar sem instruções que induzam o caminho. Medir sucesso, tempo, retrocessos, erros, perguntas repetidas e satisfação. Usar evidências anonimizadas.
7. Registrar commit, ambiente, caso, resultado, evidência, severidade, correção e reteste. Gate: falha material bloqueia apenas o fluxo afetado. Não declarar prontidão sem evidência.

## Matriz mínima de cenários
| ID | Tarefa | Resultado esperado |
| --- | --- | --- |
| UX-01 | Começar por compra ou receita | Reaproveitar dados confirmados, não impor ordem rígida |
| UX-02 | Nota com ingrediente, embalagem, item pessoal e item ambíguo | Classificação revisável, estoque somente após recebimento confirmado, duplicidade bloqueada |
| UX-03 | Receita com rendimento em g/ml/un, um ou vários produtos | Quantidades explícitas, conversão validada, vínculo posterior e rascunho recuperável |
| UX-04 | Produção e montagem de dois produtos da mesma base | Saldo compartilhado e conservação de quantidade/custo; sem dupla baixa |
| UX-05 | Precificar com custo desconhecido | Exibir incompletude, distinguir margem de multiplicador, não alterar preço por simulação |
| UX-06 | Pedido, entrega e pagamento separados | Eventos confirmados, idempotentes, sem duplicação ou reescrita de histórico |
| UX-07 | Interromper, voltar e retomar | Dados preservados, foco e erro contextual, sem efeitos involuntários |
| UX-08 | Celular/desktop, teclado e zoom | Ação principal acessível, ajuda por toque/teclado, sem corte de controles |
| UX-09 | Sessões e permissões distintas | Isolamento entre empresas, nenhuma informação privada em evidências |

## Indicadores iniciais de piloto
Metas propostas para validação: >=90% de conclusão sem ajuda; venda simples em até 30s (produto já cadastrado); satisfação >=4,5/5; zero perguntas redundantes, movimentos indevidos, divergências financeiras e perda de dados nos casos testados. Informar amostra e condições; não apresentar metas como resultados. Separar sucesso em teste sintético de sucesso observado com pessoas.

## Responsabilidades
AG-01 coordena; AG-02 lidera UX; AG-03 verifica referências; AG-04 verifica estoque/produção; AG-05 verifica métricas; AG-06 verifica arquitetura e segurança; AG-07 verifica regressão e acessibilidade; AG-08 registra. Acionar somente os papéis necessários, conforme DIR-AG-GOV-001. Não implica agentes autônomos.

## Referências e limites
- https://www.looppanel.com/blog/how-to-use-chatgpt-for-usability-test — metodologia, sem contratação.
- https://github.com/openai/apps-sdk-ui — padrões de interface. A stack 0.15.0 não usa React; adaptar padrões aos componentes HTML/CSS/JS, não instalar dependência nem migrar por padrão.
- Preservar DEC-025 e DEC-027..031, REC-MULTI-001, invariantes financeiros, histórico, isolamento, segurança e limites de publicação. Dados comerciais reais não são massa de teste. Não liberar produção por documentação.
