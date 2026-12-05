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

## DIR-UX-INTERACT-001 — critérios transversais (05/12/2026)

Aprovada pelo responsável e registrada nos cinco documentos oficiais. A inteligência
na escolha dos controles é um critério de desenvolvimento, não uma nova inteligência
comercial ou mudança automática e imprevisível da interface.

Antes de alterar a tela, mapear tarefa, campo/indicador, origem e estado, ação, controle
existente, alternativa, justificativa (frequência, opções, precisão, risco), destino,
consequência, estado vazio/erro/pendência, retorno, permissão e teste. Reusar o componente
existente quando adequado. Primeira visão: decisão e ação principal; segunda: composição,
origem e histórico; terceira: correção/configuração. Não ocultar custo parcial, descontos
aplicados, riscos ou consequências. Preservar contraste e identidade visual.

| Controle | Critério de escolha |
| --- | --- |
| Campo com rótulo persistente | Entrada exata de moeda, quantidade, texto, data; unidade e validação explícitas |
| +/− com entrada numérica | Contagem discreta e frequente; limites e digitação alternativa |
| Slider + valor editável | Explorar margem, desconto ou volume; sem arraste obrigatório nem perda de precisão |
| Rádio/segmentação | Uma escolha entre poucas opções claras; não presumir decisão material |
| Checkbox | Escolhas múltiplas ou confirmação explícita, com rótulo |
| Busca/seleção | Catálogos extensos, reutilização de cadastro e criação contextual |
| Switch | Preferência binária imediata e reversível, não transação |
| Link/card com seta e rótulo | Consultar composição ou origem sem alterar dados |
| Acordeão/menu textual | Informações e ações secundárias, descoberta fácil |
| Botão com verbo explícito | Salvar, confirmar, receber, produzir; feedback verdadeiro |
| Remover/arquivar/excluir | Distinguir escopo e consequência, revisar/confirmar ou desfazer conforme domínio |

Cenários adicionais (critérios aprovados, testes ainda não executados):
- UX-10: pessoa reconhece quais valores são editáveis e quais são calculados; abre custo,
  margem, estoque ou venda pelo próprio indicador; volta com contexto e sem mutação.
- UX-11: alterna entre toque, teclado, digitação exata e controles incrementais; não há
  dependência exclusiva de arraste, cor, hover, placeholder ou tooltip.
- UX-12: simulação de desconto, taxas e volume fica recolhida até uso; efeitos ativos,
  custos desconhecidos, alertas materiais e ação principal continuam visíveis.
- UX-13: composição de custo mostra grupos variáveis e fixos rateados apenas quando
  válidos; itens conhecidos em ordem decrescente, R$ e percentual da base identificada;
  desconhecidos separados; valores reconciliados com o motor, sem dupla contagem.
- UX-14: editar, remover vínculo, arquivar, cancelar ou excluir não confundem efeitos;
  revisão/confirmacão e recuperação são testadas conforme risco; salvar não duplica.
- UX-15: iniciante identifica o controle e prevê o efeito sem tutorial obrigatório;
  validar com pessoas reais consentidas e medir resultados, não presumir aprovação.

WCAG 2.2 AA como referência; 44px é alvo interno quando viável, não requisito AA
universal. Fontes: https://www.nngroup.com/articles/ten-usability-heuristics/ ;
https://www.nngroup.com/articles/progressive-disclosure/ ;
https://www.nngroup.com/articles/icon-usability/ ;
https://design-system.service.gov.uk/components/ ;
https://www.carbondesignsystem.com/building-blocks/core/components/slider/guidelines ;
https://www.w3.org/TR/WCAG22/ ;
https://developers.openai.com/plugins/concepts/ui-guidelines .

### Refinamento de minimalismo funcional (05/12/2026)

Aprovado: as prévias compactas com quatro indicadores de precificação e composição em rosca/lista ordenada são referência visual. Orientar pelo próprio controle: contorno para entrada, seta discreta para consulta, hierarquia e verbo para ação. Não ocupar espaço com legendas repetitivas como “editável por você” ou “calculado pelo sistema”, nem ícones e textos decorativos. Preservar rótulos, nomes acessíveis, foco, contraste, consequências críticas e ressalvas financeiras junto aos valores. Ajuda sob demanda. UX-15 deve verificar reconhecimento espontâneo sem instrução adicional. Não confundir minimalismo com ocultação de informação material.
