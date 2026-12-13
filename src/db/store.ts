/**
 * Local data store: every table lives in memory (Map per table) for synchronous, instant reads,
 * and is persisted to IndexedDB. Each record is written as a compact tuple (column order below,
 * trailing nulls dropped); a transaction's shares and a group's members are nested inside their parent row.
 * Writes are batched into one IndexedDB transaction per committed store transaction.
 */
export type Row = Record<string, any>;

// Stored records are tuples in this column order. APPEND-ONLY: never reorder, rename or remove a column of a shipped
// table, or data already on users' devices would be read into the wrong fields. __tests__/schemaCompat.test.ts enforces this.
export const SCHEMA = {
  people: ['id', 'name', 'phone', 'notes', 'image_uri', 'is_self', 'source_id', 'created_at', 'updated_at'],
  groups: ['id', 'name', 'description', 'category', 'icon', 'color', 'currency', 'archived', 'source_group_id', 'created_at', 'updated_at', 'mem', 'interest', 'round', 'hidden'],
  transactions: ['id', 'group_id', 'kind', 'description', 'notes', 'amount', 'split_mode', 'category', 'payment_method', 'date', 'status', 'source_id', 'created_at', 'updated_at', 'shr', 'fx', 'fee'],
  loans: ['id', 'person_id', 'direction', 'type', 'label', 'amount', 'date', 'due_date', 'description', 'notes', 'payment_method', 'source_id', 'created_at', 'updated_at', 'interest', 'fx'],
  loan_payments: ['id', 'loan_id', 'kind', 'amount', 'date', 'note', 'payment_method', 'created_at', 'fx'],
  attachments: ['id', 'owner_type', 'owner_id', 'uri', 'created_at'],
  audit_log: ['id', 'entity', 'entity_id', 'action', 'snapshot', 'at'],
  import_history: ['id', 'checksum', 'scope', 'source_group_id', 'local_group_id', 'mode', 'summary', 'at'],
  export_history: ['id', 'scope', 'group_id', 'format', 'file_name', 'at'],
  settings: ['key', 'value'],
  // My Spends: your own day-to-day spending, separate from groups and the personal ledger.
  spends: ['id', 'date', 'amount', 'currency', 'category', 'method', 'note', 'fx', 'created_at', 'updated_at'],
  // Currency exchanged on a trip (e.g. ₹50,000 → $600 at the airport): a note for reference, never part of any total.
  exchanges: ['id', 'group_id', 'date', 'from_cur', 'from_amt', 'to_cur', 'to_amt', 'person_id', 'location', 'note', 'created_at', 'updated_at'],
  // Things lent or borrowed (a book, a drill, a watch kept as security for money). direction: out = yours is with them, in = theirs is with you.
  things: ['id', 'person_id', 'direction', 'name', 'qty', 'date', 'due_date', 'returned_on', 'value', 'loan_id', 'note', 'created_at', 'updated_at'],
} as const;
export type TableName = keyof typeof SCHEMA;
const NAMES = Object.keys(SCHEMA) as TableName[];

// Nested rows: group members [person_id, joined_at]; txn shares [personId, paid, owed, input].
const enc = (t: TableName, r: Row): unknown[] => {
  const out = SCHEMA[t].map((c) =>
    c === 'mem' ? r.mem.map((m: Row) => [m.person_id, m.joined_at])
      : c === 'shr' ? r.shr.map((s: Row) => (s.input == null ? [s.personId, s.paid, s.owed] : [s.personId, s.paid, s.owed, s.input]))
        : r[c] ?? null);
  while (out.length && out[out.length - 1] === null) out.pop();
  return out;
};
const dec = (t: TableName, a: unknown[]): Row => {
  const r: Row = {};
  SCHEMA[t].forEach((c, i) => {
    const v: any = a[i] ?? null;
    r[c] = c === 'mem' ? (v ?? []).map((m: any[]) => ({ person_id: m[0], joined_at: m[1] }))
      : c === 'shr' ? (v ?? []).map((s: any[]) => ({ personId: s[0], paid: s[1], owed: s[2], input: s[3] ?? null }))
        : v;
  });
  return r;
};
export const keyOf = (t: TableName, r: Row) => r[SCHEMA[t][0]];
/** Exposed for tests only. */
export const _codec = { enc, dec };

/* ---------------- in-memory tables ---------------- */
const tables = Object.fromEntries(NAMES.map((n) => [n, new Map<any, Row>()])) as Record<TableName, Map<any, Row>>;
let ver = 0;
let auditSeq = 0;
/** Bumped on every write; derived caches compare against it. */
export const version = () => ver;
export const get = <T = Row>(t: TableName, key: any) => tables[t].get(key) as T | undefined;
export const all = <T = Row>(t: TableName) => Array.from(tables[t].values()) as T[];
export const count = (t: TableName) => tables[t].size;
export const nextAuditId = () => ++auditSeq;

/* ---------------- writes, transactions, rollback ---------------- */
// Rows are immutable: always put a new object, never mutate one in place (the undo log keeps old references).
let undo: [TableName, any, Row | undefined][] = [];
let depth = 0;
let dirty = new Map<TableName, Set<any>>();

function touch(t: TableName, key: any, next: Row | undefined) {
  const m = tables[t];
  if (depth) undo.push([t, key, m.get(key)]);
  if (next) m.set(key, next); else m.delete(key);
  if (idb) (dirty.get(t) ?? dirty.set(t, new Set()).get(t)!).add(key);
  ver++;
  if (!depth) schedule();
}
export const put = (t: TableName, r: Row) => touch(t, keyOf(t, r), r);
export const del = (t: TableName, key: any) => { if (tables[t].has(key)) touch(t, key, undefined); };

/** All-or-nothing: on throw, every change made inside fn is undone. Nests (inner failure rolls back only its part). */
export function tx<T>(fn: () => T): T {
  const mark = undo.length;
  depth++;
  try {
    const r = fn();
    depth--;
    if (!depth) { undo = []; schedule(); }
    return r;
  } catch (e) {
    for (let i = undo.length - 1; i >= mark; i--) {
      const [t, key, prev] = undo[i];
      if (prev) tables[t].set(key, prev); else tables[t].delete(key);
    }
    undo.length = mark;
    ver++;
    depth--;
    if (!depth) schedule();
    throw e;
  }
}

/* ---------------- IndexedDB persistence ---------------- */
const DB_NAME = 'splitmoney';
let idb: IDBDatabase | null = null;
let chain: Promise<void> = Promise.resolve();
let scheduled = false;
let onError: (e: unknown) => void = (e) => console.warn(e);
export const onPersistError = (fn: (e: unknown) => void) => (onError = fn);
let channel: BroadcastChannel | null = null;

const req = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const done = (t: IDBTransaction) => new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });

function schedule() {
  if (scheduled || !idb || !dirty.size) return;
  scheduled = true;
  queueMicrotask(() => { scheduled = false; chain = chain.then(flush).catch(onError); });
}

async function flush() {
  if (!idb || !dirty.size) return;
  const batch = dirty;
  dirty = new Map();
  const t = idb.transaction([...batch.keys()], 'readwrite');
  for (const [name, keys] of batch) {
    const os = t.objectStore(name);
    for (const k of keys) { const r = tables[name].get(k); if (r) os.put(enc(name, r), k); else os.delete(k); }
  }
  await done(t);
  channel?.postMessage('changed');
}

/** Resolves once every pending write has reached IndexedDB. */
export const flushed = () => { schedule(); return chain.then(flush); };

/** Load everything from IndexedDB into memory. Call once before the first render. */
export async function openStore() {
  idb = await req(Object.assign(indexedDB.open(DB_NAME, 3) /* 2: + spends, exchanges; 3: + things */, {
    onupgradeneeded: (e: IDBVersionChangeEvent) => {
      const d = (e.target as IDBOpenDBRequest).result;
      for (const n of NAMES) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n);
    },
  }));
  idb.onversionchange = () => idb?.close();
  const t = idb.transaction(NAMES, 'readonly');
  await Promise.all(NAMES.map(async (n) => {
    for (const a of await req(t.objectStore(n).getAll())) { const r = dec(n, a as unknown[]); tables[n].set(keyOf(n, r), r); }
  }));
  auditSeq = Math.max(0, ...tables.audit_log.keys());
  ver++;
  // Another tab changed the data: reload so this tab never writes over newer records.
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(DB_NAME);
    channel.onmessage = () => location.reload();
  }
  // Ask the browser not to evict our data under storage pressure (important on iOS).
  navigator.storage?.persist?.().catch(() => {});
}

/** Approximate on-disk size of the database, from the compact tuples actually stored. */
export const encodedBytes = () =>
  NAMES.reduce((a, n) => { let b = 0; for (const r of tables[n].values()) b += JSON.stringify(enc(n, r)).length; return a + b; }, 0);

/** Tests: empty, memory-only store. */
export function resetStore() {
  for (const n of NAMES) tables[n].clear();
  undo = []; depth = 0; dirty = new Map(); auditSeq = 0; idb = null; ver++;
}
