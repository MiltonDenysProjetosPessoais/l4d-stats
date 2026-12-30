import { strict as assert } from "node:assert";
import test from "node:test";
import { deletePlayer } from "../server/delete-player.js";

function fakePool({ missingUser = false, missingPlayer = false, failOn } = {}) {
  const calls = [];
  let released = false;
  const client = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (failOn && sql.startsWith(failOn)) throw new Error("database failure");
      if (sql.startsWith("SELECT id, username")) {
        return missingUser ? { rowCount: 0, rows: [] } : { rowCount: 1, rows: [{ id: "target", username: "jogador" }] };
      }
      if (sql.startsWith("SELECT name")) {
        return missingPlayer ? { rowCount: 0, rows: [] } : { rowCount: 1, rows: [{ name: "jogador" }] };
      }
      return { rowCount: 1, rows: [] };
    },
    release() { released = true; },
  };
  return { calls, connect: async () => client, isReleased: () => released };
}

test("exclui conta, jogador, sessões e votos em uma transação", async () => {
  const pool = fakePool();
  const result = await deletePlayer(pool, "admin", "target");
  assert.equal(result.status, 200);
  assert.deepEqual(pool.calls.map((call) => call.sql.split(" ").slice(0, 3).join(" ")), [
    "BEGIN",
    "SELECT id, username",
    "SELECT name FROM",
    "DELETE FROM votes",
    "DELETE FROM auth_sessions",
    "DELETE FROM players",
    "DELETE FROM auth_users",
    "COMMIT",
  ]);
  assert.deepEqual(pool.calls[3].params, ["target", "jogador"]);
  assert.equal(pool.isReleased(), true);
});

test("impede exclusão da própria conta e retorna erro para conta inexistente", async () => {
  const ownPool = fakePool();
  assert.equal((await deletePlayer(ownPool, "admin", "admin")).status, 400);
  assert.equal(ownPool.calls.length, 0);
  const missingPool = fakePool({ missingUser: true });
  assert.equal((await deletePlayer(missingPool, "admin", "missing")).status, 404);
  assert.equal(missingPool.calls.at(-1).sql, "ROLLBACK");
  assert.equal(missingPool.isReleased(), true);
});

test("reverte a transação quando o jogador está ausente ou há falha", async () => {
  const missingPool = fakePool({ missingPlayer: true });
  assert.equal((await deletePlayer(missingPool, "admin", "target")).status, 409);
  assert.equal(missingPool.calls.at(-1).sql, "ROLLBACK");

  const failedPool = fakePool({ failOn: "DELETE FROM players" });
  await assert.rejects(deletePlayer(failedPool, "admin", "target"), /database failure/);
  assert.equal(failedPool.calls.at(-1).sql, "ROLLBACK");
  assert.equal(failedPool.isReleased(), true);
});
