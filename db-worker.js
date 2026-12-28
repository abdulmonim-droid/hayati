// عامل قاعدة البيانات: ينفّذ أوامر WebWorkerSQLiteDriver (androidx.sqlite:sqlite-web) على SQLite الرسمية.
// التخزين: opfs-sahpool، لأنه ما يحتاج هيدرات COOP/COEP، فيشتغل على استضافة ثابتة مثل GitHub Pages.
import { t as init } from "./sqlite/sqlite3.mjs";

let sqlite = null;
let poolPromise = null;

async function pool() {
  sqlite = await init();
  const p = await sqlite.installOpfsSAHPoolVfs({ name: "hayati", directory: ".hayati-db", initialCapacity: 8 });
  return p;
}

const dbs = new Map();
const statements = new Map();
let next = 1;

// بناء الويب لـ SQLite بيه FTS5 بس. فهرس البحث (FTS3) مشتق، فالويب يخليه جدول عادي ويبحث بالذاكرة.
function adapt(sql) {
  const m = /^\s*CREATE VIRTUAL TABLE IF NOT EXISTS (`[^`]+`) USING FTS[34]\((.*)\)\s*$/is.exec(sql);
  if (!m) return sql;
  const columns = m[2].split(",").map((c) => c.trim()).filter((c) => !/^\w+\s*=/.test(c));
  return `CREATE TABLE IF NOT EXISTS ${m[1]} (${columns.join(", ")})`;
}

// بعد كل ترقية Room يفحص خيارات FTS من sqlite_master، والجدول العادي ما بيه، فنرجعها مثل ما هي بـ SearchIndexEntity.
const describe = (value) =>
  typeof value === "string" && value.startsWith("CREATE TABLE `search_index`") ? value.replace(/\)\s*$/, ", tokenize=unicode61)") : value;

const commands = {
  async open({ fileName }) {
    poolPromise ??= pool();
    const p = await poolPromise;
    const db = new p.OpfsSAHPoolDb("/" + fileName.replace(/^\/+/, ""));
    const id = next++;
    dbs.set(id, db);
    return { databaseId: id };
  },
  prepare({ databaseId, sql }) {
    const db = dbs.get(databaseId);
    const statement = db.prepare(adapt(sql));
    const id = next++;
    statements.set(id, { statement, databaseId, schema: /\bsqlite_master\b/i.test(sql) });
    return { statementId: id, parameterCount: statement.parameterCount, columnNames: statement.columnCount ? statement.getColumnNames([]) : [] };
  },
  step({ statementId, bindings }) {
    const { statement, schema } = statements.get(statementId);
    statement.reset(true);
    for (let i = 0; i < bindings.length; i++) {
      const value = bindings[i];
      if (value === null || value === undefined) statement.bind(i + 1, null);
      else if (value instanceof Uint8Array) statement.bindAsBlob(i + 1, value);
      else statement.bind(i + 1, value);
    }
    const rows = [];
    let columnTypes = [];
    try {
      while (statement.step()) {
        const row = statement.get([]).map((v) => (typeof v === "bigint" ? Number(v) : v));
        if (!rows.length) columnTypes = row.map((_, i) => sqlite.capi.sqlite3_column_type(statement.pointer, i));
        rows.push(schema ? row.map(describe) : row);
      }
    } finally {
      statement.reset();
    }
    return { rows, columnTypes };
  },
  close({ statementId, databaseId }) {
    if (statementId != null) {
      statements.get(statementId)?.statement.finalize();
      statements.delete(statementId);
    }
    if (databaseId != null) {
      for (const [id, s] of statements) if (s.databaseId === databaseId) { s.statement.finalize(); statements.delete(id); }
      dbs.get(databaseId)?.close();
      dbs.delete(databaseId);
    }
    return null;
  },
};

// الأوامر بالتتابع: كل أمر ينتظر اللي قبله.
let queue = Promise.resolve();
onmessage = ({ data: message }) => {
  queue = queue.then(async () => {
    try {
      const result = await commands[message.data.cmd](message.data);
      if (message.data.cmd !== "close") postMessage({ id: message.id, data: result });
    } catch (e) {
      postMessage({ id: message.id, error: String(e?.message ?? e) });
    }
  });
};
