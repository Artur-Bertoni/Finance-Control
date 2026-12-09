// Copia os dados do MySQL antigo para o PostgreSQL novo, uma vez, na troca de banco (dez/2026).
//
//   cd scripts/migracao && npm install
//   MYSQL_URL=mysql://usuario:senha@host:porta/banco PG_URL=postgresql://usuario:senha@host:porta/banco node mysql-para-postgres.mjs
//
// O esquema do PostgreSQL ja precisa existir: e o Liquibase da api que cria (suba a api uma vez apontando
// para o banco novo). Este script so copia linhas.
//
// - Le o MySQL num instantaneo so (START TRANSACTION WITH CONSISTENT SNAPSHOT) e as datas como texto em
//   UTC, como a api lia (serverTimezone=UTC): nada muda de fuso no caminho.
// - Grava tudo numa transacao do PostgreSQL: se algo falha, o banco novo fica como estava.
// - Converte tinyint(1) em boolean, acerta os contadores de id e confere a contagem de cada tabela.
// - Recusa se o PostgreSQL ja tem dados (SUBSTITUIR=1 apaga e copia de novo) ou se uma coluna do MySQL
//   nao existe no PostgreSQL (o dado se perderia).
import mysql from "mysql2/promise";
import pg from "pg";

const { MYSQL_URL, PG_URL, SUBSTITUIR } = process.env;
if (!MYSQL_URL || !PG_URL) { console.error("defina MYSQL_URL e PG_URL"); process.exit(2); }

/* na ordem das chaves estrangeiras (pai antes do filho) */
const TABELAS = ["user", "financial_institution", "account", "transaction_locale", "category", "category_alias",
  "transaction", "credit_card_invoice_payment", "budget", "financial_goal", "goal_category", "goal_locale",
  "goal_notification_log", "app_notification", "email_verification_token", "entity_change_log", "finny_tip",
  "finny_tip_preference", "user_achievement", "user_feedback", "user_settings"];
const LOTE = 500;
const q = n => '"' + n.replace(/"/g, '""') + '"';

/* como a api antiga (allowPublicKeyRetrieval=true na URL JDBC); MYSQL_SSL=1 usa TLS no lugar */
const my = await mysql.createConnection({ uri: MYSQL_URL, dateStrings: true, timezone: "Z", supportBigNumbers: true, bigNumberStrings: true,
  ...(process.env.MYSQL_SSL ? { ssl: { rejectUnauthorized: false } } : { allowPublicKeyRetrieval: true }) });
await my.query("SET time_zone = '+00:00'");
await my.query("SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ");
await my.query("START TRANSACTION WITH CONSISTENT SNAPSHOT");

/* PG_SSL=1: TLS ate o PostgreSQL (o do Railway usa certificado proprio, sem cadeia publica) */
const pgc = new pg.Client({ connectionString: PG_URL, ...(process.env.PG_SSL ? { ssl: { rejectUnauthorized: false } } : {}) });
await pgc.connect();

try {
  const { rows: cols } = await pgc.query(
    "SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public'");
  const tipos = {};
  for (const c of cols) (tipos[c.table_name] ||= {})[c.column_name] = c.data_type;
  const faltando = TABELAS.filter(t => !tipos[t]);
  if (faltando.length) throw new Error("o PostgreSQL nao tem as tabelas " + faltando.join(", ") + ": suba a api uma vez para o Liquibase criar o esquema");

  const { rows: ja } = await pgc.query("SELECT (SELECT count(*) FROM \"user\") + (SELECT count(*) FROM \"transaction\") AS n");
  if (Number(ja[0].n) > 0 && !SUBSTITUIR) throw new Error("o PostgreSQL ja tem dados; rode com SUBSTITUIR=1 para apagar e copiar de novo");

  await pgc.query("BEGIN");
  if (SUBSTITUIR) await pgc.query("TRUNCATE " + TABELAS.map(q).join(", ") + " RESTART IDENTITY CASCADE");

  const relatorio = [];
  for (const t of TABELAS) {
    const [linhas, campos] = await my.query("SELECT * FROM `" + t + "`");
    const destino = tipos[t];
    const sobra = campos.map(f => f.name).filter(n => !(n in destino));
    if (sobra.length) throw new Error(`a tabela ${t} tem no MySQL colunas que o PostgreSQL nao tem: ${sobra.join(", ")}`);
    const nomes = campos.map(f => f.name);
    const conv = nomes.map(n => destino[n] === "boolean"
      ? v => (v === null ? null : (Buffer.isBuffer(v) ? v[0] !== 0 : Number(v) !== 0))
      : v => v);
    for (let i = 0; i < linhas.length; i += LOTE) {
      const pedaco = linhas.slice(i, i + LOTE);
      const valores = [];
      const marcas = pedaco.map((l, j) => "(" + nomes.map((n, k) => {
        valores.push(conv[k](l[n]));
        return "$" + (j * nomes.length + k + 1);
      }).join(", ") + ")");
      await pgc.query(`INSERT INTO ${q(t)} (${nomes.map(q).join(", ")}) OVERRIDING SYSTEM VALUE VALUES ${marcas.join(", ")}`, valores);
    }
    if (destino.id && nomes.includes("id")) {
      await pgc.query(`SELECT setval(pg_get_serial_sequence('${q(t)}', 'id'), COALESCE((SELECT MAX("id") FROM ${q(t)}), 0) + 1, false)`);
    }
    const { rows: c } = await pgc.query(`SELECT count(*) AS n FROM ${q(t)}`);
    relatorio.push({ tabela: t, mysql: linhas.length, postgres: Number(c[0].n) });
  }

  const diferentes = relatorio.filter(r => r.mysql !== r.postgres);
  console.table(relatorio);
  if (diferentes.length) throw new Error("contagem diferente em " + diferentes.map(r => r.tabela).join(", "));
  await pgc.query("COMMIT");
  console.log(`Copia concluida: ${relatorio.reduce((s, r) => s + r.postgres, 0)} linhas em ${relatorio.length} tabelas.`);
} catch (e) {
  await pgc.query("ROLLBACK").catch(() => {});
  console.error("NADA FOI GRAVADO no PostgreSQL: " + e.message);
  process.exitCode = 1;
} finally {
  await my.query("COMMIT").catch(() => {});
  await my.end();
  await pgc.end();
}
