import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import process from "node:process";
import test from "node:test";
import { loadEnv } from "vite";

const env = loadEnv("development", process.cwd(), "");
const testUrl = process.env.TEST_DATABASE_URL || env.TEST_DATABASE_URL;
if (!testUrl) throw new Error("Configure TEST_DATABASE_URL com um banco de teste isolado.");
process.env.POSTGRES_URL = testUrl;
if (!process.env.SESSION_SECRET && env.SESSION_SECRET) process.env.SESSION_SECRET = env.SESSION_SECRET;
const { default: app } = await import("../server/app.js");
const { pool } = await import("../server/db.js");
const { emailService } = await import("../server/email.js");

test("cadastro, autenticação, votação e redefinição no banco de teste", async () => {
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const suffix = randomBytes(6).toString("hex");
  const names = ["", `testb_${suffix}`];
  const ids = [];
  const legacyId = randomUUID();
  const legacyName = `legacy_${suffix}`;
  const origin = "http://localhost:5173";
  const confirmations = new Map();
  const notifications = [];
  emailService.confirmation = async (email, code) => confirmations.set(email, code);
  emailService.newPlayer = async (email, username) => notifications.push({ email, username });

  async function request(path, { method = "GET", cookie, body, requestOrigin = origin } = {}) {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        ...(method !== "GET" ? { Origin: requestOrigin, "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload = await response.json();
    return {
      status: response.status,
      body: payload,
      cookie: response.headers.get("set-cookie")?.split(";")[0],
    };
  }

  async function register(username, email, password, wantsNotifications = false) {
    const pending = await request("/api/auth?action=register", {
      method: "POST",
      body: { username, email, password, notifications: wantsNotifications },
    });
    assert.equal(pending.status, 200, JSON.stringify(pending.body));
    assert.ok(!(await request("/api/player")).body.some((player) => player.name === username));
    const wrongCode = confirmations.get(email) === "00000000" ? "00000001" : "00000000";
    assert.equal((await request("/api/auth?action=verify-email", {
      method: "POST",
      body: { registrationId: pending.body.registrationId, code: wrongCode },
    })).status, 400);
    const result = await request("/api/auth?action=verify-email", {
      method: "POST",
      body: { registrationId: pending.body.registrationId, code: confirmations.get(email) },
    });
    assert.equal(result.status, 201, JSON.stringify(result.body));
    return result;
  }

  try {
    const existing = await pool.query(
      "SELECT lower(name) AS name FROM players WHERE length(name) = 2 UNION SELECT username AS name FROM auth_users WHERE length(username) = 2",
    );
    const taken = new Set(existing.rows.map((row) => row.name));
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789_";
    names[0] = [...chars].flatMap((a) => [...chars].map((b) => a + b)).find((name) => !taken.has(name));
    assert.ok(names[0], "É necessário um nome de usuário de dois caracteres disponível para o teste.");
    assert.equal((await request("/api/vote", { method: "POST", body: {} })).status, 401);
    assert.equal((await request("/api/auth?action=register", {
      method: "POST",
      requestOrigin: "https://invalid.example",
      body: { username: names[0], password: "senha-teste-123" },
    })).status, 403);
    assert.equal((await request("/api/auth?action=register", {
      method: "POST", body: { username: names[0], password: "12345" },
    })).status, 400);
    assert.equal((await request("/api/auth?action=register", {
      method: "POST", body: { username: names[0].slice(0, 1), password: "123456" },
    })).status, 400);
    const emailA = `testa_${suffix}@example.test`;
    const emailB = `testb_${suffix}@example.test`;
    const registerA = await register(names[0], emailA, "123456", true);
    ids.push(registerA.body.user.id);
    assert.equal((await request("/api/auth?action=login", {
      method: "POST", body: { username: names[0].toUpperCase(), password: "123456" },
    })).status, 200);
    const registerB = await register(names[1], emailB, "senha-teste-456");
    ids.push(registerB.body.user.id);
    assert.ok(notifications.some((entry) => entry.email === emailA && entry.username === names[1]));
    assert.ok(!notifications.some((entry) => entry.email === emailB));
    assert.equal((await request("/api/auth?action=notification-preference", {
      method: "POST", cookie: registerB.cookie, body: { enabled: true },
    })).body.emailNotifications, true);
    assert.equal((await request("/api/auth?action=notification-preference", {
      method: "POST", cookie: registerB.cookie, body: { enabled: false },
    })).body.emailNotifications, false);
    await pool.query("INSERT INTO players (id, name) VALUES ($1, $2)", [legacyId, legacyName]);
    const playerList = await request("/api/player");
    assert.ok(playerList.body.some((player) => player.id === ids[0] && player.name === names[0]));
    assert.ok(!playerList.body.some((player) => player.id === legacyId));
    assert.equal((await request("/api/auth?action=register", {
      method: "POST", body: { username: names[0].toUpperCase(), email: emailA, password: "senha-teste-123", notifications: false },
    })).status, 409);
    assert.equal((await request("/api/auth?action=register", {
      method: "POST", body: { username: `different_${suffix}`, email: emailA.toUpperCase(), password: "senha-teste-123", notifications: false },
    })).status, 409);

    const scores = { mira: 3, cover: 3, comunicacao: 3, infectado: 3, nocao: 3 };
    assert.equal((await request("/api/vote", {
      method: "POST", cookie: registerA.cookie, body: { player: legacyName, ...scores },
    })).status, 400);
    assert.equal((await request("/api/vote", {
      method: "POST", cookie: registerA.cookie, body: { player: names[0], ...scores },
    })).status, 400);
    assert.equal((await request("/api/vote", {
      method: "POST", cookie: registerA.cookie,
      body: { player: names[1], voter: "falso", ...scores },
    })).status, 200);
    assert.equal((await request("/api/vote", {
      method: "POST", cookie: registerA.cookie, body: { player: names[1], ...scores },
    })).status, 409);
    assert.equal((await request("/api/vote", {
      method: "POST", cookie: registerB.cookie, body: { player: names[0], ...scores },
    })).status, 200);
    assert.ok((await request("/api/vote")).body.some((vote) => vote.voter === ids[0] && vote.player === names[1]));

    await pool.query("UPDATE auth_users SET is_admin = true WHERE id = $1", [ids[0]]);
    const adminSession = await request("/api/auth", { cookie: registerA.cookie });
    assert.equal(adminSession.body.user.isAdmin, true);
    assert.ok(!(await request("/api/player")).body.some((player) => player.id === ids[0]));
    const visibleVotes = await request("/api/vote");
    assert.ok(!visibleVotes.body.some((vote) => vote.voter === ids[0] || vote.player === names[0]));
    assert.ok(!(await request(`/api/vote?player=${names[0]}`)).body.some((vote) => vote.player === names[0]));
    assert.equal((await request("/api/vote", {
      method: "POST", cookie: registerA.cookie, body: { player: names[1], ...scores },
    })).status, 403);
    assert.equal((await request("/api/vote", {
      method: "POST", cookie: registerB.cookie, body: { player: names[0], ...scores },
    })).status, 400);
    assert.equal((await request("/api/player", {
      method: "POST", cookie: registerA.cookie, body: { name: `other_${suffix}` },
    })).status, 405);
    assert.equal((await request("/api/auth?action=reset-password", {
      method: "POST", cookie: registerB.cookie,
      body: { username: names[0], password: "outra-senha-123" },
    })).status, 403);
    assert.equal((await request("/api/player", {
      method: "DELETE", body: { id: ids[1] },
    })).status, 401);
    assert.equal((await request("/api/player", {
      method: "DELETE", cookie: registerB.cookie, body: { id: ids[0] },
    })).status, 403);
    assert.equal((await request("/api/player", {
      method: "DELETE", cookie: registerA.cookie, body: { id: ids[0] },
    })).status, 400);
    assert.equal((await request(`/api/player?votesOf=${names[1]}`, {
      method: "DELETE", cookie: registerA.cookie,
    })).body.deleted, 1);
    assert.equal((await request("/api/auth?action=reset-password", {
      method: "POST", cookie: registerA.cookie,
      body: { username: names[1], password: "12345" },
    })).status, 400);
    assert.equal((await request("/api/auth?action=reset-password", {
      method: "POST", cookie: registerA.cookie,
      body: { username: names[1], password: "nova12" },
    })).status, 200);
    assert.equal((await request("/api/auth", { cookie: registerB.cookie })).body.user, null);
    assert.equal((await request("/api/auth?action=login", {
      method: "POST", body: { username: names[1], password: "senha-teste-456" },
    })).status, 401);
    const login = await request("/api/auth?action=login", {
      method: "POST", body: { username: names[1], password: "nova12" },
    });
    assert.equal(login.status, 200);
    assert.equal((await request("/api/auth?action=logout", {
      method: "POST", cookie: login.cookie,
    })).status, 200);
    assert.equal((await request("/api/auth", { cookie: login.cookie })).body.user, null);
    assert.equal((await request("/api/player", {
      method: "DELETE", cookie: registerA.cookie, body: { id: ids[1] },
    })).status, 200);
    assert.ok(!(await request("/api/player")).body.some((player) => player.id === ids[1]));
    assert.equal((await request("/api/auth?action=login", {
      method: "POST", body: { username: names[1], password: "nova12" },
    })).status, 401);
  } finally {
    if (ids.length) {
      await pool.query("DELETE FROM auth_sessions WHERE sess::jsonb #>> '{passport,user}' = ANY($1::text[])", [ids]);
      await pool.query("DELETE FROM votes WHERE voter = ANY($1::text[])", [ids]);
      await pool.query("DELETE FROM auth_users WHERE id = ANY($1::text[])", [ids]);
    }
    await pool.query("DELETE FROM players WHERE id = ANY($1::text[])", [[...ids, legacyId]]);
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
