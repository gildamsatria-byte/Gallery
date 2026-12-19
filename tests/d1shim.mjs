// Tiruan kecil API Cloudflare D1 di atas node:sqlite, untuk uji lokal.
import { DatabaseSync } from 'node:sqlite';

const conv = (v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : ArrayBuffer.isView(v) ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength) : typeof v === 'boolean' ? (v ? 1 : 0) : v === undefined ? null : v);
const out = (row) => {
  if (!row) return row;
  const o = {};
  for (const [k, v] of Object.entries(row)) o[k] = v instanceof Uint8Array ? Array.from(v) : v; // D1 mengembalikan BLOB sebagai array angka
  return o;
};

export function makeD1() {
  const db = new DatabaseSync(':memory:');
  class Stmt {
    constructor(sql, args = []) { this.sql = sql; this.args = args; }
    bind(...a) { return new Stmt(this.sql, a.map(conv)); }
    async first(col) { const r = out(db.prepare(this.sql).get(...this.args)); return r == null ? null : col ? r[col] : r; }
    async all() { return { results: db.prepare(this.sql).all(...this.args).map(out), success: true }; }
    async run() { const r = db.prepare(this.sql).run(...this.args); return { success: true, meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }; }
    _runSync() { const st = db.prepare(this.sql); return /^\s*select/i.test(this.sql) ? { results: st.all(...this.args) } : st.run(...this.args); }
  }
  return {
    raw: db,
    prepare: (sql) => new Stmt(sql),
    async batch(stmts) {
      db.exec('BEGIN');
      try { const r = stmts.map((s) => s._runSync()); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
