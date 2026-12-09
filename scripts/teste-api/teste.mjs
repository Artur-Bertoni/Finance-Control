// Teste de fumaca da api de verdade (Spring + PostgreSQL), sem mock. Roda pelo Caddy do servico web,
// como em producao, ou direto na api (sem as conferencias de tela):
//   BASE=http://127.0.0.1:8124 node scripts/teste-api/teste.mjs          (pelo Caddy)
//   BASE=http://127.0.0.1:8081 SO_API=1 node scripts/teste-api/teste.mjs (direto na api)
// Cria um usuario novo a cada execucao: pode rodar mais de uma vez no mesmo banco. SEM_EXCLUSAO=1 deixa
// os dados criados (para ensaiar a copia de banco).
const B = process.env.BASE || "http://127.0.0.1:8124";
const SO_API = !!process.env.SO_API;
let falhas = 0, total = 0;
const ok = (c, m, x) => { total++; if (c) console.log("  ok  " + m); else { falhas++; console.log("  FALHOU  " + m + (x !== undefined ? " -> " + JSON.stringify(x).slice(0, 300) : "")); } };

let token = "";
async function req(metodo, caminho, corpo, opc = {}) {
  const h = { ...(opc.h || {}) };
  if (token && !opc.semToken) h.Authorization = "Bearer " + token;
  if (corpo !== undefined) h["Content-Type"] = "application/json";
  const r = await fetch(B + caminho, { method: metodo, headers: h, body: corpo === undefined ? undefined : JSON.stringify(corpo), redirect: "manual" });
  const tipo = r.headers.get("content-type") || "";
  const bruto = Buffer.from(await r.arrayBuffer());
  let d = null; if (/json/.test(tipo)) { try { d = JSON.parse(bruto.toString()); } catch { } }
  return { s: r.status, d, bruto, tipo, h: r.headers };
}
const get = (c, o) => req("GET", c, undefined, o), post = (c, b, o) => req("POST", c, b, o);
const hoje = new Date().toISOString().slice(0, 10);
const inicioAno = hoje.slice(0, 4) + "-01-01";

console.log("\n=== saude e tela ===");
{
  let r = await get("/actuator/health");
  if (SO_API) ok(r.s === 200 && r.d?.status === "UP", "actuator/health responde UP", r.d);
  else ok(r.s === 404, "o actuator da api nao aparece pelo site (so na rede privada)", r.s);
  if (!SO_API) {
    r = await get("/");
    ok(r.s >= 300 && r.s < 400 && /\/pages\/Login\.html$/.test(r.h.get("location") || ""), "/ leva ao login", r.h.get("location"));
    r = await get("/pages/Login.html");
    ok(r.s === 200 && /text\/html/.test(r.tipo) && /utf-8/i.test(r.tipo), "login abre como HTML utf-8", r.tipo);
    r = await get("/saude");
    ok(r.s === 200, "healthcheck do web responde sem depender da api", r.s);
    r = await get("/oauth2/authorization/google");
    const loc = r.h.get("location") || "";
    const volta = decodeURIComponent((loc.match(/redirect_uri=([^&]+)/) || [])[1] || "");
    ok(r.s === 302 && /accounts\.google\.com/.test(loc), "login com Google passa pelo Caddy ate o Google", { s: r.s, loc: loc.slice(0, 80) });
    ok(volta === B + "/login/oauth2/code/google", "o Google volta para o endereco publico, nao para o interno da api", volta);
  }
  r = await get("/api/accounts", { semToken: true });
  ok(r.s === 401 || r.s === 403 || r.s === 302, "api sem login nao entrega dados", r.s);
}

console.log("\n=== cadastro e login ===");
const nome = "teste" + Date.now().toString(36);
{
  let r = await post("/api/users", { username: nome, email: nome + "@exemplo.com", password: "Segredo#12345", passwordConfirmation: "Segredo#12345", language: "pt" });
  ok(r.s === 200 || r.s === 201, "cadastro", { s: r.s, d: r.d });
  r = await post("/api/auth/login", { identifier: nome, password: "senha-errada" });
  ok(r.s === 401, "senha errada e recusada", r.s);
  r = await post("/api/auth/login", { identifier: nome, password: "Segredo#12345" });
  ok(r.s === 200 && r.d?.token, "login devolve o token", r.s);
  token = r.d?.token || "";
  r = await get("/api/auth/me");
  ok(r.s === 200 && r.d?.username === nome, "/me mostra a conta", r.d);
}

console.log("\n=== cadastros e lancamentos ===");
let conta, categoria, meta;
{
  let r = await post("/api/categories", { name: "Mercado de teste", description: "teste", iconKey: "cart", aliases: ["supermercado"] });
  ok(r.s === 200 || r.s === 201, "cria categoria com apelido", { s: r.s, d: r.d });
  categoria = r.d?.id;
  r = await post("/api/accounts", { name: "Conta de teste", balance: 1000, type: "CHECKING" });
  ok(r.s === 200 || r.s === 201, "cria conta", { s: r.s, d: r.d });
  conta = r.d?.id;
  r = await post("/api/transactions", { accountId: conta, categoryId: categoria, value: 150.5, date: hoje, type: "debit", installmentsNumber: 0, obs: "compra" });
  ok(r.s === 200 || r.s === 201, "lanca uma despesa", { s: r.s, d: r.d });
  r = await post("/api/transactions", { accountId: conta, categoryId: categoria, value: 3000, date: hoje, type: "credit", installmentsNumber: 0, obs: "salario" });
  ok(r.s === 200 || r.s === 201, "lanca uma receita", { s: r.s, d: r.d });
  r = await post("/api/transactions", { accountId: conta, categoryId: categoria, value: 600, date: hoje, type: "debit", installmentsNumber: 3, obs: "parcelado" });
  ok(r.s === 200 || r.s === 201, "lanca uma compra em 3 parcelas", { s: r.s, d: r.d });
  r = await get(`/api/transactions?startDate=${inicioAno}&endDate=${hoje}`);
  ok(r.s === 200, "lista os lancamentos", r.s);
  r = await post("/api/goals", { name: "Meta de teste", type: "expense_limit", targetAmount: 500, startDate: inicioAno, categoryIds: [categoria], localeIds: [],
    notifyAt50: true, notifyAt75: true, notifyAt90: true, notifyOnComplete: true, notifyOnDeadline: true, notifyOnExceed: true });
  ok(r.s === 200 || r.s === 201, "cria meta de gasto", { s: r.s, d: r.d });
  meta = r.d?.id;
  r = await post("/api/budgets", { categoryId: categoria, monthlyLimit: 800 });
  ok(r.s === 200 || r.s === 201, "cria orcamento", { s: r.s, d: r.d });
}

console.log("\n=== leituras que mais dependem do banco ===");
{
  let r = await get(`/api/reports/dashboard?startDate=${inicioAno}&endDate=${hoje}`);
  ok(r.s === 200 && r.d, "dashboard de todas as contas (parametro nulo no PostgreSQL)", { s: r.s, d: r.d });
  r = await get(`/api/reports/dashboard?startDate=${inicioAno}&endDate=${hoje}&accountId=${conta}`);
  ok(r.s === 200 && r.d, "dashboard de uma conta", r.s);
  r = await get("/api/achievements");
  ok(r.s === 200, "conquistas (consultas nativas de semana e mes)", { s: r.s, d: r.d });
  for (const c of ["/api/goals", "/api/budgets", "/api/notifications", "/api/finny/tips", "/api/finny/tips/stats", "/api/user-settings",
    "/api/financial-institutions", "/api/transaction-locales", "/api/categories", "/api/accounts"]) {
    r = await get(c);
    ok(r.s === 200, "GET " + c, { s: r.s, d: r.d });
  }
  r = await get(`/api/change-history/GOAL/${meta}`);
  ok(r.s === 200 || r.s === 400, "historico de alteracoes responde", r.s);
  r = await get(`/api/reports/export/pdf?startDate=${inicioAno}&endDate=${hoje}`);
  ok(r.s === 200 && r.bruto.subarray(0, 4).toString() === "%PDF", "exporta o relatorio em PDF", { s: r.s, t: r.tipo });
  r = await get(`/api/reports/export/excel?startDate=${inicioAno}&endDate=${hoje}`);
  ok(r.s === 200 && r.bruto.subarray(0, 2).toString() === "PK", "exporta o relatorio em Excel", { s: r.s, t: r.tipo });
}

if (!process.env.SEM_EXCLUSAO) {
console.log("\n=== exclusao ===");
  let r = await req("DELETE", `/api/goals/${meta}`);
  ok(r.s === 200 || r.s === 204, "apaga a meta", r.s);
  r = await req("DELETE", `/api/categories/${categoria}`);
  ok(r.s === 200 || r.s === 204 || r.s === 409, "apaga ou protege a categoria em uso", r.s);
}

console.log(`\n================\ntestes: ${total}  falhas: ${falhas}`);
process.exit(falhas ? 1 : 0);
