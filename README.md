# DoceGestão

Sistema de gestão para pequenas confeitarias que conecta receitas, custos, estoque, produção, encomendas e finanças. Projeto em desenvolvimento, com aplicação local e adaptação para Cloudflare Workers/D1.

## O que o projeto demonstra

- Modelagem de processos: compra, recebimento, produção, entrega e pagamento registrados separadamente.
- Custeio determinístico com centavos inteiros, rateio e versões de receitas. Custos desconhecidos permanecem pendentes.
- Estoque por lotes, validade e consumo de insumos na produção.
- Importação revisável de XML de NF-e e pacotes normalizados, com idempotência e rastreabilidade.
- Metas, cenários de precificação e indicadores que distinguem caixa, receita e contribuição.
- Autenticação, isolamento de empresas, trilha de auditoria e testes automatizados.

## Tecnologias e arquitetura

JavaScript ES Modules, Node.js 24, Express 5, SQLite e interface web em português. A versão em nuvem usa Worker, D1 e autenticação da plataforma. Integrações opcionais de OCR, e-mail e IA ficam condicionadas à configuração; o motor de negócio funciona sem API de IA.

| Pasta | Responsabilidade |
| --- | --- |
| src/ | Servidor, segurança, persistência e regras de negócio |
| web/ | Interface e recursos estáticos |
| test/ | Testes funcionais e invariantes |
| scripts/ | Verificações, demonstração, backup e restauração |
| sites/docegestao/ | Adaptação original para Workers/D1 e seus testes |
| docs/ | Arquitetura, operação e limites técnicos |

## Executar localmente

Requer Node.js >=24.18 e <25.

**Limite de reprodução encontrado em 30/11/2026:** o registro npm consultado não disponibilizou iconv-lite@~0.8.0, exigido pelo lockfile existente. A instalação limpa com npm ci fica bloqueada nesse registro. Os testes locais foram executados usando as dependências já instaladas no projeto original; o lockfile foi preservado para não trocar silenciosamente as dependências da aplicação.

~~~sh
npm ci
npm start
~~~

Abra http://127.0.0.1:3210 e crie uma conta de teste. .env.example documenta a configuração opcional. Banco e anexos são criados localmente em data/ e não pertencem ao repositório.

~~~sh
npm run check
npm test
~~~

## Versão em nuvem

Em sites/docegestao, execute npm ci, npm run build e npm test. Antes do build, copie .openai/hosting.example.json para .openai/hosting.json e configure a identidade da sua própria instância. SITE_ORIGIN define a origem externa. Crie o D1, aplique a migração de drizzle/ e configure ACCESS_CODE_HASH no ambiente seguro da hospedagem. Não reutilize identidades ou dados de outra implantação.

## Estado e limites

Versão local encontrada: **0.15.0**. É um projeto de desenvolvimento e testes, sem homologação para dados comerciais reais. Backup/restauração do D1, correções operacionais completas, uploads e equipe compartilhada ainda têm limitações. O agregado JSON da versão em nuvem tem limites de tamanho e concorrência. O sistema não emite documento fiscal nem integra pagamentos bancários.

Consulte [arquitetura](docs/ARCHITECTURE.md), [segurança](SECURITY.md) e [origem da publicação](PUBLICATION.md). A distribuição exclui banco, credenciais, arquivos pessoais e histórico Git privado.
