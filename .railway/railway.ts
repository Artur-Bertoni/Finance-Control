import { defineRailway, github, mysql, postgres, preserve, project, ref, service } from "railway/iac";

// Aplicado pela CLI, nao pelo push (ver README, "Deploy no Railway"):
//   railway config plan     mostra o que vai mudar, sem mudar
//   railway config apply
// O codigo continua indo pelo git push na main; cada servico so redeploya quando a pasta dele muda.

const REPOSITORIO = "Artur-Bertoni/Finance-Control";
const DOMINIO = "finance-control-prd.up.railway.app";
const REGIAO = "us-east4-eqdc4a";

// Enquanto o servico antigo (Finance-Control, que servia tudo pelo Dockerfile.railway) e o MySQL ainda
// existem. Declarados exatamente como estao, para o plan nao propor apaga-los antes da troca terminar.
// Depois de conferida a troca, vira false e o apply (com --confirm-destructive) remove os dois.
const TRANSICAO = true;

const codigo = (pasta: string) => github(REPOSITORIO, { branch: "main", rootDirectory: pasta });

const dockerfile = (pasta: string) => ({
  builder: "DOCKERFILE" as const,
  dockerfilePath: "Dockerfile",
  watchPatterns: [`/${pasta}/**`],
});

export default defineRailway(() => {
  // PostgreSQL. Porta publica (proxy TCP) como o MySQL tinha: e por ela que o DBeaver e o
  // `railway connect Postgres` entram. Dorme sem uso; o cron das tarefas e a api o acordam.
  const banco = postgres("Postgres", { region: REGIAO });
  Object.assign(banco, {
    deploy: { ...banco.deploy, sleepApplication: true },
    networking: { tcpProxies: { "5432": {} } },
  });

  const conexao = {
    DB_HOST: ref(banco, "PGHOST"),
    DB_PORT: ref(banco, "PGPORT"),
    DB_NAME: ref(banco, "PGDATABASE"),
    DB_USER: ref(banco, "PGUSER"),
    DB_PASSWORD: ref(banco, "PGPASSWORD"),
  };

  // Segredos: ficam so no Railway, gravados por servico pela CLI (ver README). preserve() mantem o valor.
  const segredos = {
    JWT_SECRET: preserve(),
    GOOGLE_CLIENT_ID: preserve(),
    GOOGLE_CLIENT_SECRET: preserve(),
    BREVO_API_KEY: preserve(),
  };

  // A api (Spring Boot, pasta api/). Sem dominio publico: o web repassa /api, /oauth2 e /login/oauth2.
  // Nao roda as tarefas agendadas (quem roda e o servico tarefas), entao pode dormir.
  const api = service("api", {
    source: codigo("api"),
    build: dockerfile("api"),
    deploy: {
      healthcheckPath: "/actuator/health",
      healthcheckTimeout: 180,
      restartPolicyType: "ON_FAILURE",
      restartPolicyMaxRetries: 5,
      sleepApplication: true,
    },
    env: {
      ...conexao,
      ...segredos,
      PORT: "8081",
      APP_AGENDADOR_ATIVO: "false",
      // links dos e-mails (verificacao de conta, lembretes): o endereco publico e o do web
      APP_BASE_URL: `https://${DOMINIO}`,
    },
  });

  // As tarefas agendadas: o mesmo jar, sem servidor web, que o cron do Railway dispara (horario em UTC).
  // 03:00-03:30 e 0h-0h30 em Brasilia (parcelas, 0h10); 11:00-12:30 e 8h-9h30 (e-mails 8h, metas 8h30,
  // Finny 9h as segundas). O ExecutorDeTarefas roda o que ja passou da hora e ainda nao rodou hoje.
  const tarefas = service("tarefas", {
    source: codigo("api"),
    build: dockerfile("api"),
    deploy: {
      cronSchedule: "0,10,30 3,11,12 * * *",
      restartPolicyType: "NEVER",
    },
    env: {
      ...conexao,
      ...segredos,
      APP_MODO: "tarefas",
      APP_AGENDADOR_ATIVO: "false",
      APP_BASE_URL: `https://${DOMINIO}`,
      SPRING_MAIN_WEB_APPLICATION_TYPE: "none",
      // quem aplica o Liquibase e a api; o tarefas so le e grava
      SPRING_LIQUIBASE_ENABLED: "false",
    },
  });

  // O front (pasta web/): Caddy com os arquivos, sem build. O dominio fica no painel (a IaC nao registra).
  const web = service("web", {
    source: codigo("web"),
    build: dockerfile("web"),
    deploy: {
      healthcheckPath: "/saude",
      healthcheckTimeout: 60,
      restartPolicyType: "ON_FAILURE",
      restartPolicyMaxRetries: 5,
      sleepApplication: true,
    },
    env: {
      PORT: "8080",
      API_URL: "${{api.RAILWAY_PRIVATE_DOMAIN}}:8081",
    },
  });

  const antigos = TRANSICAO
    ? [
        mysql("MySQL", { region: REGIAO }),
        service("Finance-Control", {
          source: github(REPOSITORIO, { branch: "main" }),
          build: { builder: "DOCKERFILE" as const, dockerfilePath: "/Dockerfile.railway" },
          env: Object.fromEntries(["APP_BASE_URL", "BREVO_API_KEY", "DB_HOST", "DB_NAME", "DB_PASSWORD", "DB_PORT",
            "DB_USER", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "JWT_SECRET", "MAIL_PASSWORD", "MAIL_USERNAME"]
            .map(k => [k, preserve()])),
        }),
      ]
    : [];

  return project("Finance Control", {
    environments: ["production"],
    resources: [banco, api, tarefas, web, ...antigos],
  });
});
