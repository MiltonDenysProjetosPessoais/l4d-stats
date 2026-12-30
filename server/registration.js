import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { codeDigest, codeMatches, emailService, verificationCode } from "./email.js";

export async function beginRegistration(pool, secret, { username, email, password, notifications }) {
  const id = randomUUID();
  const code = verificationCode();
  const passwordHash = await bcrypt.hash(password, 12);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM auth_pending_registrations WHERE expires_at <= NOW()");
    const existing = await client.query(
      `SELECT 1 FROM players WHERE lower(name) = $1
       UNION ALL SELECT 1 FROM auth_users WHERE username = $1 OR lower(email) = $2 LIMIT 1`,
      [username, email],
    );
    if (existing.rowCount) {
      await client.query("ROLLBACK");
      return { status: 409, error: "Nome de usuário ou e-mail indisponível." };
    }
    await client.query(
      `INSERT INTO auth_pending_registrations
       (id, username, email, password_hash, code_digest, email_notifications, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW() + INTERVAL '15 minutes')`,
      [id, username, email, passwordHash, codeDigest(secret, id, code), notifications],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      return { status: 409, error: "Nome ou e-mail indisponível, ou cadastro pendente. Tente novamente após 15 minutos." };
    }
    throw error;
  } finally {
    client.release();
  }

  try {
    await emailService.confirmation(email, code);
  } catch (error) {
    await pool.query("DELETE FROM auth_pending_registrations WHERE id = $1", [id]);
    console.error("Não foi possível enviar o código de confirmação:", error.code || "erro SMTP");
    return { status: 503, error: "Não foi possível enviar o código. Tente novamente mais tarde." };
  }
  return { status: 200, registrationId: id };
}

export async function confirmRegistration(pool, secret, id, code) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `SELECT *, expires_at > NOW() AS active
       FROM auth_pending_registrations WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const pending = result.rows[0];
    if (!pending || !pending.active || pending.attempts >= 8) {
      if (pending) await client.query("DELETE FROM auth_pending_registrations WHERE id = $1", [id]);
      await client.query("COMMIT");
      return { status: 400, error: "Código expirado ou tentativas esgotadas. Faça o cadastro novamente." };
    }
    if (!codeMatches(secret, id, code, pending.code_digest)) {
      await client.query("UPDATE auth_pending_registrations SET attempts = attempts + 1 WHERE id = $1", [id]);
      await client.query("COMMIT");
      return { status: 400, error: "Código incorreto." };
    }

    const user = {
      id: randomUUID(),
      username: pending.username,
      isAdmin: false,
      emailVerified: true,
      emailNotifications: pending.email_notifications,
    };
    await client.query(
      `INSERT INTO auth_users (id, username, password_hash, email, email_verified_at, email_notifications)
       VALUES ($1, $2, $3, $4, NOW(), $5)`,
      [user.id, user.username, pending.password_hash, pending.email, user.emailNotifications],
    );
    await client.query("INSERT INTO players (id, name, created_at) VALUES ($1, $2, NOW())", [user.id, user.username]);
    await client.query("DELETE FROM auth_pending_registrations WHERE id = $1", [id]);
    await client.query("COMMIT");
    return { status: 201, user };
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") return { status: 409, error: "Nome de usuário ou e-mail indisponível." };
    throw error;
  } finally {
    client.release();
  }
}

export async function notifyNewPlayer(pool, user) {
  const recipients = await pool.query(
    `SELECT email FROM auth_users
     WHERE id <> $1 AND email_verified_at IS NOT NULL AND email_notifications = true`,
    [user.id],
  );
  let failures = 0;
  for (const recipient of recipients.rows) {
    try {
      await emailService.newPlayer(recipient.email, user.username);
    } catch (error) {
      failures++;
      console.error("Falha ao enviar aviso de novo jogador:", error.code || "erro SMTP");
    }
  }
  return failures;
}
