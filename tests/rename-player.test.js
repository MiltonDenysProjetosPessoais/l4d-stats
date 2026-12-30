import { strict as assert } from "node:assert";
import test from "node:test";
import { renamePlayer } from "../server/rename-player.js";

function fakePool({ missingUser = false, missingPlayer = false, duplicate = false, error } = {}) {
  const calls = [];
  let released = false;
  const client = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (error && sql.startsWith("UPDATE auth_users")) throw error;
      if (sql.startsWith("SELECT id, username")) return missingUser ? { rowCount: 0 } : { rowCount: 1, rows: [{ id: "p1", username: "antigo" }] };
      if (sql.startsWith("SELECT name")) return missingPlayer ? { rowCount: 0 } : { rowCount: 1, rows: [{ name: "antigo" }] };
      if (sql.startsWith("SELECT 1 FROM players")) return { rowCount: duplicate ? 1 : 0 };
      return { rowCount: 1 };
    },
    release() { released = true; },
  };
  return { calls, connect: async () => client, isReleased: () => released };
}

test("renomeia conta, jogador e votos na mesma transação", async () => {
  const pool = fakePool();
  const result = await renamePlayer(pool, "p1", "novo");
  assert.deepEqual(result.player, { id: "p1", name: "novo" });
  assert.equal(result.status, 200);
  assert.deepEqual(pool.calls.filter((call) => call.sql.startsWith("UPDATE")).map((call) => call.params), [
    ["novo", "p1"], ["novo", "p1"], ["novo", "antigo"], ["novo", "p1"],
  ]);
  assert.equal(pool.calls.at(-1).sql, "COMMIT");
  assert.equal(pool.isReleased(), true);
});

test("reverte quando conta, jogador ou nome disponível não existem", async () => {
  for (const [options, status] of [[{ missingUser: true }, 404], [{ missingPlayer: true }, 409], [{ duplicate: true }, 409]]) {
    const pool = fakePool(options);
    const result = await renamePlayer(pool, "p1", "novo");
    assert.equal(result.status, status);
    assert.equal(pool.calls.at(-1).sql, "ROLLBACK");
    assert.equal(pool.calls.some((call) => call.sql.startsWith("UPDATE")), false);
    assert.equal(pool.isReleased(), true);
  }
});

test("reverte e informa conflito quando outro cadastro ocupa o nome", async () => {
  const pool = fakePool({ error: Object.assign(new Error("duplicate"), { code: "23505" }) });
  assert.equal((await renamePlayer(pool, "p1", "novo")).status, 409);
  assert.equal(pool.calls.at(-1).sql, "ROLLBACK");
  assert.equal(pool.isReleased(), true);
});

test("reverte e propaga falhas inesperadas", async () => {
  const pool = fakePool({ error: new Error("falha no banco") });
  await assert.rejects(renamePlayer(pool, "p1", "novo"), /falha no banco/);
  assert.equal(pool.calls.at(-1).sql, "ROLLBACK");
  assert.equal(pool.isReleased(), true);
});
