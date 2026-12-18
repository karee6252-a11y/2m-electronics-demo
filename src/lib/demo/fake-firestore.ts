/**
 * DEMO ONLY — an in-memory stand-in for the parts of the Firestore Admin API
 * this app uses. The real route handlers run unchanged on top of it, so the
 * demo behaves like the production system but stores nothing anywhere.
 */

type Data = Record<string, unknown>;

/* ------------------------------ Timestamp ------------------------------ */

export class Timestamp {
  constructor(readonly ms: number) {}
  static now() { return new Timestamp(Date.now()); }
  static fromDate(d: Date) { return new Timestamp(d.getTime()); }
  static fromMillis(ms: number) { return new Timestamp(ms); }
  toDate() { return new Date(this.ms); }
  toMillis() { return this.ms; }
  get seconds() { return Math.floor(this.ms / 1000); }
  get nanoseconds() { return (this.ms % 1000) * 1e6; }
  isEqual(o: Timestamp) { return o instanceof Timestamp && o.ms === this.ms; }
  valueOf() { return String(this.ms).padStart(16, "0"); }
}

/* ------------------------------ FieldValue ----------------------------- */

class Sentinel {
  constructor(readonly kind: "serverTimestamp" | "increment" | "delete" | "arrayUnion" | "arrayRemove", readonly arg?: unknown) {}
}

export const FieldValue = {
  serverTimestamp: () => new Sentinel("serverTimestamp"),
  increment: (n: number) => new Sentinel("increment", n),
  delete: () => new Sentinel("delete"),
  arrayUnion: (...items: unknown[]) => new Sentinel("arrayUnion", items),
  arrayRemove: (...items: unknown[]) => new Sentinel("arrayRemove", items),
};

export class FieldPath {
  static documentId() { return "__name__"; }
}

/* -------------------------------- store -------------------------------- */

const store = new Map<string, Data>(); // full doc path -> data
let autoId = 0;
function newId() {
  autoId += 1;
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let s = "";
  let n = autoId * 7919 + 104729;
  for (let i = 0; i < 20; i++) { s += chars[n % chars.length]; n = Math.floor(n / chars.length) + i * 31 + autoId; }
  return s;
}

function clone<T>(v: T): T {
  if (v instanceof Timestamp) return new Timestamp(v.ms) as T;
  if (v instanceof Date) return new Timestamp(v.getTime()) as T;
  if (Array.isArray(v)) return v.map(clone) as T;
  if (v && typeof v === "object" && !(v instanceof Sentinel)) {
    const o: Data = {};
    for (const [k, x] of Object.entries(v as Data)) if (x !== undefined) o[k] = clone(x);
    return o as T;
  }
  return v;
}

function resolve(value: unknown, current: unknown): unknown {
  if (value instanceof Sentinel) {
    switch (value.kind) {
      case "serverTimestamp": return Timestamp.now();
      case "increment": return (typeof current === "number" ? current : 0) + (value.arg as number);
      case "arrayUnion": {
        const arr = Array.isArray(current) ? [...current] : [];
        for (const it of value.arg as unknown[]) if (!arr.some((x) => JSON.stringify(x) === JSON.stringify(it))) arr.push(clone(it));
        return arr;
      }
      case "arrayRemove": {
        const rm = (value.arg as unknown[]).map((x) => JSON.stringify(x));
        return Array.isArray(current) ? current.filter((x) => !rm.includes(JSON.stringify(x))) : [];
      }
      default: return undefined;
    }
  }
  if (value instanceof Date) return new Timestamp(value.getTime());
  if (value instanceof Timestamp) return value;
  if (Array.isArray(value)) return value.map((v) => resolve(v, undefined));
  if (value && typeof value === "object") {
    const o: Data = {};
    for (const [k, v] of Object.entries(value as Data)) {
      if (v === undefined) continue;
      if (v instanceof Sentinel && v.kind === "delete") continue;
      o[k] = resolve(v, undefined);
    }
    return o;
  }
  return value;
}

/** merge: deep-merge plain maps, apply sentinels against existing values. */
function mergeInto(target: Data, patch: Data) {
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (v instanceof Sentinel) {
      if (v.kind === "delete") delete target[k];
      else target[k] = resolve(v, target[k]);
    } else if (v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date) && !(v instanceof Timestamp)) {
      const cur = target[k];
      const base = cur && typeof cur === "object" && !Array.isArray(cur) && !(cur instanceof Timestamp) ? (cur as Data) : {};
      target[k] = base;
      mergeInto(base, v as Data);
    } else {
      target[k] = resolve(v, target[k]);
    }
  }
}

function applyUpdate(target: Data, patch: Data) {
  for (const [path, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    const parts = path.split(".");
    let obj = target;
    for (let i = 0; i < parts.length - 1; i++) {
      const nxt = obj[parts[i]];
      if (!nxt || typeof nxt !== "object" || Array.isArray(nxt) || nxt instanceof Timestamp) obj[parts[i]] = {};
      obj = obj[parts[i]] as Data;
    }
    const last = parts[parts.length - 1];
    if (v instanceof Sentinel && v.kind === "delete") delete obj[last];
    else obj[last] = resolve(v, obj[last]);
  }
}

function getPath(data: Data, path: string): unknown {
  let cur: unknown = data;
  for (const p of path.split(".")) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Data)[p];
  }
  return cur;
}

function cmpKey(v: unknown): unknown {
  if (v instanceof Timestamp) return v.ms;
  if (v instanceof Date) return v.getTime();
  return v;
}
function compare(a: unknown, b: unknown): number {
  const x = cmpKey(a), y = cmpKey(b);
  if (x === y) return 0;
  if (x === undefined || x === null) return -1;
  if (y === undefined || y === null) return 1;
  if (typeof x === "number" && typeof y === "number") return x - y;
  if (typeof x === "boolean" && typeof y === "boolean") return Number(x) - Number(y);
  return String(x) < String(y) ? -1 : 1;
}
function eq(a: unknown, b: unknown) {
  return JSON.stringify(cmpKey(a)) === JSON.stringify(cmpKey(b));
}

/* ------------------------------ snapshots ------------------------------ */

export class DocumentSnapshot {
  constructor(readonly ref: DocumentReference, private readonly raw: Data | undefined) {}
  get id() { return this.ref.id; }
  get exists() { return this.raw !== undefined; }
  data() { return this.raw === undefined ? undefined : clone(this.raw); }
  get(field: string) { return this.raw === undefined ? undefined : clone(getPath(this.raw, field)); }
  get createTime() { return Timestamp.now(); }
  get updateTime() { return Timestamp.now(); }
}

export class QuerySnapshot {
  constructor(readonly docs: DocumentSnapshot[]) {}
  get size() { return this.docs.length; }
  get empty() { return this.docs.length === 0; }
  forEach(fn: (d: DocumentSnapshot) => void) { this.docs.forEach(fn); }
}

/* ----------------------------- references ------------------------------ */

export class DocumentReference {
  constructor(readonly path: string) {}
  get firestore() { return fakeDb; }
  get id() { return this.path.split("/").pop()!; }
  get parent() { return new CollectionReference(this.path.split("/").slice(0, -1).join("/")); }
  collection(name: string) { return new CollectionReference(`${this.path}/${name}`); }
  async get() { return this.snap(); }
  snap() { const d = store.get(this.path); return new DocumentSnapshot(this, d === undefined ? undefined : d); }
  async set(data: Data, options?: { merge?: boolean }) { this.setSync(data, options); return { writeTime: Timestamp.now() }; }
  setSync(data: Data, options?: { merge?: boolean }) {
    if (options?.merge) {
      const cur = store.get(this.path) ?? {};
      mergeInto(cur, data);
      store.set(this.path, cur);
    } else {
      store.set(this.path, resolve(data, undefined) as Data);
    }
  }
  async create(data: Data) { this.createSync(data); return { writeTime: Timestamp.now() }; }
  createSync(data: Data) {
    if (store.has(this.path)) {
      const e = new Error(`6 ALREADY_EXISTS: Document already exists: ${this.path}`) as Error & { code: number };
      e.code = 6;
      throw e;
    }
    store.set(this.path, resolve(data, undefined) as Data);
  }
  async update(data: Data) { this.updateSync(data); return { writeTime: Timestamp.now() }; }
  updateSync(data: Data) {
    const cur = store.get(this.path);
    if (!cur) {
      const e = new Error(`5 NOT_FOUND: No document to update: ${this.path}`) as Error & { code: number };
      e.code = 5;
      throw e;
    }
    applyUpdate(cur, data);
  }
  async delete() { this.deleteSync(); return { writeTime: Timestamp.now() }; }
  deleteSync() {
    store.delete(this.path);
    for (const k of [...store.keys()]) if (k.startsWith(this.path + "/")) store.delete(k);
  }
  isEqual(o: DocumentReference) { return o?.path === this.path; }
}

type Filter = { field: string; op: string; value: unknown };
type Order = { field: string; dir: "asc" | "desc" };

export class Query {
  constructor(
    readonly collPath: string,
    protected readonly filters: Filter[] = [],
    protected readonly orders: Order[] = [],
    protected readonly lim: number | null = null,
    protected readonly after: DocumentSnapshot | unknown[] | null = null,
  ) {}
  get firestore() { return fakeDb; }
  protected make(f = this.filters, o = this.orders, l = this.lim, a = this.after) { return new Query(this.collPath, f, o, l, a); }
  where(field: string | { toString(): string }, op: string, value: unknown) { return this.make([...this.filters, { field: String(field), op, value }]); }
  orderBy(field: string, dir: "asc" | "desc" = "asc") { return this.make(this.filters, [...this.orders, { field, dir }]); }
  limit(n: number) { return this.make(this.filters, this.orders, n); }
  startAfter(...v: unknown[]) { return this.make(this.filters, this.orders, this.lim, v[0] instanceof DocumentSnapshot ? v[0] : v); }
  offset() { return this; }
  select() { return this; }
  withConverter() { return this; }
  count() {
    return { get: async () => { const s = await this.get(); return { data: () => ({ count: s.size }) }; } };
  }

  private matches(id: string, data: Data) {
    return this.filters.every(({ field, op, value }) => {
      const v = field === "__name__" ? id : getPath(data, field);
      switch (op) {
        case "==": return eq(v, value);
        case "!=": return !eq(v, value) && v !== undefined;
        case "<": return v !== undefined && compare(v, value) < 0;
        case "<=": return v !== undefined && compare(v, value) <= 0;
        case ">": return v !== undefined && compare(v, value) > 0;
        case ">=": return v !== undefined && compare(v, value) >= 0;
        case "in": return (value as unknown[]).some((x) => eq(v, x));
        case "not-in": return v !== undefined && !(value as unknown[]).some((x) => eq(v, x));
        case "array-contains": return Array.isArray(v) && v.some((x) => eq(x, value));
        case "array-contains-any": return Array.isArray(v) && v.some((x) => (value as unknown[]).some((y) => eq(x, y)));
        default: return false;
      }
    });
  }

  run(): DocumentSnapshot[] {
    const depth = this.collPath.split("/").length + 1;
    let rows: [string, Data][] = [];
    for (const [path, data] of store) {
      if (!path.startsWith(this.collPath + "/") || path.split("/").length !== depth) continue;
      const id = path.slice(this.collPath.length + 1);
      if (this.matches(id, data)) rows.push([id, data]);
    }
    // Firestore excludes docs missing an orderBy field
    for (const o of this.orders) rows = rows.filter(([, d]) => getPath(d, o.field) !== undefined);
    const orders = [...this.orders];
    rows.sort((a, b) => {
      for (const o of orders) {
        const c = compare(getPath(a[1], o.field), getPath(b[1], o.field));
        if (c) return o.dir === "desc" ? -c : c;
      }
      return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
    });
    if (this.after) {
      if (this.after instanceof DocumentSnapshot) {
        const afterId = this.after.id;
        const i = rows.findIndex(([id]) => id === afterId);
        if (i >= 0) rows = rows.slice(i + 1);
      } else {
        const vals = this.after as unknown[];
        rows = rows.filter(([, d]) => {
          for (let i = 0; i < orders.length && i < vals.length; i++) {
            const c = compare(getPath(d, orders[i].field), vals[i]);
            const dc = orders[i].dir === "desc" ? -c : c;
            if (dc > 0) return true;
            if (dc < 0) return false;
          }
          return false;
        });
      }
    }
    if (this.lim !== null) rows = rows.slice(0, this.lim);
    return rows.map(([id]) => new DocumentReference(`${this.collPath}/${id}`).snap());
  }
  async get() { return new QuerySnapshot(this.run()); }
}

export class CollectionReference extends Query {
  constructor(path: string) { super(path); }
  get id() { return this.collPath.split("/").pop()!; }
  get path() { return this.collPath; }
  doc(id?: string) { return new DocumentReference(`${this.collPath}/${id ?? newId()}`); }
  async add(data: Data) { const ref = this.doc(); await ref.set(data); return ref; }
  async listDocuments() { return this.run().map((s) => s.ref); }
}

/* ----------------------- transactions & batches ------------------------ */

class Transaction {
  private ops: (() => void)[] = [];
  async get(target: DocumentReference | Query) {
    return target instanceof DocumentReference ? target.snap() : new QuerySnapshot((target as Query).run());
  }
  async getAll(...refs: DocumentReference[]) { return refs.map((r) => r.snap()); }
  set(ref: DocumentReference, data: Data, o?: { merge?: boolean }) { this.ops.push(() => ref.setSync(data, o)); return this; }
  create(ref: DocumentReference, data: Data) { this.ops.push(() => ref.createSync(data)); return this; }
  update(ref: DocumentReference, data: Data) { this.ops.push(() => ref.updateSync(data)); return this; }
  delete(ref: DocumentReference) { this.ops.push(() => ref.deleteSync()); return this; }
  commit() { for (const op of this.ops) op(); }
}

class WriteBatch {
  private ops: (() => void)[] = [];
  set(ref: DocumentReference, data: Data, o?: { merge?: boolean }) { this.ops.push(() => ref.setSync(data, o)); return this; }
  create(ref: DocumentReference, data: Data) { this.ops.push(() => ref.createSync(data)); return this; }
  update(ref: DocumentReference, data: Data) { this.ops.push(() => ref.updateSync(data)); return this; }
  delete(ref: DocumentReference) { this.ops.push(() => ref.deleteSync()); return this; }
  async commit() { for (const op of this.ops) op(); return []; }
}

let txQueue: Promise<unknown> = Promise.resolve();

export const fakeDb = {
  collection: (name: string) => new CollectionReference(name),
  doc: (path: string) => new DocumentReference(path),
  collectionGroup: (name: string) => new CollectionReference(name),
  batch: () => new WriteBatch(),
  bulkWriter: () => {
    const b = new WriteBatch();
    return { ...b, set: b.set.bind(b), update: b.update.bind(b), delete: b.delete.bind(b), close: () => b.commit(), flush: () => b.commit() };
  },
  getAll: async (...refs: DocumentReference[]) => refs.map((r) => r.snap()),
  runTransaction: <T>(fn: (t: Transaction) => Promise<T>): Promise<T> => {
    const run = txQueue.then(async () => {
      const t = new Transaction();
      const result = await fn(t);
      t.commit();
      return result;
    });
    txQueue = run.catch(() => undefined);
    return run;
  },
  recursiveDelete: async (ref: DocumentReference | CollectionReference) => {
    const p = ref instanceof DocumentReference ? ref.path : ref.path;
    for (const k of [...store.keys()]) if (k === p || k.startsWith(p + "/")) store.delete(k);
  },
  settings: () => undefined,
};

export function storeSize() { return store.size; }

export type Firestore = typeof fakeDb;
export type Transaction_ = Transaction;
export type { Transaction };
export type DocumentData = Data;
export const getFirestore = () => fakeDb;
