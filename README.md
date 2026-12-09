# Finance Control

Aplicação web de controle financeiro pessoal. Permite gerenciar contas bancárias, categorias, transações, transferências, locais de transação e instituições financeiras - tudo vinculado a um usuário autenticado.

Iniciado em 2023/2 como projeto da cadeira de Implementação de Aplicações Especiais, originalmente com PHP, HTML, CSS, JavaScript e MySQL. Após a conclusão da cadeira, o projeto continuou em desenvolvimento pessoal e passou por uma reestruturação completa: o backend foi reescrito em Java com Spring Boot e o frontend reorganizado em uma arquitetura modular de páginas estáticas.

---

## Tecnologias

| Camada | Tecnologia | Versão |
|---|---|---|
| Backend | Java + Spring Boot (virtual threads) | 25 / 4.1.x |
| Serialização JSON | Jackson | 3.x |
| Persistência | Spring Data JPA + Hibernate | 7.x |
| Banco de dados | PostgreSQL | 17/18 |
| Migrações | Liquibase | - |
| Segurança | Spring Security + JWT (jjwt, stateless) + OAuth2 (Google) | jjwt 0.13 |
| Cache | Spring Cache + Caffeine | - |
| Importação de extrato | Parsers OFX / CNAB240 / CSV + Apache PDFBox (PDF e fatura de cartão) | 3.0.x |
| Exportação de relatórios | Apache POI (Excel) + PDFBox (PDF) | 5.5.x / 3.0.x |
| E-mail | Brevo (API HTTP transacional) | v3 |
| Frontend | HTML + CSS + JavaScript (ES6 modules, SPA) | - |
| HTTP client | jQuery | 3.6.0 |
| Gráficos | Chart.js | - |
| Datas | Flatpickr | - |
| Ícones / fontes | Phosphor Icons + Inter + flag-icons | - |
| Deploy (produção) | Railway, infraestrutura em código (`.railway/railway.ts`): web (Caddy) + api + tarefas (cron) + PostgreSQL | - |
| Servidor do front | Caddy (sem build: serve `web/site` e repassa a api) | 2 |
| Build | Maven | 3.9 |
| Testes | JUnit 5 + Spring Boot Test + H2 (modo PostgreSQL) + JaCoCo; teste de fumaça da composição no CI | - |

---

## Pré-requisitos

- [JDK 25](https://adoptium.net/pt-BR/temurin/releases?version=25&os=any&arch=any) e [Maven 3.9+](https://maven.apache.org/download.cgi)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) com Docker Compose (PostgreSQL e o Caddy do front)
- [Node.js 22+](https://nodejs.org/pt-br/download) só para o teste de fumaça (`scripts/teste-api`)

---

## Rodando localmente (com debug)

### 1. Subir o banco e o front

```bash
docker compose up -d
```

Sobe o **PostgreSQL** em `localhost:5432` e o **Caddy** do front em **http://localhost:8080**, que serve
`web/site` (montado: editar HTML, JS ou CSS vale no F5) e repassa `/api`, `/oauth2` e `/login/oauth2` para a api
na porta 8081. É a mesma composição da produção.

| Propriedade | Valor |
|---|---|
| Database | `finance-control` |
| Usuário | `user` |
| Senha | `test` |

### 2. Configurar as variáveis locais

O backend sobe com o perfil `dev` por padrão e precisa de `JWT_SECRET` e das credenciais do Google (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`), que não têm valor padrão. Forneça-as de uma destas formas (ambas ignoradas pelo Git):

- um arquivo `.env` na raiz do projeto ou em `api/` - é carregado automaticamente pelo `DotenvEnvironmentPostProcessor`;
- ou `api/src/main/resources/application-dev.properties` com as propriedades equivalentes (`spring.datasource.url=jdbc:postgresql://localhost:5432/finance-control`, `app.jwt.secret`, `spring.security.oauth2.client.registration.google.*`, `app.mail.brevo.api-key`).

Sem `BREVO_API_KEY` o sistema funciona, mas não envia e-mails (verificação de cadastro, avisos de prazo).

### 3. Iniciar o backend em modo debug

**VS Code** - crie `.vscode/launch.json`:
```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "java",
      "name": "Debug Finance Control",
      "request": "launch",
      "mainClass": "com.financecontrol.FinanceControlApplication",
      "projectName": "finance-control"
    }
  ]
}
```
Pressione `F5`.

**IntelliJ IDEA** - abra a pasta `api/`, localize `FinanceControlApplication.java` e clique no ícone de debug ao lado do método `main`.

Ou pelo terminal: `cd api && mvn spring-boot:run`. O backend sobe em **http://localhost:8081**; o site fica em **http://localhost:8080**.
Na máquina a api também roda as tarefas agendadas por conta própria (`app.agendador.ativo` vale `true`).

### Resumo do fluxo local

```
Browser :8080  →  Caddy (docker)  →  /api, /oauth2, /login/oauth2  →  Spring Boot :8081  →  PostgreSQL :5432
                                  →  o resto                       →  web/site (arquivos estáticos)
```

### Testes

```bash
mvn -f api/pom.xml test                                # JUnit (H2 em modo PostgreSQL)
BASE=http://localhost:8080 node scripts/teste-api/teste.mjs   # fumaça contra a api de verdade, pelo Caddy
```

O teste de fumaça cria um usuário novo a cada execução (cadastro, login, contas, lançamentos, metas, orçamento,
dashboard, conquistas, exportação PDF/Excel) e confere o que é do Caddy (redirecionamentos e o retorno do login
com Google pelo endereço público). O CI (`.github/workflows/testes.yml`) roda os dois a cada push na `main`,
com a api num PostgreSQL de verdade e o Hibernate validando o esquema.

---

## Versionamento de banco de dados

O Liquibase migra o banco na subida da api. Os changelogs ficam em
`api/src/main/resources/db/changelog/*.sql` (lista em `db.changelog-master.xml`), e cada changeset roda uma vez só.

O primeiro, `20261209-0-base-postgres.sql`, é o esquema inteiro em PostgreSQL: o estado final das 39 migrações
de MySQL (que ficam no histórico do Git). Migração nova é um arquivo novo, com data, nessa pasta.

---

## Deploy em produção

O sistema roda no **Railway**, num projeto `Finance Control` com quatro serviços:

| Serviço | Pasta | O que é | Público |
|---|---|---|---|
| `web` | [`web/`](web/) | O front (`web/site`, sem build) servido por Caddy, que repassa `/api`, `/oauth2` e `/login/oauth2` para a api | `finance-control-prd.up.railway.app` |
| `api` | [`api/`](api/) | Spring Boot. Aplica o Liquibase na subida | não (só rede privada) |
| `tarefas` | [`api/`](api/) | O mesmo jar com `APP_MODO=tarefas`, disparado pelo cron do Railway: roda as tarefas do dia e sai | não |
| `Postgres` | — | Banco, template oficial do Railway | porta via proxy TCP (DBeaver) |

```
navegador ──https──▶ web (Caddy) ──┬── /api, /oauth2, /login/oauth2 ──▶ api (Spring) ──▶ Postgres
                                   └── o resto: web/site                              ▲
                     cron do Railway ──▶ tarefas (mesmo jar, sai ao terminar) ────────┘
```

**Todo push na `main` é deploy**, e cada serviço só redeploya quando a pasta dele muda: mexer na tela não
reinicia a JVM. A api, o web e o Postgres dormem quando ninguém usa (o primeiro acesso depois disso demora
alguns segundos a mais, com a JVM acordando); as tarefas não dependem da api ligada.

### Tarefas agendadas

| Tarefa | Horário (Brasília) |
|---|---|
| Parcelas que vencem (`InstallmentMaturationScheduler`) | 0h10 |
| Lembrete semanal por e-mail (`EmailScheduler`) | 8h |
| Avisos de metas (`GoalNotificationScheduler`) | 8h30 |
| Aprendizado do Finny (`FinnyLearningScheduler`) | segunda, 9h |

O cron do serviço `tarefas` (`0,10,30 3,11,12 * * *`, em UTC) dispara algumas vezes nesses períodos. A cada
disparo o `ExecutorDeTarefas` roda o que já passou da hora e ainda não rodou no dia (anotado em
`tarefa_execucao`) e sai: disparo repetido não roda nada duas vezes, e um disparo que falhe é coberto pelo
seguinte. Na máquina, as mesmas tarefas rodam dentro da api pelos `@Scheduled`.

### A infraestrutura está no repositório

[`.railway/railway.ts`](.railway/railway.ts) declara serviços, origem no GitHub, Dockerfile, healthcheck,
cron, sleep e variáveis. Ele é aplicado pela CLI, não pelo push:

```bash
cd .railway && npm install && cd ..
railway login
railway link            # projeto Finance Control, ambiente production
railway config plan     # mostra o que vai mudar, sem mudar
railway config apply
```

> **No Windows**, o pacote `railway/iac` confere a versão da CLI chamando `railway` sem shell, e o
> `railway.cmd` do npm não roda assim. Antes do `plan` e do `apply`, uma vez por terminal:
> `$env:_ = "$env:APPDATA\npm\node_modules\@railway\cli\bin\railway.exe"`

Ficam fora do arquivo: o **domínio** (no painel, no serviço `web`, porta 8080) e os **segredos**, gravados
direto na `api` e no `tarefas` (o arquivo os declara com `preserve()`): `JWT_SECRET`, `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET` e `BREVO_API_KEY`. Para trocar um, nos dois serviços:

```bash
echo "novo-valor" | railway variable set JWT_SECRET --stdin --service api
echo "novo-valor" | railway variable set JWT_SECRET --stdin --service tarefas
```

O e-mail usa a API HTTP do Brevo porque o Railway bloqueia SMTP de saída. No Google Cloud, o endereço de
retorno do login continua `https://finance-control-prd.up.railway.app/login/oauth2/code/google`.

### Otimizações de performance ativas

- **gzip/zstd** no Caddy para o front e `server.compression` na api para o JSON.
- **Cache de estáticos**: `max-age` de 1 hora para JS, CSS, fontes e imagens; HTML sempre revalida (`no-cache`).
- **JVM** (`api/Dockerfile`): `MaxRAMPercentage`, `SerialGC` e `TieredStopAtLevel=1` para menor uso de memória e cold start mais rápido em 1 vCPU.
- **Backend**: cache de leitura com Caffeine (TTL 10–30 min), `open-in-view=false`, pool HikariCP dimensionado e virtual threads (`spring.threads.virtual.enabled`).

### Acessar o banco de produção

```bash
railway connect Postgres      # abre um psql no banco de produção
```

Para um cliente gráfico (DBeaver), use as variáveis de conexão pública do serviço `Postgres` no painel do Railway (proxy TCP).

### A troca de MySQL para PostgreSQL (dez/2026)

Os dados foram copiados uma vez com [`scripts/migracao/mysql-para-postgres.mjs`](scripts/migracao/mysql-para-postgres.mjs):
lê o MySQL num instantâneo só, grava tudo numa transação do PostgreSQL, converte `tinyint(1)` em booleano, acerta
os contadores de id e confere a contagem de cada tabela. Antes, foi ensaiado comparando, usuário por usuário, as
respostas da api antiga (MySQL) e da nova (PostgreSQL): idênticas.

---

## Primeiro acesso

O banco inicia vazio (sem usuários). Para acessar o sistema:

1. Acesse **http://localhost:8080/pages/Register.html** e crie sua conta - ou use **Continuar com Google** na tela de Login (requer OAuth2 configurado)
2. Após o cadastro/login você é levado ao app (`/pages/AppShell.html#/dashboard`)

> A autenticação é **stateless via JWT**; o login social usa **OAuth2 (Google)**. A senha é armazenada com BCrypt. Cadastros por e-mail passam por verificação de e-mail.

---

## Organização de pastas

```
Finance-Control/
├── .railway/railway.ts             # Serviços, cron, sleep e variáveis do Railway (IaC)
├── api/                            # Aplicação Spring Boot (serviços "api" e "tarefas")
│   ├── src/main/java/com/financecontrol/
│   │   ├── config/                 # Segurança (JWT, OAuth2), cache, async, agendador, i18n, carga do .env
│   │   ├── controller/             # Endpoints REST
│   │   ├── dto/
│   │   │   ├── request/            # Payloads de entrada
│   │   │   └── response/           # Payloads de saída
│   │   ├── entity/                 # Entidades JPA
│   │   ├── enums/                  # Enumerações (tipos de conta, transação, metas…)
│   │   ├── exception/              # Exceções customizadas + GlobalExceptionHandler
│   │   ├── repository/             # Interfaces Spring Data JPA
│   │   └── service/                # Regras de negócio (statement/, report/, finny/…) e ExecutorDeTarefas
│   ├── src/main/resources/
│   │   ├── application.properties  # Configurações da aplicação (lidas de variáveis de ambiente)
│   │   ├── db/                     # Changelogs Liquibase (PostgreSQL)
│   │   ├── messages*.properties    # Mensagens i18n do backend (pt/en/es)
│   │   └── templates/              # Templates de e-mail
│   ├── Dockerfile                  # Imagem da api e do serviço tarefas
│   └── pom.xml
│
├── web/                            # Serviço "web"
│   ├── Caddyfile                   # Proxy da api, redirecionamentos, cache e cabeçalhos
│   ├── Dockerfile                  # Caddy com site/ dentro (sem build)
│   └── site/                       # SPA (shell + fragmentos HTML por rota)
│       ├── pages/
│       │   ├── AppShell.html       # Shell da SPA (roteamento por hash: #/dashboard…)
│       │   ├── Login.html / Register.html / Dashboard.html / …
│       │   ├── crud/ lists/ views/ admin/
│       ├── js/                     # AppShell.js, ThemeManager.js, components/, modals/, icons/, class/, admin/, utils/
│       ├── locales/                # Traduções i18n (pt.json, en.json, es.json)
│       ├── styles/                 # styles.css + fontes (Phosphor, Inter)
│       ├── vendor/                 # Bibliotecas locais (jQuery, Chart.js, Flatpickr, flag-icons)
│       ├── utils/                  # Funções compartilhadas do frontend
│       └── images/                 # Assets estáticos
│
├── scripts/
│   ├── teste-api/teste.mjs         # Teste de fumaça da composição (CI)
│   └── migracao/                   # Cópia única MySQL -> PostgreSQL (dez/2026)
├── .github/workflows/testes.yml    # CI: JUnit + composição
└── docker-compose.yml              # PostgreSQL + Caddy para desenvolver na máquina
```

### Endpoints disponíveis

| Recurso | Base URL |
|---|---|
| Autenticação (login, logout, /me, verificação de e-mail, vínculo Google) | `/api/auth` |
| Login social (OAuth2 Google) | `/oauth2/**`, `/login/oauth2/**` |
| Usuários | `/api/users` |
| Configurações do usuário (feature flags) | `/api/user-settings` |
| Contas | `/api/accounts` |
| Categorias | `/api/categories` |
| Transações | `/api/transactions` |
| Transferências | `/api/transfers` |
| Edição / exclusão em massa | `/api/bulk-edit`, `/api/bulk-delete` |
| Locais | `/api/transaction-locales` |
| Instituições Financeiras | `/api/financial-institutions` |
| Orçamentos | `/api/budgets` |
| Metas Financeiras | `/api/goals` |
| Conquistas | `/api/achievements` |
| Notificações in-app | `/api/notifications` |
| Importação de extrato (OFX/CNAB240/CSV/PDF) | `/api/statements` |
| Agente Finny (dicas e feedback) | `/api/finny` |
| Histórico de alterações | `/api/change-history` |
| Feedback do usuário | `/api/feedback` |
| Relatórios / Dashboard (+ export PDF/Excel) | `/api/reports` |
| Admin (feedbacks, e-mail de teste) | `/api/admin/feedbacks`, `/api/admin/email`, `/api/admin/test` |
| Health check | `/actuator/health` |

Todos os endpoints `/api/**` exigem JWT válido, exceto login, cadastro (`POST /api/users`), verificação/reenvio de e-mail e o fluxo OAuth2.

---

## Funcionalidades principais

- **Autenticação** - cadastro com verificação de e-mail, login por e-mail/senha (BCrypt) ou Google (OAuth2); sessão stateless via JWT
- **Transações** - registro de saídas e entradas com categorias, contas, locais e parcelas; transferências entre contas; edição e exclusão em massa
- **Importação de extrato** - upload de extratos bancários em OFX, CNAB240, CSV (detecção de delimitador, cabeçalho e colunas) e PDF, incluindo faturas de cartão de crédito, com pré-visualização, detecção de duplicatas e resolução de conflitos antes de confirmar
- **Orçamento** - definição de limites de gastos mensais por categoria com acompanhamento do realizado
- **Dashboard** - gráficos de receitas vs despesas com filtros por período, categoria e conta (resultado cacheado)
- **Relatórios** - exportação dos dados financeiros em PDF (PDFBox) e Excel (Apache POI)
- **Metas Financeiras** - metas de limite de gastos, economia e receita com acompanhamento de progresso e notificações
- **Conquistas** - sistema de gamificação baseado em hábitos financeiros
- **Notificações in-app** - pop-ups ao atingir marcos de metas, histórico persistido no banco; e-mail para aviso de prazo (7 dias)
- **Histórico de alterações** - auditoria de mudanças por entidade
- **Feedback do usuário** - envio de feedback com painel administrativo de leitura
- **Mascote Finny** - porquinho cofre como botão flutuante (FAB) com central de dicas e notificações; um agente de regras adaptativo (sem API externa) monta um perfil financeiro do usuário e prioriza dicas personalizadas, aprendendo com o feedback (curtir/dispensar); página dedicada `/pages/FinnyCenter.html`
- **Multi-idioma** - interface em Português, Inglês e Espanhol
- **Configurações por usuário** - ativar/desativar funcionalidades da interface
- **Tema escuro/claro** - alternância de tema com persistência via localStorage
- **Atalhos de teclado** - `Alt+1`–`0` e `Alt+Q`–`P` para navegação direta pelos itens da sidebar
