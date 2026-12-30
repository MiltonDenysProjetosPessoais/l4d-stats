import { strict as assert } from "node:assert";
import test from "node:test";
import { codeDigest, codeMatches, validEmail, verificationCode, emailService } from "../server/email.js";
import { beginRegistration, confirmRegistration, notifyNewPlayer } from "../server/registration.js";

const secret = "test-only-secret-for-verification";

test("valida e-mails e códigos de confirmação", () => {
  assert.equal(validEmail("jogador@example.com"), true);
  assert.equal(validEmail("jogador@example"), false);
  assert.equal(validEmail("a@example.com\nBcc: other@example.com"), false);
  const code = verificationCode();
  assert.match(code, /^\d{8}$/);
  const digest = codeDigest(secret, "registro", code);
  assert.equal(codeMatches(secret, "registro", code, digest), true);
  assert.equal(codeMatches(secret, "outro", code, digest), false);
  assert.equal(codeMatches(secret, "registro", "0000000x", digest), false);
});

test("cadastro pendente não cria conta antes da confirmação", async () => {
  const queries = [];
  const client = {
    async query(sql) {
      queries.push(sql);
      if (sql.includes("SELECT 1 FROM players")) return { rowCount: 0 };
      return { rowCount: 1 };
    },
    release() {},
  };
  const sent = [];
  const original = emailService.confirmation;
  emailService.confirmation = async (email, code) => sent.push({ email, code });
  try {
    const result = await beginRegistration({ connect: async () => client }, secret, {
      username: "teste", email: "test@example.com", password: "123456", notifications: true,
    });
    assert.equal(result.status, 200);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].email, "test@example.com");
    assert.match(sent[0].code, /^\d{8}$/);
    assert.ok(queries.some((sql) => sql.includes("INSERT INTO auth_pending_registrations")));
    assert.ok(!queries.some((sql) => sql.includes("INSERT INTO auth_users")));
  } finally {
    emailService.confirmation = original;
  }
});

test("código incorreto não cria conta e registra tentativa", async () => {
  const queries = [];
  const client = {
    async query(sql) {
      queries.push(sql);
      if (sql.includes("FROM auth_pending_registrations WHERE")) {
        return { rows: [{ active: true, attempts: 0, code_digest: codeDigest(secret, "id", "12345678") }] };
      }
      return { rows: [] };
    },
    release() {},
  };
  const result = await confirmRegistration({ connect: async () => client }, secret, "id", "87654321");
  assert.equal(result.status, 400);
  assert.ok(queries.some((sql) => sql.includes("SET attempts = attempts + 1")));
  assert.ok(!queries.some((sql) => sql.includes("INSERT INTO auth_users")));
});

test("código correto cria conta e jogador, e código expirado não cria", async () => {
  for (const active of [true, false]) {
    const queries = [];
    const client = {
      async query(sql) {
        queries.push(sql);
        if (sql.includes("FROM auth_pending_registrations WHERE")) {
          return {
            rows: [{
              active, attempts: 0, code_digest: codeDigest(secret, "id", "12345678"),
              username: "teste", email: "test@example.com", password_hash: "hash",
              email_notifications: true,
            }],
          };
        }
        return { rows: [] };
      },
      release() {},
    };
    const result = await confirmRegistration({ connect: async () => client }, secret, "id", "12345678");
    assert.equal(result.status, active ? 201 : 400);
    assert.equal(queries.some((sql) => sql.includes("INSERT INTO auth_users")), active);
    assert.equal(queries.some((sql) => sql.includes("INSERT INTO players")), active);
  }
});

test("avisos são enviados apenas aos destinatários retornados pelo banco", async () => {
  const sent = [];
  const original = emailService.newPlayer;
  emailService.newPlayer = async (email, username) => sent.push({ email, username });
  try {
    const pool = {
      async query(sql, params) {
        assert.match(sql, /email_notifications = true/);
        assert.match(sql, /email_verified_at IS NOT NULL/);
        assert.deepEqual(params, ["new-user"]);
        return { rows: [{ email: "opted@example.com" }] };
      },
    };
    assert.equal(await notifyNewPlayer(pool, { id: "new-user", username: "novo" }), 0);
    assert.deepEqual(sent, [{ email: "opted@example.com", username: "novo" }]);
  } finally {
    emailService.newPlayer = original;
  }
});
