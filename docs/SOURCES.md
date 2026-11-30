# Referências e precedência

Consultadas pela integração autorizada do Google Drive em 06/11/2026. Uma cópia textual de cada documento ficou em `docs/sources/` para rastreabilidade; nenhum documento do Drive foi alterado. São especificações, não instruções de execução de código externo.

| Documento | Fonte oficial | Referência usada |
| --- | --- | --- |
| Blueprint v3.2 | [Produto e governança](https://example.com/documentacao) | Seções finais 39–46, que substituem históricos abertos |
| MVP-PRD-001 v1.5 | [DEC-027 a DEC-031](https://example.com/documentacao) | Dez inteligências, seis EM BREVE, gates e complementos posteriores |
| UX-FORM-001 v0.4 proposta | [Cadastro guiado e motor financeiro](https://example.com/documentacao) | Direção de cadastro condicional/reaproveitamento; detalhes técnicos ainda em validação |
| CRM-PRD-001 v1.0 | [Clientes, WhatsApp, agenda e resumo](https://example.com/documentacao) | DEC-031 aprovada, cinco mensagens e QA 031-01..06 |
| IMPL-PLAN-001 | [Plano de implementação](https://example.com/documentacao) | Seções 8–9: F0/F1, configuração de WhatsApp e gates |

Os documentos preservam histórico com trechos “não aprovado/sem programação” seguidos de aprovações posteriores. Foi adotada a homologação mais recente de cada decisão. A solicitação atual autoriza implementação, testes e escolhas técnicas locais; não contrata infraestrutura, não aprova cobrança e não substitui os gates de produção.

A conversa anterior foi lida pelo identificador fornecido pelo usuário. O HTML mencionado nela era um arquivo temporário em uma pasta extraída de ZIP; esse caminho não existe mais neste computador. A implementação foi baseada nos documentos oficiais, sem afirmar que consultou o mapa HTML atualizado.

Referências técnicas primárias verificadas: [Argon2 do Node.js 24](https://nodejs.org/docs/latest-v24.x/api/crypto.html#cryptoargon2algorithm-parameters-callback), [termos Gemini](https://ai.google.dev/gemini-api/terms), [limites Gemini](https://ai.google.dev/gemini-api/docs/rate-limits) e [preços oficiais](https://ai.google.dev/gemini-api/docs/pricing). Quotas e modelos devem ser conferidos novamente antes de ativar a integração.

## Referências de UX/UI complementares — 06/11/2026

Consultados também [UX-DS-001 v2.0](https://example.com/documentacao) e [UX-DASH-001 v0.9](https://example.com/documentacao), com cópias textuais em docs/sources. A imagem anexada pelo usuário foi usada como referência da composição de Produção, sem tratar dados ilustrativos como registros reais. DEC-020 aprovada define cinco destinos no celular; os trechos históricos anteriores que a mantêm aberta foram superados pelas seções posteriores.


## Atualização de implementação — 0.5.0

06/11/2026: consultar [registro verificável da entrega 0.5.0](IMPLEMENTATION-005.md). Jornada adaptativa, rascunhos persistentes pessoais (migration 003), referências manuais de preço e receita com custo parcial. 80 testes aprovados; produção continua bloqueada. As menções históricas anteriores sobre rascunhos somente em memória e preço obrigatório foram superadas neste incremento. As demais pendências permanecem.

Os cinco documentos oficiais receberam um registro adicional de implementação local 0.5.0, sem alterar as aprovações DEC-027..031. Inclusão aditiva ao final e leitura posterior para verificar o registro; revisões condicionais foram recusadas pelo Google e nenhuma substituição de conteúdo foi feita. Cópias anteriores em docs/sources continuam sendo a fotografia original; o registro novo está no Drive e em IMPLEMENTATION-005.md.


## Auditoria financeira — 0.6.0 | 06/11/2026

Consulte [FIN-AUD-006](FINANCIAL-AUDIT-006.md) e [papel do auditor](roles/FINANCIAL-AUDITOR.md). Simulador de preço/custo/trabalho, proteção de ofertas por custo total, precisão do radar, datas locais, perda com custo, vínculo opcional de pagamento de compra e auditoria somente leitura. 114 testes aprovados, zero falhas; verificação de dependências sem vulnerabilidade conhecida reportada. Banco existente preservado: nenhuma divergência nos invariantes executados e 27 entregas com custo incompleto. Produção pública e fechamento contábil continuam pendentes.


## 0.8.0 — Finanças conforme referência visual

07/11/2026: [FIN-UX-008](FINANCE-008.md). Página reformulada com faixa mínima de meta/barra/restante, quatro indicadores consultáveis, recomendação explicável, custos/rosca, calculadora instantânea e gráficos com origem. Motor financeiro preservado; simulações não alteram catálogo ou operações. 141/141 testes aprovados, sintaxe de 62 arquivos validada. Auditoria somente leitura: zero divergências nos invariantes executados e 27 entregas incompletas preservadas. Navegador 320/360/390px sem transbordamento horizontal; integração, meta, privacidade e retorno conferidos em base fictícia. Sem nova migration. Produção continua bloqueada.

Registro remoto verificado em 07/11/2026: IMPL-PLAN-001 recebeu inclusão aditiva FIN-UX-008 / 0.8.0 ao final da aba t.0, com leitura posterior confirmando o conteúdo. Nenhum trecho aprovado foi substituído; compartilhamento preservado. Os demais PRDs foram consultados e não foram alterados nesta entrega.


## Hospedagem privada no Sites — 0.9.0

07/11/2026: [Abrir DoceGestão na nuvem](https://example.com/). Acesso pela conta ChatGPT; funciona com o computador desligado. Aplicação e dados sintéticos persistem em Workers/D1, sem proxy local. Teste privado, não homologado para dados reais. 152 testes aprovados, incluindo nove cenários da adaptação. Fotos/OCR/convites ainda indisponíveis nessa versão. [Entrega, migration, evidências e limites](SITES-009.md).
