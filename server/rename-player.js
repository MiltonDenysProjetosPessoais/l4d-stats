export async function renamePlayer(pool, playerId, username) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const user = await client.query(
      "SELECT id, username FROM auth_users WHERE id = $1 FOR UPDATE",
      [playerId],
    );
    if (!user.rowCount) {
      await client.query("ROLLBACK");
      return { status: 404, error: "Conta não encontrada." };
    }
    const player = await client.query("SELECT name FROM players WHERE id = $1", [playerId]);
    if (!player.rowCount) {
      await client.query("ROLLBACK");
      return { status: 409, error: "A conta não possui um jogador associado." };
    }
    const existing = await client.query(
      `SELECT 1 FROM players WHERE lower(name) = $1 AND id <> $2
       UNION ALL SELECT 1 FROM auth_users WHERE username = $1 AND id <> $2
       UNION ALL SELECT 1 FROM auth_pending_registrations WHERE username = $1 AND expires_at > NOW()
       LIMIT 1`,
      [username, playerId],
    );
    if (existing.rowCount) {
      await client.query("ROLLBACK");
      return { status: 409, error: "Nome de usuário indisponível." };
    }
    await client.query("UPDATE auth_users SET username = $1 WHERE id = $2", [username, playerId]);
    await client.query("UPDATE players SET name = $1 WHERE id = $2", [username, playerId]);
    await client.query("UPDATE votes SET player = $1 WHERE player = $2", [username, player.rows[0].name]);
    await client.query("UPDATE votes SET voter_name = $1 WHERE voter = $2", [username, playerId]);
    await client.query("COMMIT");
    return { status: 200, player: { id: playerId, name: username }, message: "Nome de usuário atualizado." };
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") return { status: 409, error: "Nome de usuário indisponível." };
    throw error;
  } finally {
    client.release();
  }
}
