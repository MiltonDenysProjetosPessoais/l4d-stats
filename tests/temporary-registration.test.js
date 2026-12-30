import { strict as assert } from "node:assert";
import { Buffer } from "node:buffer";
import { createServer } from "node:http";
import process from "node:process";
import test from "node:test";
import pg from "pg";
import sharp from "sharp";
import bcrypt from "bcryptjs";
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
      is_admin boolean NOT NULL DEFAULT false, avatar_data bytea
    )`);
    await client.query("CREATE UNIQUE INDEX temp_test_email_unique ON auth_users (lower(email)) WHERE email IS NOT NULL");
    await client.query("CREATE TEMP TABLE players (id text PRIMARY KEY, name text NOT NULL UNIQUE, created_at timestamptz)");
    await client.query(`CREATE TEMP TABLE votes (
      id bigserial PRIMARY KEY, voter text, voter_name text, player text,
      mira integer, cover integer, comunicacao integer, infectado integer, nocao integer,
      created_at timestamptz DEFAULT now()
    )`);
    await client.query(`CREATE TEMP TABLE comments (
      id bigserial PRIMARY KEY, author_id text REFERENCES auth_users(id) ON DELETE SET NULL,
      content text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 1000),
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await client.query(`CREATE TEMP TABLE community_reports (
      id bigserial PRIMARY KEY, steam_id varchar(17) NOT NULL UNIQUE,
      player_name varchar(80) NOT NULL, description varchar(1000) NOT NULL,
      author_id text REFERENCES auth_users(id) ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await client.query(`CREATE TEMP TABLE community_report_votes (
      report_id bigint NOT NULL REFERENCES community_reports(id) ON DELETE CASCADE,
      voter_id text NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
      choice text NOT NULL CHECK (choice IN ('support', 'contest')), PRIMARY KEY (report_id, voter_id)
    )`);
    await client.query(`CREATE TEMP TABLE community_report_comments (
      id bigserial PRIMARY KEY, report_id bigint NOT NULL REFERENCES community_reports(id) ON DELETE CASCADE,
      author_id text REFERENCES auth_users(id) ON DELETE SET NULL, content varchar(1000) NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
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
      username: "primeiro", email: "first@example.test", password: "123456",
    });
    assert.equal(pending.status, 200);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM auth_users")).rows[0].n, 0);
    assert.equal((await confirmRegistration(pool, secret, pending.registrationId, "0000000x")).status, 400);
    const first = await confirmRegistration(pool, secret, pending.registrationId, confirmations.get("first@example.test"));
    assert.equal(first.status, 201);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM players")).rows[0].n, 1);
    assert.equal((await client.query("SELECT email_notifications FROM auth_users WHERE id = $1", [first.user.id])).rows[0].email_notifications, false);
    await client.query(
      "INSERT INTO auth_users (id, username, password_hash, email) VALUES ($1, $2, $3, $4)",
      ["unverified", "semconfirmacao", "hash", "unverified@example.test"],
    );
    assert.equal((await beginRegistration(pool, secret, {
      username: "outro", email: "first@example.test", password: "123456",
    })).status, 409);

    const next = await beginRegistration(pool, secret, {
      username: "segundo", email: "second@example.test", password: "123456",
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
      body: JSON.stringify({ username: "terceiro", email: "third@example.test", password: "123456" }),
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
    assert.deepEqual(notifications.slice(1).sort((a, b) => a.email.localeCompare(b.email)), [
      { email: "first@example.test", username: "terceiro" },
      { email: "second@example.test", username: "terceiro" },
    ]);

    await client.query("INSERT INTO comments (author_id, content) VALUES ($1, $2)", [first.user.id, "Comentário preservado"]);
    assert.equal((await fetch(`${base}/api/comments`)).status, 404);
    assert.equal((await fetch(`${base}/api/comments`, {
      method: "POST", headers: { ...headers, Cookie: cookie }, body: JSON.stringify({ content: "teste" }),
    })).status, 404);
    assert.equal((await fetch(`${base}/api/comments`, {
      method: "DELETE", headers: { ...headers, Cookie: cookie }, body: JSON.stringify({ id: "1" }),
    })).status, 404);
    const login = await fetch(`${base}/api/auth?action=login`, {
      method: "POST", headers,
      body: JSON.stringify({ username: "primeiro", password: "123456" }),
    });
    assert.equal(login.status, 200);
    const playerCookie = login.headers.get("set-cookie")?.split(";")[0];
    assert.ok(playerCookie);
    const png = await sharp({
      create: { width: 300, height: 200, channels: 3, background: "#ff0000" },
    }).png().withMetadata().toBuffer();
    const avatarUpload = (data, sessionCookie = playerCookie, contentType = "application/octet-stream", id) => fetch(`${base}/api/avatar${id === undefined ? "" : `?id=${encodeURIComponent(id)}`}`, {
      method: "POST",
      headers: { Origin: headers.Origin, "Content-Type": contentType, ...(sessionCookie ? { Cookie: sessionCookie } : {}) },
      body: data,
    });
    const avatarDelete = (id, sessionCookie = playerCookie) => fetch(`${base}/api/avatar`, {
      method: "DELETE", headers: { ...headers, ...(sessionCookie ? { Cookie: sessionCookie } : {}) },
      body: JSON.stringify(id ? { id } : {}),
    });
    const avatarUrl = `${base}/api/avatar?id=${encodeURIComponent(first.user.id)}`;
    assert.equal((await fetch(avatarUrl)).status, 404);
    assert.equal((await avatarUpload(png, "")).status, 401);
    assert.equal((await avatarUpload(png, "", "application/octet-stream", second.user.id)).status, 401);
    assert.equal((await avatarUpload(png, playerCookie, "application/octet-stream", second.user.id)).status, 403);
    assert.equal((await fetch(`${base}/api/avatar?id=${encodeURIComponent(second.user.id)}`)).status, 404);
    assert.equal((await avatarUpload(png, playerCookie, "application/octet-stream", "\0")).status, 400);
    assert.equal((await avatarUpload(Buffer.from("not an image"))).status, 400);
    const gif = await sharp(png).gif().toBuffer();
    assert.equal((await avatarUpload(gif)).status, 400);
    assert.equal((await avatarUpload(png, playerCookie, "text/plain")).status, 400);
    assert.equal((await avatarUpload(Buffer.alloc(3 * 1024 * 1024 + 1))).status, 413);
    assert.equal((await avatarUpload(png)).status, 200);
    const imageResponse = await fetch(avatarUrl);
    assert.equal(imageResponse.status, 200);
    assert.equal(imageResponse.headers.get("content-type"), "image/webp");
    const imageMetadata = await sharp(Buffer.from(await imageResponse.arrayBuffer())).metadata();
    assert.equal(imageMetadata.width, 256);
    assert.equal(imageMetadata.height, 256);
    assert.equal(imageMetadata.exif, undefined);
    assert.equal((await avatarDelete(first.user.id, cookie)).status, 403);
    assert.equal((await avatarDelete(null, "")).status, 401);
    assert.equal((await avatarDelete()).status, 200);
    assert.equal((await fetch(avatarUrl)).status, 404);
    assert.equal((await avatarUpload(png)).status, 200);
    await client.query("UPDATE auth_users SET is_admin = true WHERE username = $1", ["terceiro"]);
    assert.equal((await avatarDelete(first.user.id, cookie)).status, 200);
    assert.equal((await fetch(avatarUrl)).status, 404);
    assert.equal((await avatarUpload(png, cookie, "application/octet-stream", first.user.id)).status, 200);
    assert.equal((await fetch(avatarUrl)).status, 200);
    assert.equal((await avatarUpload(png, cookie, "application/octet-stream", "conta-inexistente")).status, 404);
    assert.equal((await avatarDelete(first.user.id, cookie)).status, 200);
    assert.equal((await avatarUpload(png, cookie)).status, 200);
    const adminId = (await client.query("SELECT id FROM auth_users WHERE username = $1", ["terceiro"])).rows[0].id;
    const adminAvatarUrl = `${base}/api/avatar?id=${encodeURIComponent(adminId)}`;
    assert.equal((await fetch(adminAvatarUrl)).status, 404);
    assert.equal((await fetch(adminAvatarUrl, { headers: { Cookie: cookie } })).status, 200);
    const reportRequest = (method, body, sessionCookie = playerCookie) => fetch(`${base}/api/reports`, {
      method, headers: { ...headers, ...(sessionCookie ? { Cookie: sessionCookie } : {}) },
      body: JSON.stringify(body),
    });
    const reportBody = { playerName: "Exemplo", steamId: "76561198000000000", description: "Suspeita em partida" };
    assert.equal((await reportRequest("POST", reportBody, "")).status, 401);
    assert.equal((await reportRequest("POST", { ...reportBody, steamId: "123" })).status, 400);
    const createdReport = await reportRequest("POST", reportBody);
    assert.equal(createdReport.status, 201);
    const report = await createdReport.json();
    assert.equal((await reportRequest("POST", reportBody)).status, 409);
    assert.equal((await reportRequest("PATCH", { id: report.id, choice: "support" }, "")).status, 401);
    assert.equal((await reportRequest("PATCH", { id: report.id, choice: "support" })).status, 201);
    assert.equal((await reportRequest("PATCH", { id: report.id, choice: "contest" })).status, 409);
    assert.equal((await reportRequest("PATCH", { id: report.id, choice: "contest" }, cookie)).status, 201);
    const reportPage = await (await fetch(`${base}/api/reports?search=exemplo`)).json();
    assert.equal(reportPage.reports.length, 1);
    assert.equal(reportPage.reports[0].supports, 1);
    assert.equal(reportPage.reports[0].contests, 1);
    assert.equal(reportPage.reports[0].myVote, null);
    assert.equal("author_id" in reportPage.reports[0], false);
    assert.equal("voter_id" in reportPage.reports[0], false);
    const ownReports = await (await fetch(`${base}/api/reports`, { headers: { Cookie: playerCookie } })).json();
    assert.equal(ownReports.reports[0].myVote, "support");
    assert.equal((await reportRequest("PATCH", { id: report.id, choice: "remove" }, "")).status, 401);
    const removedVote = await reportRequest("PATCH", { id: report.id, choice: "remove" });
    assert.equal(removedVote.status, 200);
    assert.deepEqual(await removedVote.json(), { removed: "support" });
    assert.equal((await reportRequest("PATCH", { id: report.id, choice: "remove" })).status, 404);
    const afterRemoval = await (await fetch(`${base}/api/reports`, { headers: { Cookie: playerCookie } })).json();
    assert.equal(afterRemoval.reports[0].myVote, null);
    assert.equal(afterRemoval.reports[0].supports, 0);
    assert.equal(afterRemoval.reports[0].contests, 1);
    assert.equal((await reportRequest("PATCH", { id: report.id, choice: "contest" })).status, 201);
    const commentRequest = (body, sessionCookie = playerCookie) => fetch(`${base}/api/reports?action=comments`, {
      method: "POST", headers: { ...headers, ...(sessionCookie ? { Cookie: sessionCookie } : {}) },
      body: JSON.stringify(body),
    });
    assert.equal((await commentRequest({ id: report.id, content: "Comentário" }, "")).status, 401);
    assert.equal((await commentRequest({ id: report.id, content: "  " })).status, 400);
    assert.equal((await commentRequest({ id: "999999", content: "Comentário" })).status, 404);
    const postedComment = await commentRequest({ id: report.id, content: "  Minha experiência  " });
    assert.equal(postedComment.status, 201);
    const comment = await postedComment.json();
    assert.equal(comment.content, "Minha experiência");
    assert.equal("author_id" in comment, false);
    const commentPage = await (await fetch(`${base}/api/reports?action=comments&id=${report.id}`)).json();
    assert.equal(commentPage.comments.length, 1);
    assert.equal(commentPage.comments[0].content, "Minha experiência");
    assert.equal("author_id" in commentPage.comments[0], false);
    assert.equal((await client.query("SELECT author_id FROM community_report_comments")).rows[0].author_id, first.user.id);
    assert.equal((await reportRequest("DELETE", { id: report.id }, playerCookie)).status, 403);
    assert.equal((await reportRequest("DELETE", { id: report.id }, cookie)).status, 200);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM community_report_votes")).rows[0].n, 0);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM community_report_comments")).rows[0].n, 0);

    await client.query(
      "INSERT INTO votes (voter, voter_name, player) VALUES ($1, $2, $3), ($4, $3, $2)",
      [first.user.id, "primeiro", "segundo", second.user.id],
    );
    const rename = (sessionCookie, username = "renomeado") => fetch(`${base}/api/player`, {
      method: "PATCH", headers: { ...headers, ...(sessionCookie ? { Cookie: sessionCookie } : {}) },
      body: JSON.stringify({ id: second.user.id, username }),
    });
    assert.equal((await rename("")).status, 401);
    assert.equal((await rename(playerCookie)).status, 403);
    assert.equal((await rename(cookie, "primeiro")).status, 409);
    assert.equal((await rename(cookie, "a")).status, 400);
    const renamed = await rename(cookie, "RENOMEADO");
    assert.equal(renamed.status, 200);
    assert.equal((await renamed.json()).player.name, "renomeado");
    assert.equal((await client.query("SELECT username FROM auth_users WHERE id = $1", [second.user.id])).rows[0].username, "renomeado");
    assert.equal((await client.query("SELECT name FROM players WHERE id = $1", [second.user.id])).rows[0].name, "renomeado");
    assert.equal((await client.query("SELECT player FROM votes WHERE voter = $1", [first.user.id])).rows[0].player, "renomeado");
    assert.equal((await client.query("SELECT voter_name FROM votes WHERE voter = $1", [second.user.id])).rows[0].voter_name, "renomeado");
    const resetPassword = (body, sessionCookie = cookie) => fetch(`${base}/api/auth?action=reset-password`, {
      method: "POST", headers: { ...headers, ...(sessionCookie ? { Cookie: sessionCookie } : {}) },
      body: JSON.stringify(body),
    });
    const resetBody = { id: first.user.id, username: "renomeado", password: "nova-senha-123" };
    assert.equal((await resetPassword(resetBody, "")).status, 403);
    assert.equal((await resetPassword(resetBody, playerCookie)).status, 403);
    assert.equal((await resetPassword({ ...resetBody, id: "" })).status, 400);
    assert.equal((await resetPassword({ ...resetBody, id: "inexistente" })).status, 404);
    assert.equal((await resetPassword(resetBody)).status, 200);
    const usersAfterReset = await client.query("SELECT id, password_hash FROM auth_users WHERE id = ANY($1::text[])", [[first.user.id, second.user.id]]);
    assert.equal(await bcrypt.compare("nova-senha-123", usersAfterReset.rows.find((row) => row.id === first.user.id).password_hash), true);
    assert.equal(await bcrypt.compare("nova-senha-123", usersAfterReset.rows.find((row) => row.id === second.user.id).password_hash), false);
    assert.equal((await (await fetch(`${base}/api/auth`, { headers: { Cookie: playerCookie } })).json()).user, null);
    assert.equal((await resetPassword({ username: "renomeado", password: "outra-senha-123" })).status, 200);
    const storedComments = await client.query("SELECT content FROM comments");
    assert.deepEqual(storedComments.rows.map((row) => row.content), ["Comentário preservado"]);
  } finally {
    emailService.confirmation = originalConfirmation;
    emailService.newPlayer = originalNotification;
    if (server) await new Promise((resolve) => server.close(resolve));
    if (appPool) await appPool.end();
    await client.end();
  }
});
