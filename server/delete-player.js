export async function deletePlayer(pool, actorId, playerId) {
  if (actorId === playerId) {
    return { status: 400, error: "Você não pode excluir sua própria conta." };
  }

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
    await client.query("DELETE FROM votes WHERE voter = $1 OR player = $2", [playerId, player.rows[0].name]);
    await client.query("DELETE FROM auth_sessions WHERE sess::jsonb #>> '{passport,user}' = $1", [playerId]);
    await client.query("DELETE FROM players WHERE id = $1", [playerId]);
    await client.query("DELETE FROM auth_users WHERE id = $1", [playerId]);
    await client.query("COMMIT");
    return { status: 200, message: "Jogador, conta e votos relacionados excluídos." };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
