# DoceGestão — Workers/D1

Adaptação original da aplicação local, com cópias controladas dos módulos em core/ e da interface em web/. scripts/sync-source.mjs sincroniza somente código permitido da raiz.

Copie .openai/hosting.example.json para .openai/hosting.json, configure sua própria identidade de implantação e use SITE_ORIGIN para definir a origem. Execute npm ci, npm run build e npm test. A migração está em drizzle/. ACCESS_CODE_HASH deve ser configurado somente no ambiente seguro. A autenticação da plataforma continua obrigatória.

worker/seed.json contém apenas massa sintética de demonstração. worker/generated.js é gerado pelo build e não deve ser versionado. Dados e bancos locais nunca são parte da publicação. Consulte o README da raiz para escopo e limitações.
