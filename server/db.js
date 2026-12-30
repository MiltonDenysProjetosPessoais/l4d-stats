import pg from "pg";
import process from "node:process";

if (!process.env.POSTGRES_URL) {
  throw new Error("POSTGRES_URL não configurada.");
}

export const pool = new pg.Pool({ connectionString: process.env.POSTGRES_URL });
