import { strict as assert } from "node:assert";
import { createServer } from "node:http";
import process from "node:process";
import test from "node:test";

process.env.POSTGRES_URL = "postgresql://test:test@127.0.0.1:1/test";
process.env.SESSION_SECRET = "test-only-session-secret-at-least-32-characters";
process.env.NODE_ENV = "test";
const { default: app } = await import("../server/app.js");
const { pool } = await import("../server/db.js");

test("exclusão não é permitida sem sessão", async () => {
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/player`, {
      method: "DELETE",
      headers: { Origin: "http://localhost:5173", "Content-Type": "application/json" },
      body: JSON.stringify({ id: "target" }),
    });
    assert.equal(response.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
