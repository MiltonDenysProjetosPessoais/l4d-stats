import { strict as assert } from "node:assert";
import { createServer } from "node:http";
import process from "node:process";
import test from "node:test";
import pg from "pg";
import { emailService } from "../server/email.js";
import { beginRegistration, confirmRegistration, notifyNewPlayer } from "../server/registration.js";

test("confirmação e avisos com tabelas temporárias isoladas", { skip: !process.env.TEMP_TEST_DATABASE_URL }, async () => {
  if (new URL(process.env.TEMP_TEST_DATABASE_URL).hostname.includes("-pooler.")) {
    throw new Error("O teste de tabelas temporárias exige uma conexão direta, sem pooler.");
  }
  const client = new pg.Client({ connectionString: process.env.TEMP_TEST_DATABASE_URL });
  const confirmations = new Map();
  const notifications = [];
  const originalConfirmation = emailService.confirmation;
  const originalNotification = emailService.newPlayer;
  let server;
  let appPool;
  emailService.confirmation = async (email, code) => confirmations.set(email, code);
  emailService.newPlayer = async (email, username) => notifications.push({ email, username });

  try {
    await client.connect();
    await client.query("CREATE TEMP TABLE temp_test_guard (id integer)");
    await client.query("SET search_path = pg_temp");
    await client.query(`CREATE TEMP TABLE auth_users (
      id text PRIMARY KEY, username text UNIQUE NOT NULL, password_hash text NOT NULL,
      email text, email_verified_at timestamptz, email_notifications boolean NOT NULL DEFAULT false,
      is_admin boolean NOT NULL DEFAULT false
    )`);
    await client.query("CREATE UNIQUE INDEX temp_test_email_unique ON auth_users (lower(email)) WHERE email IS NOT NULL");
    await client.query("CREATE TEMP TABLE players (id text PRIMARY KEY, name text NOT NULL UNIQUE, created_at timestamptz)");
    await client.query(`CREATE TEMP TABLE auth_pending_registrations (
      id text PRIMARY KEY, username text NOT NULL UNIQUE, email text NOT NULL UNIQUE,
      password_hash text NOT NULL, code_digest text NOT NULL,
      email_notifications boolean NOT NULL DEFAULT false,
      attempts integer NOT NULL DEFAULT 0, expires_at timestamptz NOT NULL
    )`);
    await client.query("CREATE TEMP TABLE auth_sessions (sid varchar PRIMARY KEY, sess json NOT NULL, expire timestamp(6) NOT NULL)");
    await client.query("CREATE TEMP TABLE auth_rate_limits (key text PRIMARY KEY, hits integer NOT NULL, expires_at timestamptz NOT NULL)");
    const connection = { query: client.query.bind(client), release() {} };
    const pool = { query: client.query.bind(client), connect: async () => connection };
    const secret = "temporary-test-secret-at-least-32-characters";

    const pending = await beginRegistration(pool, secret, {
      username: "primeiro", email: "first@example.test", password: "123456", notifications: true,
    });
    assert.equal(pending.status, 200);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM auth_users")).rows[0].n, 0);
    assert.equal((await confirmRegistration(pool, secret, pending.registrationId, "0000000x")).status, 400);
    const first = await confirmRegistration(pool, secret, pending.registrationId, confirmations.get("first@example.test"));
    assert.equal(first.status, 201);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM players")).rows[0].n, 1);
    assert.equal((await beginRegistration(pool, secret, {
      username: "outro", email: "first@example.test", password: "123456", notifications: false,
    })).status, 409);

    const next = await beginRegistration(pool, secret, {
      username: "segundo", email: "second@example.test", password: "123456", notifications: false,
    });
    const second = await confirmRegistration(pool, secret, next.registrationId, confirmations.get("second@example.test"));
    assert.equal(second.status, 201);
    assert.equal(await notifyNewPlayer(pool, second.user), 0);
    assert.deepEqual(notifications, [{ email: "first@example.test", username: "segundo" }]);

    process.env.POSTGRES_URL = process.env.TEMP_TEST_DATABASE_URL;
    process.env.SESSION_SECRET = secret;
    process.env.NODE_ENV = "test";
    const { default: app } = await import("../server/app.js");
    ({ pool: appPool } = await import("../server/db.js"));
    appPool.query = client.query.bind(client);
    appPool.connect = async () => connection;
    server = createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const headers = { Origin: "http://localhost:5173", "Content-Type": "application/json" };
    const register = await fetch(`${base}/api/auth?action=register`, {
      method: "POST", headers,
      body: JSON.stringify({ username: "terceiro", email: "third@example.test", password: "123456", notifications: true }),
    });
    assert.equal(register.status, 200);
    const registration = await register.json();
    assert.equal((await client.query("SELECT count(*)::int AS n FROM auth_users WHERE username = $1", ["terceiro"])).rows[0].n, 0);
    const verify = await fetch(`${base}/api/auth?action=verify-email`, {
      method: "POST", headers,
      body: JSON.stringify({ registrationId: registration.registrationId, code: confirmations.get("third@example.test") }),
    });
    assert.equal(verify.status, 201);
    assert.equal((await verify.json()).user.emailVerified, true);
    const cookie = verify.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const preference = await fetch(`${base}/api/auth?action=notification-preference`, {
      method: "POST", headers: { ...headers, Cookie: cookie }, body: JSON.stringify({ enabled: false }),
    });
    assert.equal(preference.status, 200);
    assert.equal((await preference.json()).emailNotifications, false);
  } finally {
    emailService.confirmation = originalConfirmation;
    emailService.newPlayer = originalNotification;
    if (server) await new Promise((resolve) => server.close(resolve));
    if (appPool) await appPool.end();
    await client.end();
  }
});
