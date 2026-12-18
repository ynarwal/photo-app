import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { app } from "../src/index";

function countRows(db: D1Database, onRead: (rows: number) => void): D1Database {
  const originals = new WeakMap<D1PreparedStatement, D1PreparedStatement>();
  const count = <T>(result: D1Result<T>): D1Result<T> => {
    onRead(result.meta.rows_read);
    return result;
  };
  const wrap = (statement: D1PreparedStatement): D1PreparedStatement => {
    const counted = new Proxy(statement, {
      get(target, property) {
        if (property === "bind") return (...args: unknown[]) => wrap(target.bind(...args));
        if (property === "all") return async () => count(await target.all());
        if (property === "run") return async () => count(await target.run());
        // `first` doesn't report rows, so it goes through `all`.
        if (property === "first") return async () => count(await target.all()).results[0] ?? null;
        throw new Error(`rows-read doesn't count ${String(property)}`);
      },
    });
    originals.set(counted, statement);
    return counted;
  };
  return new Proxy(db, {
    get(target, property) {
      if (property === "prepare") return (sql: string) => wrap(target.prepare(sql));
      if (property === "batch") {
        return async (statements: D1PreparedStatement[]) => (await target.batch(statements.map((statement) => originals.get(statement)!))).map(count);
      }
      throw new Error(`rows-read doesn't count ${String(property)}`);
    },
  });
}

export async function requestCountingRows(url: string, headers: Record<string, string>): Promise<{ status: number; body: string; rowsRead: number }> {
  let rowsRead = 0;
  const DB = countRows(env.DB, (rows) => {
    rowsRead += rows;
  });
  const context = createExecutionContext();
  const response = await app.fetch(new Request(url, { headers }), { ...env, DB }, context);
  const body = await response.text();
  await waitOnExecutionContext(context);
  return { status: response.status, body, rowsRead };
}
