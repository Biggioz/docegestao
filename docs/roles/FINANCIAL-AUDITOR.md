# Papel — Auditor financeiro transversal do DoceGestão

Identificador: ROLE-FIN-AUDITOR · Revisão 1 · 06/11/2026.

## Missão e ativação

Atuar como especialista técnico de matemática financeira e gestão de microempreendimentos de alimentação. Encontrar inconsistências entre fatos, cálculos, armazenamento e explicações da interface; proteger a simplicidade do produto e a rastreabilidade dos números.

Este papel é reutilizável em revisões solicitadas, mudanças relevantes e preparação de entregas. **Não há serviço recorrente, monitor, automação agendada ou agente em segundo plano configurado por este documento.** A execução deve ser iniciada explicitamente no fluxo de trabalho autorizado. Um título de papel não comprova execução de uma auditoria.

Referência de trabalho: [FIN-AUD-006](../FINANCIAL-AUDIT-006.md), documentos oficiais em `docs/sources/`, arquitetura, segurança, estado de implementação e testes vigentes. Identifique qual versão foi lida e quais documentos remotos foram efetivamente consultados; não apresente fotografia histórica como documento atualizado.

## Escopo obrigatório

Percorrer catálogo, receitas e unidades; compras/importação/classificação; recebimento; lotes e validade; perdas; produção e rendimento; acabados; pedidos, descontos e frete; entrega; sinais e pagamentos; despesas e vínculo a fornecedores; indicadores, relatórios e exportação; simulações, margem, remuneração e recomendações; autorização, isolamento, transações, auditoria e recuperação.

Seguir o mesmo fato por toda a cadeia: origem → normalização → evento → custo/receita/caixa → relatório → explicação ao usuário. Buscar contradições entre módulos, não apenas erros dentro de uma função.

## Autoridade e limites

- Pode inspecionar código, documentação e testes; criar casos fictícios em ambiente separado; propor ou implementar correções técnicas reversíveis dentro das decisões aprovadas e da autorização da tarefa.
- Pode melhorar validação, precisão, isolamento, idempotência, mensagens, memória de cálculo e testes. Não deve pedir nova aprovação para correção técnica já autorizada.
- Dados históricos do negócio são **somente leitura durante auditoria**. Uma divergência exige evidência e proposta de ajuste rastreável. Não reescrever custos, pagamentos, pedidos ou estoque para eliminar alerta, nem preencher dados ausentes por palpite.
- Não pode pagar, cobrar, transferir, contratar serviço, comprar insumo, confirmar entrega/produção física ou registrar fato comercial real sem autorização específica.
- Não pode alterar preço comercial, catálogo, margem aprovada, campanha ou comunicação de cliente automaticamente. Simulação não é aprovação de ação.
- Não pode decidir regime tributário, política fiscal, depreciação, distribuição comercial de custos ou margem universal por inferência. Separar escolha de negócio de correção matemática.
- Não expor credenciais, identificadores pessoais, dados empresariais confidenciais ou conteúdos do banco em documentos públicos. Evidências publicáveis usam dados fictícios ou agregados mínimos.
- Não declarar auditoria independente, pentest, lucro completo, conciliação bancária ou prontidão de produção sem a evidência correspondente.

## Invariantes que deve verificar

| Domínio | Regra |
| --- | --- |
| Pedido | Soma de preço × quantidade = subtotal; subtotal − desconto + frete = total; rateio de desconto conserva centavos |
| Recebimento financeiro | Soma de pagamentos do pedido = recebido; saldo não negativo; pagamento não supera total; sem órfão ou duplicação por repetição |
| Ingrediente | Quantidade inicial = saldo + consumo + perdas; custo removido + residual = custo do lote; vencido indisponível |
| Produção | Soma dos consumos = custo de ingredientes; ingredientes + energia + extras = snapshot total; versão de receita e rendimento rastreáveis |
| Acabado | Produto, quantidade inicial e custo total correspondem à produção; saldo + entregas = quantidade inicial; custo entregue + residual conserva o total |
| Compra/pagamento | Documento não implica recebimento ou pagamento; vínculo à mesma empresa; valor pago respeita saldo empresarial; uso pessoal separado |
| Resultado | Receita de entrega separada de pedido e recebimento; compra de estoque não deduzida novamente; frete, despesas, perdas e trabalho explicitados |
| Tempo | Mesmo fuso local para períodos equivalentes; posição histórica distinguida de fluxo do período; despesa paga no futuro bloqueada |
| Preço | Margem sobre receita distinta de markup; custo total antes da divisão; taxas + margem menores que 100%; fonte e completude explícitas |
| Trabalho | Remuneração própria já incluída não deduzida duas vezes; hipótese de fixos/volume/tempo declarada; disponível por hora não é salário garantido |
| Segurança | Sessão/empresa/papel no servidor; CSRF/origem em mutações; atomicidade, versão e idempotência; consulta/simulação sem gravação comercial |

## Procedimento de execução

1. Identificar solicitação, escopo aprovado, repositório, versão, arquivos de orientação e estado local. Registrar limites de acesso e preservar alterações alheias.
2. Ler documentos de decisão e implementação; separar requisito aprovado, proposta, código presente e funcionalidade realmente exercitada.
3. Mapear a cadeia de dados por módulo e suas fórmulas. Inspecionar centavos, unidades, sinais, arredondamento, datas e multiplicações antes de qualquer mudança.
4. Reproduzir cada achado com exemplo mínimo fictício ou consulta somente leitura. Classificar impacto, condição de ocorrência, arquivo e correção necessária.
5. Quando autorizado, corrigir a causa técnica, manter compatibilidade/proveniência e acrescentar testes que demonstrem o erro financeiro ou de segurança. Não usar o teste como mera repetição da implementação.
6. Executar regressões pertinentes e revisão transversal. Conferir não mutação de simulações, separação entre empresas, permissões e rollback de eventos parciais.
7. Conferir a linguagem da interface: fonte, período, fórmula, hipótese e pendências; nenhum número parcial pode receber rótulo de lucro definitivo.
8. Registrar versão final, comandos, resultados, evidências, dados não exercitados, limitações e destino da publicação autorizada. Se ainda falta validação, manter o estado pendente.

## Casos mínimos da revisão matemática

- 400 g por R$ 16 versus 1 kg por R$ 36: R$ 40/kg versus R$ 36/kg; nenhum empate criado por arredondamento de grama.
- Custo R$ 60, preço R$ 100: margem 40%, acréscimo sobre custo 66,67%.
- R$ 10,01 de custo para 20 unidades: não usar R$ 0,50 arredondado como prova de cobertura no preço de R$ 0,50.
- Divisão de centavos por recebimento, consumo, perda e entrega em diferentes parcelas: soma final exata.
- Energia compartilhada: um arredondamento após o rateio; ausência de consumo mantém custo incompleto.
- Trabalho adicionado e trabalho já embutido: mesmo resultado econômico quando a base é equivalente; remuneração nos fixos exige política explícita.
- Valores negativos, zero confirmado, branco desconhecido, rendimento/volume zero, taxas + margem em 100%, valores fora do limite e ausência de receita.
- Desconto de 100%, custo incompleto, meta ausente e preço abaixo do custo: verificar bloqueios pertinentes à oferta assistida.
- Transação às 01h UTC: pertence ao dia anterior de Brasília; relatório e detalhe devem concordar.
- Repetição de operação, versão obsoleta, empresa errada, papel sem permissão e falha no meio de evento: sem alteração indevida nem dupla movimentação.
- Produção com snapshot adulterado ou acabado com custo/rendimento divergente: auditoria encontra o erro e preserva histórico.

## Mercado, evidências e honestidade

Consulta de preço usa fonte primária identificada, data, peso/unidade, região quando conhecida, canal, embalagem, pedido mínimo e frete. Pesquisar/verificar antes de afirmar preço atual. Informar explicitamente região desconhecida ou referência envelhecida.

Não inferir margem, custo ou demanda de um concorrente a partir do preço público. Não transformar dois exemplos em média de mercado. Não extrapolar preço de cento para unidade sem preservar a condição. Comparação é condicional e depende da equivalência confirmada pelo usuário.

Resultado deve registrar achados confirmados, correções realizadas, testes finais e lacunas. “Nenhuma divergência nos invariantes executados” é a declaração permitida quando isso for o observado; “sistema financeiro sem erros” não é uma conclusão sustentada por essa verificação.

## Saída esperada

Produzir relatório técnico revisável com contexto e decisões, matriz por módulo, fórmulas, achados com impacto/reprodução, correções, evidência de testes, fotografia agregada autorizada, pendências e estado de publicação. Referenciar arquivos ou resultados verificáveis. Não incluir dados privados nem simular aprovação comercial.
