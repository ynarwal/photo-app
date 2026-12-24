const D1_READS = ["first", "all", "run", "raw"];
const R2_CALLS = ["get", "head", "put", "delete", "list", "createMultipartUpload"];
const QUIET_MS = 10;
// A Worker request can have this many connections open at once; the rest queue.
const MAX_CONNECTIONS = 6;

type Held = { label: string; start: () => Promise<unknown>; settle: (result: Promise<unknown>) => void };

// Holds every storage and network call until nothing else is starting, then runs the held ones together.
// Each such round is one wait on the network, however many calls it carries.
export class Waits {
  readonly rounds: string[][] = [];
  private readonly held: Held[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private isRunning = false;

  hold<T>(label: string, start: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve) => {
      this.held.push({ label, start, settle: (result) => resolve(result as Promise<T>) });
      this.schedule();
    });
  }

  private schedule(): void {
    if (this.isRunning) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.release(), QUIET_MS);
  }

  private async release(): Promise<void> {
    const round = this.held.splice(0, MAX_CONNECTIONS);
    this.isRunning = true;
    this.rounds.push(round.map((call) => call.label));
    const results = round.map((call) => call.start());
    await Promise.allSettled(results);
    round.forEach((call, i) => call.settle(results[i]!));
    this.isRunning = false;
    if (this.held.length > 0) this.schedule();
  }
}

function boundTo(target: object, property: string | symbol): unknown {
  const value = Reflect.get(target, property);
  return typeof value === "function" ? value.bind(target) : value;
}

const STATEMENTS = new WeakMap<object, D1PreparedStatement>();

function heldStatement(statement: D1PreparedStatement, sql: string, waits: Waits): D1PreparedStatement {
  const proxy = new Proxy(statement, {
    get(target, property) {
      if (property === "bind") return (...args: unknown[]) => heldStatement(target.bind(...args), sql, waits);
      const value = boundTo(target, property);
      if (typeof property !== "string" || !D1_READS.includes(property)) return value;
      const label = `d1 ${sql.replace(/\s+/g, " ").trim()}`;
      return (...args: unknown[]) => waits.hold(label, () => (value as (...a: unknown[]) => Promise<unknown>)(...args));
    },
  });
  STATEMENTS.set(proxy, statement);
  return proxy;
}

export function heldEnv<E extends { DB: D1Database; PHOTOS: R2Bucket }>(env: E, waits: Waits): E {
  const DB = new Proxy(env.DB, {
    get(target, property) {
      if (property === "prepare") return (sql: string) => heldStatement(target.prepare(sql), sql, waits);
      if (property === "batch") {
        return (statements: D1PreparedStatement[]) =>
          waits.hold(`d1 batch of ${statements.length}`, () => target.batch(statements.map((statement) => STATEMENTS.get(statement) ?? statement)));
      }
      return boundTo(target, property);
    },
  });
  const PHOTOS = new Proxy(env.PHOTOS, {
    get(target, property) {
      const value = boundTo(target, property);
      if (typeof property !== "string" || !R2_CALLS.includes(property)) return value;
      return (...args: unknown[]) => waits.hold(`r2 ${property}`, () => (value as (...a: unknown[]) => Promise<unknown>)(...args));
    },
  });
  return { ...env, DB, PHOTOS };
}
