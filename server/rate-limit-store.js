import { createHmac } from "node:crypto";
import { pool } from "./db.js";

export class PostgresRateLimitStore {
  constructor(prefix, secret) {
    this.prefix = prefix;
    this.secret = secret;
  }

  init(options) {
    this.windowMs = options.windowMs;
  }

  key(key) {
    return createHmac("sha256", this.secret)
      .update(`${this.prefix}:${key}`)
      .digest("hex");
  }

  async increment(key) {
    const result = await pool.query(
      `INSERT INTO auth_rate_limits (key, hits, expires_at)
       VALUES ($1, 1, NOW() + $2 * INTERVAL '1 millisecond')
       ON CONFLICT (key) DO UPDATE SET
         hits = CASE WHEN auth_rate_limits.expires_at <= NOW()
           THEN 1 ELSE auth_rate_limits.hits + 1 END,
         expires_at = CASE WHEN auth_rate_limits.expires_at <= NOW()
           THEN NOW() + $2 * INTERVAL '1 millisecond'
           ELSE auth_rate_limits.expires_at END
       RETURNING hits, expires_at`,
      [this.key(key), this.windowMs],
    );
    return { totalHits: result.rows[0].hits, resetTime: result.rows[0].expires_at };
  }

  async decrement(key) {
    await pool.query(
      "UPDATE auth_rate_limits SET hits = GREATEST(hits - 1, 0) WHERE key = $1",
      [this.key(key)],
    );
  }

  async resetKey(key) {
    await pool.query("DELETE FROM auth_rate_limits WHERE key = $1", [this.key(key)]);
  }
}
