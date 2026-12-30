import { strict as assert } from "node:assert";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import process from "node:process";
import { after, before, test } from "node:test";

process.env.POSTGRES_URL = "postgresql://test:test@127.0.0.1:1/test";
process.env.SESSION_SECRET = "test-only-session-secret-at-least-32-characters";
process.env.NODE_ENV = "test";
const { default: app } = await import("../server/app.js");
const { pool } = await import("../server/db.js");
const votes = new Map([["p1", "support"], ["p2", "contest"]]);
let comments = [];

pool.query = async (sql, params) => {
  if (sql.includes("SELECT sess FROM")) {
    return { rows: [{ sess: { cookie: { originalMaxAge: 86400000 }, passport: { user: params[0] } } }] };
  }
  if (sql.includes("SELECT id, username, is_admin, email_verified_at FROM auth_users")) {
    return { rows: [{ id: params[0], username: params[0], is_admin: false }] };
  }
  if (sql.includes("INSERT INTO auth_rate_limits")) {
    return { rows: [{ hits: 1, expires_at: new Date(Date.now() + 60000) }] };
  }
  if (sql.includes('UPDATE "auth_sessions"')) return { rows: [{ sid: params[1] }] };
  if (sql.includes("DELETE FROM community_report_votes")) {
    assert.match(sql, /voter_id = \$2/);
    const choice = votes.get(params[1]);
    votes.delete(params[1]);
    return { rowCount: choice ? 1 : 0, rows: choice ? [{ choice }] : [] };
  }
  if (sql.includes("INSERT INTO community_report_comments")) {
    if (params[0] !== "8") return { rowCount: 0, rows: [] };
    const comment = { id: String(comments.length + 1), content: params[2], author: params[1] };
    comments.unshift(comment);
    return { rowCount: 1, rows: [{ id: comment.id, content: comment.content }] };
  }
  if (sql.includes("FROM community_report_comments")) {
    const rows = comments.filter((item) => !params[1] || Number(item.id) < Number(params[1]))
      .map(({ id, content }) => ({ id, content }));
    return { rows };
  }
  throw new Error(`Consulta não simulada: ${sql}`);
};

let server;
let base;

function cookie(id) {
  const signature = createHmac("sha256", process.env.SESSION_SECRET).update(id).digest("base64").replace(/=+$/, "");
  return `l4d.sid=${encodeURIComponent(`s:${id}.${signature}`)}`;
}

function request(path, method, body, id) {
  return fetch(base + path, {
    method,
    headers: {
      Origin: "http://localhost:5173",
      "Content-Type": "application/json",
      ...(id ? { Cookie: cookie(id) } : {}),
    },
    body: JSON.stringify(body),
  });
}

before(async () => {
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

test("remoção exige sessão e remove apenas o voto do usuário", async () => {
  const body = { id: "8", choice: "remove" };
  assert.equal((await request("/api/reports", "PATCH", body)).status, 401);
  assert.equal((await request("/api/reports", "PATCH", { ...body, id: "0" }, "p1")).status, 400);
  const response = await request("/api/reports", "PATCH", body, "p1");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { removed: "support" });
  assert.equal(votes.get("p2"), "contest");
  assert.equal((await request("/api/reports", "PATCH", body, "p1")).status, 404);
});

test("comentários exigem sessão para publicar e não expõem autor", async () => {
  const path = "/api/reports?action=comments";
  assert.equal((await request(path, "POST", { id: "8", content: "Olá" })).status, 401);
  assert.equal((await request(path, "POST", { id: "8", content: " " }, "p1")).status, 400);
  assert.equal((await request(path, "POST", { id: "8", content: "a".repeat(1001) }, "p1")).status, 400);
  assert.equal((await request(path, "POST", { id: "9", content: "Olá" }, "p1")).status, 404);
  const posted = await request(path, "POST", { id: "8", content: "  Olá  " }, "p1");
  assert.equal(posted.status, 201);
  assert.deepEqual(await posted.json(), { id: "1", content: "Olá" });
  assert.equal(comments[0].author, "p1");
  const listed = await fetch(`${base}${path}&id=8`);
  assert.deepEqual(await listed.json(), { comments: [{ id: "1", content: "Olá" }], hasMore: false });
  assert.equal((await fetch(`${base}${path}&id=0`)).status, 400);
});
