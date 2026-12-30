import { strict as assert } from "node:assert";
import { Buffer } from "node:buffer";
import { createServer } from "node:http";
import process from "node:process";
import { after, before, test } from "node:test";

process.env.POSTGRES_URL = "postgresql://test:test@127.0.0.1:1/test";
process.env.SESSION_SECRET = "test-only-session-secret-at-least-32-characters";
process.env.NODE_ENV = "test";
const { default: app } = await import("../server/app.js");
const { pool } = await import("../server/db.js");
let query = () => { throw new Error("Consulta não simulada"); };
pool.query = (...args) => query(...args);
let server;
let base;

before(async () => {
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

test("requisições de alteração exigem origem permitida e sessão", async () => {
  const paths = [
    ["POST", "/api/reports"], ["PATCH", "/api/reports"], ["DELETE", "/api/reports"],
    ["POST", "/api/avatar"], ["DELETE", "/api/avatar"], ["POST", "/api/player"],
    ["PATCH", "/api/player"], ["DELETE", "/api/player"], ["POST", "/api/vote"],
    ["DELETE", "/api/vote"],
  ];
  for (const [method, path] of paths) {
    const request = (origin) => fetch(base + path, {
      method, headers: { Origin: origin, "Content-Type": "application/json" }, body: "{}",
    });
    assert.equal((await request("https://origem-invalida.example")).status, 403, `${method} ${path}`);
    assert.equal((await request("http://localhost:5173")).status, 401, `${method} ${path}`);
  }
  assert.deepEqual(await (await fetch(`${base}/api/auth`)).json(), { user: null });
});

test("consulta de relatos valida paginação e devolve no máximo 50 resultados", async () => {
  for (const input of ["before=0", "before=-1", "before=9223372036854775808", `search=${"x".repeat(81)}`]) {
    const result = await fetch(`${base}/api/reports?${input}`);
    assert.equal(result.status, 400, input);
  }
  query = async (_sql, params) => {
    assert.deepEqual(params, ["Ana", "42", null]);
    return { rows: Array.from({ length: 51 }, (_, index) => ({ id: String(index + 1) })) };
  };
  const result = await fetch(`${base}/api/reports?search=%20Ana%20&before=42`);
  const body = await result.json();
  assert.equal(result.status, 200);
  assert.equal(body.reports.length, 50);
  assert.equal(body.hasMore, true);
});

test("foto pública valida identificador e responde corretamente quando existe ou não", async () => {
  assert.equal((await fetch(`${base}/api/avatar`)).status, 400);
  query = async (_sql, params) => {
    assert.deepEqual(params, ["p1", null]);
    return { rowCount: 0, rows: [] };
  };
  assert.equal((await fetch(`${base}/api/avatar?id=p1`)).status, 404);
  query = async () => ({ rowCount: 1, rows: [{ avatar_data: Buffer.from("foto") }] });
  const result = await fetch(`${base}/api/avatar?id=p1`);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("content-type"), "image/webp");
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  assert.equal(await result.text(), "foto");
});

test("listagens públicas repassam resultados e filtro ao cliente", async () => {
  query = async (sql, params) => {
    if (sql.includes("FROM players JOIN")) {
      return { rows: [{ id: "p1", name: "Ana", created_at: "data" }] };
    }
    assert.deepEqual(params, ["Ana"]);
    return { rows: [{ player: "Ana", mira: 4 }] };
  };
  assert.deepEqual(await (await fetch(`${base}/api/player`)).json(), [
    { id: "p1", name: "Ana", registeredAt: "data" },
  ]);
  assert.deepEqual(await (await fetch(`${base}/api/vote?player=Ana`)).json(), [
    { player: "Ana", mira: 4 },
  ]);
});
