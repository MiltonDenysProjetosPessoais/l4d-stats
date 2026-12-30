import { Buffer } from "node:buffer";
import process from "node:process";
import express from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import sharp from "sharp";
import { pool } from "./db.js";
import { PostgresRateLimitStore } from "./rate-limit-store.js";
import { deletePlayer } from "./delete-player.js";
import { renamePlayer } from "./rename-player.js";
import { validEmail } from "./email.js";
import { beginRegistration, confirmRegistration, notifyNewPlayer } from "./registration.js";

const secret = process.env.SESSION_SECRET;
if (!secret || secret.length < 32) throw new Error("SESSION_SECRET deve ter pelo menos 32 caracteres.");
const production = process.env.NODE_ENV === "production";
if (production && !process.env.APP_ORIGIN) throw new Error("APP_ORIGIN não configurada.");
const origins = new Set(
  production
    ? [process.env.APP_ORIGIN]
    : ["http://localhost:5173", "http://127.0.0.1:5173", process.env.APP_ORIGIN].filter(Boolean),
);
const cookieName = production ? "__Host-l4d.sid" : "l4d.sid";
const app = express();
if (process.env.VERCEL) app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));
app.use((req, res, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method) && !origins.has(req.get("origin"))) {
    return res.status(403).json({ error: "Origem não autorizada." });
  }
  next();
});

const PgSession = connectPgSimple(session);
app.use(session({
  name: cookieName,
  secret,
  store: new PgSession({ pool, tableName: "auth_sessions", pruneSessionInterval: false }),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, secure: production, sameSite: "lax", path: "/", maxAge: 7 * 86400000 },
}));

const dummyHash = bcrypt.hashSync("senha-inexistente-aleatoria", 12);
passport.use(new LocalStrategy(async (username, password, done) => {
  try {
    const result = await pool.query(
      "SELECT id, username, password_hash, is_admin, email_verified_at FROM auth_users WHERE username = $1",
      [typeof username === "string" ? username.toLowerCase() : ""],
    );
    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user?.password_hash || dummyHash);
    if (!user || !valid) return done(null, false);
    return done(null, {
      id: user.id,
      username: user.username,
      isAdmin: user.is_admin,
      emailVerified: Boolean(user.email_verified_at),
    });
  } catch (error) {
    return done(error);
  }
}));
passport.serializeUser((user, done) => done(null, user.id));
passport.deserializeUser(async (id, done) => {
  try {
    const result = await pool.query(
      "SELECT id, username, is_admin, email_verified_at FROM auth_users WHERE id = $1",
      [id],
    );
    const user = result.rows[0];
    done(null, user ? {
      id: user.id,
      username: user.username,
      isAdmin: user.is_admin,
      emailVerified: Boolean(user.email_verified_at),
    } : false);
  } catch (error) {
    done(error);
  }
});
app.use(passport.initialize());
app.use(passport.session());

const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new PostgresRateLimitStore("auth-ip", secret),
  message: { error: "Muitas tentativas. Tente novamente mais tarde." },
});
const usernameLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new PostgresRateLimitStore("auth-username", secret),
  keyGenerator: (req) => String(req.body?.username || "").toLowerCase().slice(0, 100),
  message: { error: "Muitas tentativas para este usuário. Tente novamente mais tarde." },
});
const commentLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new PostgresRateLimitStore("comment-ip", secret),
  message: { error: "Muitos comentários. Tente novamente mais tarde." },
});
const reportLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new PostgresRateLimitStore("report-ip", secret),
  message: { error: "Muitas ações. Tente novamente mais tarde." },
});
const avatarLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: new PostgresRateLimitStore("avatar-ip", secret),
  message: { error: "Muitas alterações de foto. Tente novamente mais tarde." },
});

function passwordValid(password) {
  return typeof password === "string" && password.length >= 6 && Buffer.byteLength(password, "utf8") <= 72;
}

function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "Faça login para continuar." });
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user?.isAdmin) return res.status(403).json({ error: "Acesso restrito ao administrador." });
  next();
}

function validAccountId(id) {
  return typeof id === "string" && id.length > 0 && id.length <= 100 && !id.includes("\0");
}

function logIn(req, user) {
  return new Promise((resolve, reject) => req.logIn(user, (error) => error ? reject(error) : resolve()));
}

function validCommentId(value) {
  return typeof value === "string" && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
}

app.get("/api/auth", (req, res) => res.json({ user: req.user || null }));

app.post("/api/auth", authLimit, async (req, res, next) => {
  const action = req.query.action;
  if (action === "register") {
    const username = typeof req.body?.username === "string" ? req.body.username.trim().toLowerCase() : "";
    if (!/^[a-z0-9_]{2,32}$/.test(username)) {
      return res.status(400).json({ error: "Use de 2 a 32 letras, números ou sublinhados no usuário." });
    }
    if (!passwordValid(req.body?.password)) {
      return res.status(400).json({ error: "A senha deve ter pelo menos 6 caracteres e no máximo 72 bytes." });
    }
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!validEmail(email)) return res.status(400).json({ error: "Informe um e-mail válido." });
    const { status, ...result } = await beginRegistration(pool, secret, {
      username, email, password: req.body.password,
    });
    return res.status(status).json(result);
  }

  if (action === "verify-email") {
    const id = typeof req.body?.registrationId === "string" ? req.body.registrationId : "";
    const code = typeof req.body?.code === "string" ? req.body.code : "";
    if (!/^[0-9a-f-]{36}$/.test(id) || !/^\d{8}$/.test(code)) {
      return res.status(400).json({ error: "Informe o código de 8 dígitos recebido por e-mail." });
    }
    const { status, ...result } = await confirmRegistration(pool, secret, id, code);
    if (status !== 201) return res.status(status).json(result);
    await logIn(req, result.user);
    let warning;
    try {
      const failures = await notifyNewPlayer(pool, result.user);
      if (failures) warning = "Conta criada, mas alguns avisos não puderam ser enviados.";
    } catch (error) {
      console.error("Não foi possível enviar os avisos de novo jogador:", error.code || "erro");
      warning = "Conta criada, mas os avisos não puderam ser enviados.";
    }
    return res.status(201).json({ user: result.user, ...(warning && { warning }) });
  }

  if (action === "login") {
    return usernameLimit(req, res, (error) => {
      if (error) return next(error);
      if (typeof req.body?.username !== "string" || !passwordValid(req.body?.password)) {
        return res.status(401).json({ error: "Usuário ou senha inválidos." });
      }
      return passport.authenticate("local", (authError, user) => {
        if (authError) return next(authError);
        if (!user) return res.status(401).json({ error: "Usuário ou senha inválidos." });
        logIn(req, user).then(() => res.json({ user })).catch(next);
      })(req, res, next);
    });
  }

  if (action === "logout") {
    return req.session.destroy((error) => {
      if (error) return next(error);
      res.clearCookie(cookieName, { path: "/", httpOnly: true, secure: production, sameSite: "lax" });
      return res.json({ message: "Sessão encerrada." });
    });
  }

  if (action === "reset-password") {
    if (!req.user?.isAdmin) return res.status(403).json({ error: "Acesso restrito ao administrador." });
    const username = typeof req.body?.username === "string" ? req.body.username.trim().toLowerCase() : "";
    if (!username || !passwordValid(req.body?.password)) {
      return res.status(400).json({ error: "Informe o usuário e uma senha válida." });
    }
    const hash = await bcrypt.hash(req.body.password, 12);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        "UPDATE auth_users SET password_hash = $1 WHERE username = $2 RETURNING id",
        [hash, username],
      );
      if (!result.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Usuário não encontrado." });
      }
      await client.query("DELETE FROM auth_sessions WHERE sess::jsonb #>> '{passport,user}' = $1", [result.rows[0].id]);
      await client.query("COMMIT");
      return res.json({ message: "Senha redefinida e sessões encerradas." });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  return res.status(400).json({ error: "Ação inválida." });
});

app.get("/api/comments", async (req, res) => {
  const before = req.query.before;
  if (before !== undefined && !validCommentId(before)) {
    return res.status(400).json({ error: "Página de comentários inválida." });
  }
  const result = await pool.query(
    `SELECT c.id::text, c.content, c.created_at AS "createdAt",
       CASE WHEN u.id IS NULL THEN 'Conta excluída'
            WHEN u.is_admin THEN 'Administrador' ELSE u.username END AS author
     FROM comments c LEFT JOIN auth_users u ON u.id = c.author_id
     WHERE ($1::bigint IS NULL OR c.id < $1::bigint)
     ORDER BY c.id DESC LIMIT 51`,
    [before ?? null],
  );
  return res.json({ comments: result.rows.slice(0, 50), hasMore: result.rows.length > 50 });
});

app.post("/api/comments", requireUser, commentLimit, async (req, res) => {
  const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
  if (!content || content.length > 1000 || content.includes("\0")) {
    return res.status(400).json({ error: "Escreva um comentário com até 1000 caracteres." });
  }
  const result = await pool.query(
    `INSERT INTO comments (author_id, content) VALUES ($1, $2)
     RETURNING id::text, content, created_at AS "createdAt"`,
    [req.user.id, content],
  );
  return res.status(201).json({
    ...result.rows[0],
    author: req.user.isAdmin ? "Administrador" : req.user.username,
  });
});

app.delete("/api/comments", requireUser, requireAdmin, async (req, res) => {
  const id = req.body?.id;
  if (!validCommentId(id)) return res.status(400).json({ error: "Comentário inválido." });
  const result = await pool.query("DELETE FROM comments WHERE id = $1::bigint RETURNING id", [id]);
  if (!result.rowCount) return res.status(404).json({ error: "Comentário não encontrado." });
  return res.json({ message: "Comentário excluído." });
});

app.get("/api/reports", async (req, res) => {
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const before = req.query.before;
  if (search.length > 80 || search.includes("\0") || (before !== undefined && !validCommentId(before))) {
    return res.status(400).json({ error: "Busca ou página inválida." });
  }
  const result = await pool.query(
    `SELECT r.id::text, r.player_name AS "playerName", r.steam_id AS "steamId",
       r.description, r.created_at AS "createdAt",
       COUNT(v.voter_id) FILTER (WHERE v.choice = 'support')::int AS supports,
       COUNT(v.voter_id) FILTER (WHERE v.choice = 'contest')::int AS contests,
       MAX(v.choice) FILTER (WHERE v.voter_id = $3) AS "myVote"
     FROM community_reports r LEFT JOIN community_report_votes v ON v.report_id = r.id
     WHERE ($1::text = '' OR position(lower($1) in lower(r.player_name)) > 0 OR position($1 in r.steam_id) > 0)
       AND ($2::bigint IS NULL OR r.id < $2::bigint)
     GROUP BY r.id ORDER BY r.id DESC LIMIT 51`,
    [search, before ?? null, req.user?.id ?? null],
  );
  return res.json({ reports: result.rows.slice(0, 50), hasMore: result.rows.length > 50 });
});

app.post("/api/reports", requireUser, reportLimit, async (req, res) => {
  const playerName = typeof req.body?.playerName === "string" ? req.body.playerName.trim() : "";
  const steamId = typeof req.body?.steamId === "string" ? req.body.steamId.trim() : "";
  const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
  if (!playerName || playerName.length > 80 || playerName.includes("\0") ||
      !/^\d{17}$/.test(steamId) || !description || description.length > 1000 || description.includes("\0")) {
    return res.status(400).json({ error: "Informe nome, SteamID64 de 17 dígitos e descrição de até 1000 caracteres." });
  }
  try {
    const result = await pool.query(
      `INSERT INTO community_reports (player_name, steam_id, description, author_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id::text, player_name AS "playerName", steam_id AS "steamId", description, created_at AS "createdAt"`,
      [playerName, steamId, description, req.user.id],
    );
    return res.status(201).json({ ...result.rows[0], supports: 0, contests: 0, myVote: null });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "Já existe um relato para este Steam ID. Busque o relato existente para votar." });
    throw error;
  }
});

app.patch("/api/reports", requireUser, reportLimit, async (req, res) => {
  const { id, choice } = req.body || {};
  if (!validCommentId(id) || !["support", "contest"].includes(choice)) {
    return res.status(400).json({ error: "Relato ou voto inválido." });
  }
  const result = await pool.query(
    `INSERT INTO community_report_votes (report_id, voter_id, choice)
     SELECT id, $2, $3 FROM community_reports WHERE id = $1::bigint
     ON CONFLICT (report_id, voter_id) DO NOTHING RETURNING choice`,
    [id, req.user.id, choice],
  );
  if (!result.rowCount) {
    const exists = await pool.query("SELECT 1 FROM community_reports WHERE id = $1::bigint", [id]);
    return exists.rowCount
      ? res.status(409).json({ error: "Você já votou neste relato." })
      : res.status(404).json({ error: "Relato não encontrado." });
  }
  return res.status(201).json({ choice });
});

app.delete("/api/reports", requireUser, requireAdmin, async (req, res) => {
  const id = req.body?.id;
  if (!validCommentId(id)) return res.status(400).json({ error: "Relato inválido." });
  const result = await pool.query("DELETE FROM community_reports WHERE id = $1::bigint RETURNING id", [id]);
  if (!result.rowCount) return res.status(404).json({ error: "Relato não encontrado." });
  return res.json({ message: "Relato excluído." });
});

app.get("/api/avatar", async (req, res) => {
  const id = typeof req.query.id === "string" ? req.query.id : "";
  if (!validAccountId(id)) return res.status(400).json({ error: "Jogador inválido." });
  const result = await pool.query(
    `SELECT avatar_data FROM auth_users
     WHERE id = $1 AND avatar_data IS NOT NULL
       AND (id = $2 OR (is_admin = false AND EXISTS (SELECT 1 FROM players WHERE players.id = auth_users.id)))`,
    [id, req.user?.id ?? null],
  );
  if (!result.rowCount) return res.status(404).json({ error: "Foto não encontrada." });
  res.set({ "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
  return res.send(result.rows[0].avatar_data);
});

app.post("/api/avatar", requireUser, (req, res, next) => {
  const id = req.query.id === undefined ? req.user.id : req.query.id;
  if (!validAccountId(id)) return res.status(400).json({ error: "Conta inválida." });
  if (id !== req.user.id && !req.user.isAdmin) return res.status(403).json({ error: "Acesso restrito ao administrador." });
  res.locals.avatarTargetId = id;
  next();
}, avatarLimit, express.raw({
  type: "application/octet-stream",
  limit: "3mb",
  inflate: false,
}), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) {
    return res.status(400).json({ error: "Envie uma imagem JPG, PNG ou WebP de até 3 MB." });
  }
  if (req.body.length > 3 * 1024 * 1024) return res.status(413).json({ error: "A imagem deve ter no máximo 3 MB." });
  let avatar;
  try {
    const image = sharp(req.body, { limitInputPixels: 40000000, failOn: "warning" });
    const metadata = await image.metadata();
    if (!["jpeg", "png", "webp"].includes(metadata.format)) {
      return res.status(400).json({ error: "O arquivo não corresponde a uma imagem JPG, PNG ou WebP válida." });
    }
    avatar = await image.rotate().resize(256, 256, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
  } catch {
    return res.status(400).json({ error: "Imagem inválida ou grande demais para processar." });
  }
  const result = await pool.query("UPDATE auth_users SET avatar_data = $1 WHERE id = $2 RETURNING id", [avatar, res.locals.avatarTargetId]);
  if (!result.rowCount) return res.status(404).json({ error: "Conta não encontrada." });
  return res.json({ message: "Foto atualizada.", hasAvatar: true });
});

app.delete("/api/avatar", requireUser, avatarLimit, async (req, res) => {
  const id = req.body?.id === undefined ? req.user.id : req.body.id;
  if (!validAccountId(id)) return res.status(400).json({ error: "Conta inválida." });
  if (id !== req.user.id && !req.user.isAdmin) return res.status(403).json({ error: "Acesso restrito ao administrador." });
  const result = await pool.query("UPDATE auth_users SET avatar_data = NULL WHERE id = $1 RETURNING id", [id]);
  if (!result.rowCount) return res.status(404).json({ error: "Conta não encontrada." });
  return res.json({ message: "Foto removida.", hasAvatar: false });
});

app.get("/api/player", async (_req, res) => {
  const result = await pool.query(
    `SELECT players.id, players.name, players.created_at
     FROM players JOIN auth_users ON auth_users.id = players.id
     WHERE auth_users.is_admin = false
     ORDER BY players.name ASC`,
  );
  res.json(result.rows.map((row) => ({ id: row.id, name: row.name, registeredAt: row.created_at })));
});
app.post("/api/player", requireUser, requireAdmin, (_req, res) => {
  res.status(405).json({ error: "Jogadores são criados pelo cadastro de conta." });
});
app.patch("/api/player", requireUser, requireAdmin, async (req, res) => {
  const id = typeof req.body?.id === "string" ? req.body.id.trim() : "";
  const username = typeof req.body?.username === "string" ? req.body.username.trim().toLowerCase() : "";
  if (!id || !/^[a-z0-9_]{2,32}$/.test(username)) {
    return res.status(400).json({ error: "Informe o jogador e um nome com 2 a 32 letras, números ou _." });
  }
  const { status, ...result } = await renamePlayer(pool, id, username);
  return res.status(status).json(result);
});
app.delete("/api/player", requireUser, requireAdmin, async (req, res) => {
  if (typeof req.query.votesOf === "string" && req.query.votesOf.trim()) {
    const result = await pool.query("DELETE FROM votes WHERE player = $1", [req.query.votesOf.trim()]);
    return res.json({ message: "Votos removidos.", deleted: result.rowCount });
  }
  const id = typeof req.body?.id === "string" ? req.body.id.trim() : "";
  if (!id) return res.status(400).json({ error: "Identificador do jogador é obrigatório." });
  const { status, ...result } = await deletePlayer(pool, req.user.id, id);
  return res.status(status).json(result);
});

app.get("/api/vote", async (req, res) => {
  const filter = typeof req.query.player === "string" ? req.query.player : null;
  const result = await pool.query(
    `SELECT votes.* FROM votes
     WHERE ($1::text IS NULL OR votes.player = $1)
       AND NOT EXISTS (
         SELECT 1 FROM auth_users
         LEFT JOIN players ON players.id = auth_users.id
         WHERE auth_users.is_admin = true
           AND (auth_users.id = votes.voter OR players.name = votes.player)
       )`,
    [filter],
  );
  res.json(result.rows);
});
app.post("/api/vote", requireUser, async (req, res) => {
  if (req.user.isAdmin) return res.status(403).json({ error: "Administradores não podem votar." });
  const { player, mira, cover, comunicacao, infectado, nocao } = req.body || {};
  const scores = [mira, cover, comunicacao, infectado, nocao];
  if (typeof player !== "string" || !scores.every((value) => Number.isInteger(value) && value >= 0 && value <= 5)) {
    return res.status(400).json({ error: "Jogador ou notas inválidas." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))", [req.user.id, player]);
    const target = await client.query(
      "SELECT players.id FROM players JOIN auth_users ON auth_users.id = players.id WHERE players.name = $1 AND auth_users.is_admin = false",
      [player],
    );
    if (!target.rowCount || target.rows[0].id === req.user.id) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Jogador inválido ou é o seu próprio perfil." });
    }
    const lockedUsers = await client.query(
      "SELECT id, username, is_admin FROM auth_users WHERE id = ANY($1::text[]) ORDER BY id FOR UPDATE",
      [[req.user.id, target.rows[0].id]],
    );
    if (lockedUsers.rowCount !== 2 || lockedUsers.rows.some((user) => user.is_admin)) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Conta ou jogador não está disponível para votação." });
    }
    const currentTarget = await client.query("SELECT 1 FROM players WHERE id = $1 AND name = $2", [target.rows[0].id, player]);
    if (!currentTarget.rowCount) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "O jogador foi alterado. Atualize a página e tente novamente." });
    }
    const exists = await client.query("SELECT 1 FROM votes WHERE voter = $1 AND player = $2", [req.user.id, player]);
    if (exists.rowCount) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Você já votou neste jogador." });
    }
    await client.query(
      `INSERT INTO votes (voter, voter_name, player, mira, cover, comunicacao, infectado, nocao, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
      [req.user.id, lockedUsers.rows.find((user) => user.id === req.user.id).username, player, ...scores],
    );
    await client.query("COMMIT");
    return res.json({ message: "Voto salvo!" });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});
app.delete("/api/vote", requireUser, requireAdmin, async (req, res) => {
  const { voter, player } = req.body || {};
  if ((voter && !player) || (!voter && player)) {
    return res.status(400).json({ error: "Informe votante e jogador juntos." });
  }
  if (voter && player) {
    const result = await pool.query("DELETE FROM votes WHERE voter = $1 AND player = $2", [voter, player]);
    return res.json({ message: "Voto removido.", deleted: result.rowCount });
  }
  const result = await pool.query("DELETE FROM votes");
  return res.json({ message: "Todos os votos apagados.", deleted: result.rowCount });
});
app.use((error, req, res, next) => {
  if (req.path === "/api/avatar" && error.type === "entity.too.large") return res.status(413).json({ error: "A imagem deve ter no máximo 3 MB." });
  console.error("Erro na API:", error);
  if (res.headersSent) return next(error);
  return res.status(500).json({ error: "Erro interno. Tente novamente." });
});

export default app;
