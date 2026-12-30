import { readFile } from "node:fs/promises";
import { loadEnv } from "vite";
import pg from "pg";
import process from "node:process";

const env = loadEnv("development", process.cwd(), "");
if (!env.POSTGRES_URL) throw new Error("POSTGRES_URL não configurada.");

const pool = new pg.Pool({ connectionString: env.POSTGRES_URL });
try {
  const sql = await readFile(new URL("../server/auth-schema.sql", import.meta.url), "utf8");
  await pool.query(sql);
  console.log("Tabelas de autenticação verificadas.");
} finally {
  await pool.end();
}
