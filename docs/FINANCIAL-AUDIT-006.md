# FIN-AUD-006 — Auditoria financeira transversal do DoceGestão

**Continuidade 0.8.0 — 07/11/2026:** [FIN-UX-008](FINANCE-008.md), 141 testes aprovados e 62 arquivos com sintaxe validada. Auditoria somente leitura antes/depois sem divergências nos invariantes executados; 27 entregas históricas incompletas preservadas. Não equivale a lucro completo, auditoria independente ou liberação de produção.

**Continuidade em 07/11/2026:** o resultado abaixo foi lido antes do incremento [FIN-UX-007 / 0.7.0](FINANCE-007.md), que mantém este relatório como histórico. Regressão final: 133/133 testes, 60 arquivos com sintaxe validada. Auditoria somente leitura antes/depois: zero erros nos invariantes executados, 27 entregas com custo incompleto preservadas. A nova verificação não transforma resultado parcial em lucro completo nem libera produção pública. Evidências atuais em [VALIDATION.md](VALIDATION.md).

Revisão: 0.6.1 · Data de referência: 06/11/2026, America/Sao_Paulo. Documento técnico para revisão e publicação no acervo do projeto.

**Estado: desenvolvimento local.** Esta revisão não libera o SaaS para produção, não certifica contabilidade, não constitui auditoria independente e não comprova fatos externos ao sistema. A validação final está registrada na seção 8; os limites permanecem explícitos.

## 1. Objetivo, origem e autoridade

Dar continuidade ao repositório existente e às conversas “Implementar SaaS DoceGestão” e “Pesquisa SaaS Financeiro e Estoque”, sem reconstruir o produto nem substituir decisões aprovadas. A solicitação atual autoriza inspeção transversal, correções técnicas, simulador explicável, testes e documentação; não autoriza pagamentos reais, alteração automática de preços comerciais ou decisões comerciais irreversíveis.

Foram usados o código de `src/`, a interface de `web/`, os testes e a documentação técnica, além das fotografias oficiais em `docs/sources/`: BLUEPRINT, MVP-PRD-001, UX-FORM-001, CRM-PRD-001, IMPL-PLAN-001, UX-DS-001 e UX-DASH-001. Os sete documentos remotos oficiais também foram lidos nesta execução pela integração Google Drive, incluindo os complementos 0.5.0 e 0.5.1 quando presentes. As fotografias locais foram preservadas como histórico. A versão deste relatório não altera as aprovações comerciais ou o compartilhamento dos originais.

Contratos preservados:

- DEC-027: dez inteligências operacionais e seis páginas EM BREVE; não reativar previsão, campanhas ou pesquisa automática de ofertas.
- DEC-028: recomendações explicam fonte, consequência e ação; revisão humana para operações de negócio.
- DEC-029: documento de compra, recebimento físico, consumo e pagamento são eventos diferentes; energia com origem e estado de completude.
- DEC-030: histórico equivalente por unidade, fornecedor e data; preço histórico não é oferta atual; custos realizados não são reescritos.
- DEC-031: pedido, confirmação de resumo, atendimento, entrega e recebimento permanecem separados; WhatsApp é assistido.
- DIR-FORM-001 e DIR-UX-NAV-001: fatos cotidianos, campos progressivos e indicadores consultáveis. Finanças mantém uma tela principal; o simulador é contextual, sem criar um conjunto de abas contábeis.

A implementação técnica não aprova um regime tributário, política fiscal, margem universal ou distribuição automática de custos entre produtos.

## 2. Matriz da varredura

| Área | Base inspecionada e invariantes | Tratamento nesta revisão | Limite real |
| --- | --- | --- | --- |
| Catálogo e receitas | Produto, versão da receita, rendimento, ingredientes, energia e extras | Meta de margem opcional, sem 30% presumidos; custo de referência com fonte e pendências | Cadastro não comprova custos completos nem validade sanitária |
| Compras e XML/OCR | Classificação pessoal/negócio, quantidade útil, valor líquido, duplicidade documental | Compra segue sem gerar estoque ou pagamento automático | XML/OCR exige conferência; frete, descontos e equivalência dependem da revisão |
| Radar de preços | Frações de preço por quantidade equivalente | Comparação por produtos cruzados BigInt; exibição por kg/L/1.000 un.; evita falso empate de centavos por grama | Observações não são amostra estatística nem ofertas vigentes |
| Recebimento e ingredientes | Quantidade inicial = saldo + consumo + perdas; preservação de centavos | Mantidos recebimento parcial, FEFO, isolamento e alocação acumulada de custo | Estoque físico e conservação do alimento exigem conferência externa |
| Produção e acabados | Consumos conciliam ingredientes; snapshot = ingredientes + energia + extras; acabado corresponde à produção | Auditoria concilia custo, produto e quantidade de origem; energia arredondada apenas após rateio | Não modela integralmente máquinas, equipe, subreceitas ou capacidade |
| Planejamento | Pedido aceito, acabado apto, rendimento e déficit de ingredientes | Somente leitura, sem baixa virtual persistida | Arredonda fornadas por encomenda; não é otimizador global de excedentes/custos |
| Pedidos e entregas | Itens − desconto + frete = total; custo por lote entregue | Custos históricos preservados; desconto acumulado conserva o total; frete apresentado separadamente | Sem devolução/estorno; pedidos encerrados não são reescritos |
| Recebimentos | Soma dos pagamentos = recebido do pedido; recebido não supera total | Transação, versão e idempotência; sinais separados de receita entregue | Declaração manual, sem conciliação bancária ou processamento monetário |
| Despesas e fornecedor | Data de fato pago; pagamento vinculado não supera saldo empresarial da compra | Data futura bloqueada; vínculo opcional com compra e saldo documental | Pagamentos antigos sem vínculo precisam de conciliação; sem vencimentos/parcelas completos |
| Perdas | Quantidade descartada e custo histórico do lote | Novo evento registra custo; auditoria sinaliza perdas legadas sem custo | Não inventar custo de perda antiga nem certificar descarte físico |
| Finanças e análises | Caixa, sinais, entregas, custos e despesas com semântica explícita | Visão parcial e indicadores de período; compra de estoque não deduzida novamente no resultado | Mistura gerencial de entregas com despesas pagas; não é fechamento por competência |
| Precificação e trabalho | Receita, taxa percentual, margem sobre venda, custo fixo atribuído, tempo e remuneração | Simulador determinístico com cenários e recomendação condicional; nenhuma gravação de catálogo | Volume é hipótese; remuneração desejada e aceitação comercial não são garantidas |
| Oferta assistida | Elegibilidade do cliente, foto, acabado apto e custo revisado | Proteção por fração original da receita, preço positivo e limite de contribuição/meta | Envio permanece humano; não presume crescimento da demanda |
| Segurança e recuperação | Empresa da sessão, papéis, CSRF/origem, idempotência, rollback, auditoria e backup | APIs financeiras exigem permissão financeira; testes com dados fictícios | Sem pentest independente, hospedagem/HTTPS públicos ou revisão externa de isolamento |

## 3. Conceitos financeiros e política gerencial

**Caixa registrado** é recebimentos declarados menos despesas efetivamente pagas. Não inclui saldo inicial, aportes ou conciliação bancária completa. Não é lucro. Um sinal recebido de encomenda ainda não entregue compõe caixa e adiantamentos, sem reconhecer automaticamente receita de produto entregue.

**Receita de produtos** é o subtotal das entregas menos seus descontos, pela data local de entrega. Pedidos confirmados/aceitos, pedidos em aberto, recebíveis e frete têm identificação própria. Comparar períodos exige usar America/Sao_Paulo para entregas, recebimentos e datas pertinentes; um evento às 01h UTC pode pertencer ao dia anterior em Brasília.

**Custo histórico** nasce dos lotes consumidos na produção e acompanha o acabado entregue. A última compra ou referência manual alimenta estimativas futuras e não altera lotes, produções ou entregas anteriores. A compra paga de ingrediente afeta caixa; seu consumo e a entrega apropriam custo ao produto. Deduzir a compra inteira novamente no resultado duplicaria esse custo.

**Resultado parcial** considera receita de produtos entregues menos custo histórico das entregas, perdas registradas e despesas fixas/variáveis pagas incluídas na visão. O frete e seu custo precisam de tratamento próprio. Competência, tributos, taxas, remuneração e possíveis duplicidades impedem classificá-lo como lucro líquido. O estado permanece INCOMPLETO e informa sua base.

**Saldo documental de compras a pagar** considera itens empresariais do documento menos pagamentos vinculados. Não afirma vencimento, inadimplência, recebimento físico ou dívida confirmada por fornecedor. Pagamento antigo sem vínculo não pode ser suposto inexistente nem gerar novo pagamento automático.

Categorias pessoais/retiradas, compras de estoque e despesas do período não devem ser confundidas. Aquisição de equipamento requer tratamento de investimento/ativo e política gerencial explícita; não é automaticamente custo variável de uma fornada. O sistema atual não substitui escrituração contábil ou fiscal.

## 4. Motor matemático e arredondamento

Moeda em centavos inteiros; ingredientes em milésimos da unidade-base; tempo em minutos; taxas e margens em pontos-base, sendo 10.000 pontos-base = 100%. Cálculos proporcionais usam BigInt e arredondam metade para longe de zero. Valores negativos devem seguir a mesma regra dos positivos. Custo unitário arredondado serve à apresentação e não deve ser multiplicado como fonte de custeio quando existe total da receita.

### Estoque e custo

Para custo original `C`, quantidade original `Q` e remoção acumulada anterior `a`, o custo de nova remoção `q` é:

`arred(C × (a + q) / Q) − arred(C × a / Q)`.

A diferença acumulada preserva os centavos ao fracionar recebimentos, consumos, perdas e entregas. A auditoria concilia quantidade e custo residual. Lote vencido é excluído da operação; a data de validade segue o dia local informado.

Custo de referência da receita: `Σ(preço total da observação × quantidade usada / quantidade observada) + energia + extras`. Rendimento real e rendimento esperado não devem ser confundidos. A produção registra o rendimento efetivo declarado.

Energia: `consumo por hora × minutos / 60 × preço por unidade × parcela do ciclo`. Aplicar a parcela antes do arredondamento final. Não presumir consumo pelo tempo/temperatura; GLP usa massa real e preço/kg; eletricidade, kWh; gás canalizado, a unidade correspondente. Pré-aquecimento e energia compartilhada não devem aparecer duas vezes.

### Margem, markup e preço

Margem sobre venda: `(receita − custos considerados) / receita`. Markup sobre custo: `(preço − custo) / custo`. Por exemplo, custo de R$ 60 e preço de R$ 100 representam margem de 40% e acréscimo de 66,67% sobre custo. As duas porcentagens não são intercambiáveis.

No simulador, sejam `C` o custo de uma receita, `Y` o rendimento, `F` a parcela mensal de fixos atribuída a esse produto, `V` o volume mensal hipotético, `t` a taxa sobre vendas, `m` a margem desejada e `L` o trabalho adicional ainda não incluído no custo da receita:

`preço teórico = [(C + L) / Y + F / V] / (1 − t − m)`.

É obrigatório `Y > 0`, `V > 0` e `t + m < 1`. O motor busca o menor preço em centavos que satisfaz a meta no total da receita, incluindo a regra efetiva de arredondamento das taxas. Não basta arredondar o custo unitário e aplicar markup. A oferta também deve usar a fração original, pois R$ 10,01 de custo para 20 unidades não é exatamente R$ 0,50 por unidade.

Para preço `P`, receita por fornada `R = P × Y`:

- Taxas: `arred(R × t)`.
- Contribuição conhecida: `R − taxas − C`.
- Parcela de fixos por receita: `arred(F × Y / V)`.
- Resultado antes do trabalho adicional: contribuição menos parcela de fixos.
- Resultado econômico simulado: resultado anterior menos `L`.
- Margem econômica simulada: resultado econômico dividido por `R`, quando `R > 0`.

Taxa percentual entra sobre o preço; tributo mensal fixo entra nos fixos. Não presumir regime tributário nem taxa de cartão inexistente. Taxas já embutidas em “extras” precisam ser retiradas dessa base antes de informá-las novamente como percentual.

### Remuneração e dupla contagem

Hora desejada: `remuneração mensal desejada × 60 / minutos produtivos mensais`. Uma hora explícita prevalece sobre a derivação mensal. Minutos produtivos devem ser realistas e separar administração, atendimento, compras e pausas conforme a premissa do usuário.

Trabalho desejado por receita: `hora desejada × minutos de trabalho / 60`. Trabalho adicional: `máximo(0, trabalho desejado − remuneração própria já incluída no custo da receita)`. Somar pró-labore e deduzi-lo integralmente outra vez é proibido.

O campo de remuneração já incluída refere-se à receita. Para usar o simulador com remuneração própria nos fixos, exclua essa parcela dos fixos informados e trate a remuneração pelo método da hora, ou explicite uma política equivalente antes de calcular; o motor não identifica sozinho essa composição. Fixos compartilhados entre produtos também exigem uma atribuição declarada que some uma única vez no negócio.

“Disponível por hora” soma o resultado residual e o trabalho próprio já embutido na receita, dividido pelo tempo informado. Inclui sobra potencial do negócio; não é salário garantido. Ponto de equilíbrio é uma hipótese com preço e custos constantes, válida somente com contribuição positiva suficiente após o trabalho considerado.

## 5. Simulador e sugestões explicáveis

A tela compara preço escolhido, preço para cobrir custos e trabalho, meta escolhida, redução do volume mensal e aumento de 10% do custo da receita. O volume é hipótese informada, sem previsão de vendas. Quantidades mensais inteiras podem exigir arredondamento no cenário de redução; os números efetivos devem permanecer visíveis.

Aceita produto/última receita com proveniência ou valores avulsos. Branco significa dado desconhecido; zero significa ausência confirmada. Custos, taxas, tempo, trabalho, fixos, volume ou conferência ausentes mantêm INCOMPLETO e impedem recomendação final. Cenários calculáveis, quando exibidos, permanecem condicionais.

A sugestão é o preço necessário para a meta escolhida sob as premissas fornecidas. O sistema não escolhe uma margem universal nem afirma conhecer demanda ou lucro de concorrentes. Se o preço observado não cobre as premissas, explica a diferença e permite revisar tamanho, custo, canal ou posicionamento; não altera catálogo, receita, oferta ou pedido.

## 6. Referências públicas verificadas

Consultadas em 06/11/2026. São dois exemplos pontuais para estudo; não formam média, intervalo representativo ou recomendação universal de mercado. Não há informação confiável sobre custo, volume vendido, lucro ou margem desses fornecedores. A comparação exige conferência de peso, região, qualidade, canal, embalagem, frete e pedido mínimo. Um registro observado não comprova oferta vigente.

| Fonte primária | Produto e condição observada | Valor | Limite |
| --- | --- | --- | --- |
| [Loja De Marchi São Paulo](https://www.demarchisaopaulo.com.br/brownie-unitario-60g-melhor-bocado) | Brownie com nozes Melhor Bocado, 60 g; varejo online | R$ 6,87/un. | Frete separado; preço pode mudar |
| [Com Carinho Confeitaria, cardápio 2026, p. 26](https://www.comcarinhoconfeitaria.com/_files/ugd/d6e7a1_5655038717b2455ea87af9bd608cd006.pdf) | Brownie de aproximadamente 60 g; mínimo de seis unidades | R$ 9,90/un.; cento R$ 900 | Região não confirmada; condições de lote distintas |

O preço de cento não deve ser aplicado a uma unidade sem preservar a condição comercial. Referências têm data e indicação de envelhecimento; não há coleta automática ou atualização em tempo real. Mercado não substitui a base de custos do usuário.

## 7. Achados e correções do incremento

| ID | Problema concreto | Correção e evidência esperada |
| --- | --- | --- |
| FIN-006-01 | Arredondar centavos/g fazia 400 g por R$ 16 e 1 kg por R$ 36 parecerem iguais | Frações originais comparadas por BigInt; radar mostra R$ 40/kg e R$ 36/kg; testes de comparação subcentavo |
| FIN-006-02 | `insights` usava data UTC enquanto análises usavam Brasília | Dia local único para entregas/pagamentos; caso de 01h UTC no dia anterior local |
| FIN-006-03 | Oferta excluía acabado ainda válido após 21h local | Comparação com data local de validade |
| FIN-006-04 | Perda guardava quantidade sem custo histórico | Novo evento preserva custo acumulado do lote; legado sinalizado sem reescrita |
| FIN-006-05 | Despesa declarada paga aceitava data futura e pagamento de compra não tinha vínculo | Bloqueio de data futura, vínculo opcional e teto do saldo empresarial documental |
| FIN-006-06 | Energia arredondava antes do rateio e função monetária divergia para negativos | Arredondamento final único na energia e simetria de sinais |
| FIN-006-07 | Meta automática de 30% não tinha fundamento no negócio | Meta opcional e explicação de margem escolhida; nenhuma margem universal |
| FIN-006-08 | Proteção de oferta poderia desaparecer sem meta e usar custo unitário arredondado | Verificação independente de preço/custo, com fração original e meta quando existente; não permitir oferta abaixo do custo por perda de precisão |
| FIN-006-09 | Auditoria não conciliava componentes do snapshot nem produção com acabado | Invariantes `PRODUCTION_COST` e `PRODUCTION_FINISHED`, além de quantidades/custos de lotes e entregas |
| FIN-006-10 | Dados financeiros históricos podiam ser misturados a caixa de período na mesma resposta | Base de período coerente e identificação de indicadores de posição/histórico; teste de período confirma a integração |

Esses itens registram o escopo do incremento, inclusive ajustes da revisão independente. A aprovação final depende da execução dos testes após todos os ajustes, conforme abaixo. Não se deve usar o sucesso de uma rodada anterior para certificar a última versão.

## 8. Evidências e estado real

Inspeção do banco existente em modo somente leitura, por empresa, sem transacionar fatos comerciais e sem expor dados pessoais nesta documentação:

| Indicador | Quantidade observada |
| --- | ---: |
| Empresas | 4 |
| Pedidos | 128 |
| Recebimentos | 96 |
| Lotes de ingredientes | 16 |
| Produções | 111 |
| Lotes acabados | 111 |
| Perdas registradas | 0 |
| Divergências nos invariantes executados | 0 |
| Entregas com custo incompleto | 27 |

Zero divergências significa somente ausência de violação nos invariantes executados nessa fotografia. Não significa custo completo, veracidade física, tributo correto ou ausência de todo erro possível. As 27 entregas incompletas permanecem pendências; não houve preenchimento fictício ou alteração retroativa para fazer a auditoria passar. As quantidades não provam uso por quatro negócios reais; o acervo contém dados de desenvolvimento/demonstração.

Evidência intermediária: **106 testes aprovados antes dos últimos ajustes da revisão independente**. A suíte inclui matemática e segurança da aplicação; execução local não equivale a pentest, teste distribuído ou homologação contábil.

### Fechamento da validação

- Revisão/versão efetivamente validada: **0.6.1**, 06/11/2026 (America/Sao_Paulo).
- Verificação de sintaxe: `npm run check`, 55 arquivos JavaScript, sem erro; evidência `artifacts/check-finance-006.txt`.
- Testes finais: `npm test`, **114 testes, 111 aprovados, zero falhas**, 06/11/2026 (America/Sao_Paulo); evidência `artifacts/test-finance-006.txt`. Inclui 300 combinações de custos, quantidades e percentuais verificadas em um teste de propriedades, além de casos de centavos, energia, datas e dupla contagem.
- Segurança: autorização owner/manager, recusa viewer/operator, isolamento entre empresas, CSRF/origem, não mutação em consulta/simulação, idempotência de pagamento/perda, teto de saldo, data futura, versão e rollback cobertos na suíte. `npm audit --omit=dev --json`: zero vulnerabilidades conhecidas reportadas pelo registro; evidência `artifacts/dependency-audit-006.json`. Não equivale a pentest ou ausência de vulnerabilidade desconhecida. A primeira execução restrita falhou por EACCES na conexão loopback; a rodada final com acesso local permitido passou integralmente.
- Interface: navegador com banco e conta fictícios separados, Finanças → simulador; receita R$9/20 unidades, hora R$20, 60 minutos, fixos R$100/200 unidades, taxas5%, margem20% retornou R$2,60 e resultado econômico R$10,40/receita. Campos e cenários conferidos. Evidência `artifacts/finance-result-006.png`; DOM de 320px apresentou largura do documento de305px e tabela com rolagem própria de592px. O mecanismo de captura de tela pequena apresentou escala inconsistente; não homologado em aparelhos físicos ou leitores de tela.
- Publicação: documento final em Markdown no repositório e destino remoto autorizado explicitamente pelo usuário — Meu Drive privado da conta conectada, sem ampliar compartilhamento. O comprovante final de envio e seus identificadores constam no registro de publicação `docs/FINANCIAL-PUBLICATION-006.md`. Nenhum dado identificável do banco foi incluído neste relatório.

### Correção de acesso — 0.6.1

A tela nova podia ser servida por um processo Node antigo ainda aberto. O login autenticava, mas Finanças recebia o formato financeiro anterior e falhava ao percorrer uma coleção ausente (`map`). O servidor principal em 127.0.0.1:3210 foi reiniciado preservando o banco e a configuração. A resposta de sessão agora identifica o contrato da API; a interface verifica compatibilidade antes de renderizar e orienta a atualização quando necessário. Três testes de regressão cobrem formato anterior, formato atual, papéis sem finanças e coleções ausentes. Abertura de Finanças com sessão existente foi conferida no navegador em banco fictício separado.

## 9. Pendências que não devem ser escondidas

Não há integração bancária, operação monetária automática, emissão fiscal própria, contas a pagar com vencimentos/parcelas completos, estornos/devoluções homologados ou fechamento contábil. Revenda operacional e ativos/depreciação exigem evolução específica. Resultado ainda não apropria integralmente despesas por competência nem determina automaticamente a composição de custos mistos ou pró-labore.

O plano não otimiza sobras entre encomendas nem valida toda capacidade mensal. Custos e volume plausíveis dependem dos fatos do negócio. Comparações de mercado são amostras pontuais sujeitas a envelhecimento. Histórico sem dados completos deve permanecer incompleto.

Continuam os gates de segurança de `SECURITY.md`: implantação pública/HTTPS, revisão de isolamento e identidade, recuperação externa, privacidade, carga e avaliação independente. Não remover bloqueios de produção para publicar a aplicação. Publicar este documento não publica o SaaS.

O papel permanente está em [FINANCIAL-AUDITOR.md](roles/FINANCIAL-AUDITOR.md). Ele define responsabilidade e procedimento reutilizável; não cria monitor ou serviço recorrente em segundo plano.
