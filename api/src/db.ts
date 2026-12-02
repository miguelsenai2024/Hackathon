import { readFileSync } from "node:fs";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";

export type Resultado<T> = { rows: T[]; rowCount: number };

export interface Consulta {
  query<T = any>(sql: string, params?: unknown[]): Promise<Resultado<T>>;
}

export interface Db extends Consulta {
  /** Roda `fn` dentro de BEGIN/COMMIT. Qualquer erro faz ROLLBACK. */
  tx<T>(fn: (t: Consulta) => Promise<T>): Promise<T>;
  /**
   * Roda `fn` com exclusividade para `nome`, inclusive entre processos (API e worker separados).
   * Dentro de `fn` as consultas normais continuam valendo e são gravadas na hora (não esperam a trava acabar).
   */
  comTrava<T>(nome: string, fn: () => Promise<T>): Promise<T>;
  migrar(): Promise<void>;
  fechar(): Promise<void>;
}

const SCHEMA = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");

/** Fila simples dentro do processo: uma execução por nome de cada vez, na ordem de chegada. */
function criarMutex() {
  const filas = new Map<string, Promise<unknown>>();
  return async <T>(nome: string, fn: () => Promise<T>): Promise<T> => {
    const anterior = filas.get(nome) ?? Promise.resolve();
    let liberar!: () => void;
    const minha = new Promise<void>((r) => (liberar = r));
    const fila = anterior.then(() => minha);
    filas.set(nome, fila);
    await anterior.catch(() => {});
    try {
      return await fn();
    } finally {
      liberar();
      if (filas.get(nome) === fila) filas.delete(nome);
    }
  };
}

/** Número estável (int32) para pg_advisory_xact_lock a partir do nome. */
function chaveTrava(nome: string) {
  let h = 0;
  for (const ch of `pix-para-cota:${nome}`) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
  return h;
}

/**
 * DATABASE_URL começando com postgres → Postgres de verdade (Neon/Supabase/local).
 * Caso contrário → PGlite (Postgres embutido em WebAssembly), em disco ou "memory://".
 */
export async function abrirDb(databaseUrl: string, pgliteDir = "memory://"): Promise<Db> {
  if (/^postgres(ql)?:\/\//.test(databaseUrl)) return dbPostgres(databaseUrl);
  return dbPglite(pgliteDir);
}

function dbPostgres(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  const mutexLocal = criarMutex();
  const query = async <T>(sql: string, params?: unknown[]) => {
    const r = await pool.query(sql, params as any[]);
    return { rows: r.rows as T[], rowCount: r.rowCount ?? r.rows.length };
  };
  return {
    query,
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const t: Consulta = {
          async query<T>(sql: string, params?: unknown[]) {
            const r = await client.query(sql, params as any[]);
            return { rows: r.rows as T[], rowCount: r.rowCount ?? r.rows.length };
          },
        };
        const out = await fn(t);
        await client.query("COMMIT");
        return out;
      } catch (e) {
        await client.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    // Trava de TRANSAÇÃO (pg_advisory_xact_lock) numa conexão só para ela: funciona também atrás
    // do pooler do Neon (PgBouncer em modo transação), onde travas de sessão não são confiáveis.
    async comTrava(nome, fn) {
      return mutexLocal(nome, async () => {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          await client.query("SELECT pg_advisory_xact_lock($1)", [chaveTrava(nome)]);
          return await fn();
        } finally {
          await client.query("COMMIT").catch(() => {});
          client.release();
        }
      });
    },
    async migrar() {
      await pool.query(SCHEMA);
    },
    async fechar() {
      await pool.end();
    },
  };
}

async function dbPglite(dir: string): Promise<Db> {
  const db = new PGlite(dir);
  await db.waitReady;
  const adaptar = <T>(r: { rows: unknown[]; affectedRows?: number }) => ({
    rows: r.rows as T[],
    rowCount: r.rows.length || r.affectedRows || 0,
  });
  return {
    async query<T>(sql: string, params?: unknown[]) {
      return adaptar<T>(await db.query(sql, params as any[]));
    },
    async tx(fn) {
      return db.transaction(async (tr) =>
        fn({
          async query<T>(sql: string, params?: unknown[]) {
            return adaptar<T>(await tr.query(sql, params as any[]));
          },
        }),
      );
    },
    // PGlite vive dentro de um processo só: a fila local basta.
    comTrava: criarMutex(),
    async migrar() {
      await db.exec(SCHEMA);
    },
    async fechar() {
      await db.close();
    },
  };
}
