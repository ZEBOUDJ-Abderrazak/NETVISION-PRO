import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import type { DiagnosticTestResult, DiscoveredDevice, DiscoveryScanRecord } from '../../src/types/netvision.ts';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

interface SqlAdapter {
  exec(sql: string): void;
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): T[];
  run(sql: string, params?: unknown[]): void;
}

const DATA_DIR = process.env.NETVISION_DATA_DIR ? path.resolve(process.env.NETVISION_DATA_DIR) : process.cwd();
const DB_PATH = path.join(DATA_DIR, 'netvision.db');

let adapter: SqlAdapter | null = null;
let initPromise: Promise<void> | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function resolveSqlJsWasmPath(): string {
  const candidates: string[] = [];
  try {
    const req = createRequire(import.meta.url);
    const resolved = req.resolve('sql.js/dist/sql-wasm.wasm');
    candidates.push(resolved.replace('app.asar', 'app.asar.unpacked'), resolved);
  } catch {
    // ignore
  }
  candidates.push(
    path.resolve(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm'),
    path.resolve(MODULE_DIR, '../../node_modules/sql.js/dist/sql-wasm.wasm'),
    path.resolve(MODULE_DIR, '../node_modules/sql.js/dist/sql-wasm.wasm')
  );
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[0];
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS scan_history (
  id TEXT PRIMARY KEY,
  started_at TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  target TEXT NOT NULL,
  profile TEXT NOT NULL,
  engine_used TEXT NOT NULL,
  status TEXT NOT NULL,
  devices_found INTEGER NOT NULL,
  payload_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS known_devices (
  ip_address TEXT PRIMARY KEY,
  first_discovered_at TEXT NOT NULL,
  last_discovered_at TEXT NOT NULL,
  last_status TEXT NOT NULL,
  payload_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS diagnostic_runs (
  id TEXT PRIMARY KEY,
  test_name TEXT NOT NULL,
  test_type TEXT NOT NULL,
  target TEXT NOT NULL,
  started_at TEXT NOT NULL,
  passed INTEGER NOT NULL,
  payload_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

export async function initDatabase(): Promise<void> {
  if (adapter) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    ensureDataDir();

    // Prefer Node 22.5+ built-in node:sqlite when available
    try {
      const mod = (await import('node:sqlite')) as {
        DatabaseSync: new (p: string) => {
          exec(s: string): void;
          prepare(s: string): { all(...args: unknown[]): unknown[]; run(...args: unknown[]): void };
        };
      };
      if (mod?.DatabaseSync) {
        const nativeDb = new mod.DatabaseSync(DB_PATH);
        nativeDb.exec(SCHEMA_SQL);
        adapter = {
          exec(sql: string) {
            nativeDb.exec(sql);
          },
          all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
            return nativeDb.prepare(sql).all(...params) as T[];
          },
          run(sql: string, params: unknown[] = []) {
            nativeDb.prepare(sql).run(...params);
          },
        };
        return;
      }
    } catch {
      // node:sqlite unavailable (e.g., Node 18/20); fall back to sql.js
    }

    const initSqlJs = (await import('sql.js')).default;
    const wasmPath = resolveSqlJsWasmPath();
    const SQL = await initSqlJs({
      locateFile: () => wasmPath,
    });

    const initialBytes = fs.existsSync(DB_PATH) ? fs.readFileSync(DB_PATH) : undefined;
    const sqlJsDb = initialBytes && initialBytes.length > 0 ? new SQL.Database(initialBytes) : new SQL.Database();

    const persist = () => {
      const exported = sqlJsDb.export();
      const tmpPath = `${DB_PATH}.tmp`;
      fs.writeFileSync(tmpPath, Buffer.from(exported));
      fs.renameSync(tmpPath, DB_PATH);
    };

    sqlJsDb.run(SCHEMA_SQL);
    if (!fs.existsSync(DB_PATH)) {
      persist();
    }

    adapter = {
      exec(sql: string) {
        sqlJsDb.run(sql);
        persist();
      },
      all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
        const stmt = sqlJsDb.prepare(sql);
        try {
          if (params.length > 0) stmt.bind(params as Array<string | number | Uint8Array | null>);
          const rows: T[] = [];
          while (stmt.step()) {
            rows.push(stmt.getAsObject() as T);
          }
          return rows;
        } finally {
          stmt.free();
        }
      },
      run(sql: string, params: unknown[] = []) {
        const stmt = sqlJsDb.prepare(sql);
        try {
          stmt.run(params as Array<string | number | Uint8Array | null>);
        } finally {
          stmt.free();
        }
        persist();
      },
    };
  })();

  return initPromise;
}

function getDb(): SqlAdapter {
  if (!adapter) {
    throw new Error('Database not initialized. Call await initDatabase() before accessing database records.');
  }
  return adapter;
}

export function getDatabasePath(): string {
  return DB_PATH;
}

export function saveDiscoveryScan(scan: DiscoveryScanRecord): DiscoveryScanRecord {
  const db = getDb();
  const existingRows = db.all<{
    ip_address: string;
    first_discovered_at: string;
    last_discovered_at: string;
    payload_json: string;
  }>('SELECT ip_address, first_discovered_at, last_discovered_at, payload_json FROM known_devices');

  const existingByIp = new Map(existingRows.map((r) => [r.ip_address, r]));
  const currentIps = new Set(scan.devices.map((d) => d.ipAddress));

  const enrichedDevices: DiscoveredDevice[] = scan.devices.map((d) => {
    const prev = existingByIp.get(d.ipAddress);
    return {
      ...d,
      firstDiscoveredAt: prev ? prev.first_discovered_at : d.firstDiscoveredAt,
    };
  });

  const offlineDevices: DiscoveredDevice[] = [];
  for (const row of existingRows) {
    if (!currentIps.has(row.ip_address)) {
      try {
        const prevDev = JSON.parse(row.payload_json) as DiscoveredDevice;
        offlineDevices.push({
          ...prevDev,
          status: 'offline',
        });
      } catch {
        // ignore corrupt row
      }
    }
  }

  const upsertSql = `
    INSERT INTO known_devices (ip_address, first_discovered_at, last_discovered_at, last_status, payload_json)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(ip_address) DO UPDATE SET
      last_discovered_at = excluded.last_discovered_at,
      last_status = excluded.last_status,
      payload_json = excluded.payload_json
  `;

  for (const dev of enrichedDevices) {
    db.run(upsertSql, [dev.ipAddress, dev.firstDiscoveredAt, dev.lastDiscoveredAt, 'online', JSON.stringify(dev)]);
  }
  for (const off of offlineDevices) {
    db.run(upsertSql, [off.ipAddress, off.firstDiscoveredAt, off.lastDiscoveredAt, 'offline', JSON.stringify(off)]);
  }

  const updatedScan: DiscoveryScanRecord = {
    ...scan,
    devicesOffline: offlineDevices.length,
    devices: enrichedDevices,
  };

  db.run(
    `INSERT INTO scan_history (id, started_at, completed_at, duration_ms, target, profile, engine_used, status, devices_found, payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      updatedScan.id,
      updatedScan.startedAt,
      updatedScan.completedAt,
      updatedScan.durationMs,
      updatedScan.target,
      updatedScan.profile,
      updatedScan.engineUsed,
      updatedScan.status,
      updatedScan.devicesFound,
      JSON.stringify(updatedScan),
    ]
  );

  return updatedScan;
}

export function getScanHistory(limit = 50): DiscoveryScanRecord[] {
  const rows = getDb().all<{ payload_json: string }>(
    'SELECT payload_json FROM scan_history ORDER BY started_at DESC LIMIT ?',
    [limit]
  );
  return rows
    .map((r) => {
      try {
        return JSON.parse(r.payload_json) as DiscoveryScanRecord;
      } catch {
        return null;
      }
    })
    .filter((x): x is DiscoveryScanRecord => x !== null);
}

export function getLatestScan(): DiscoveryScanRecord | null {
  const list = getScanHistory(1);
  return list[0] || null;
}

export function getAllKnownDevices(): DiscoveredDevice[] {
  const rows = getDb().all<{ payload_json: string }>(
    'SELECT payload_json FROM known_devices ORDER BY last_discovered_at DESC'
  );
  return rows
    .map((r) => {
      try {
        return JSON.parse(r.payload_json) as DiscoveredDevice;
      } catch {
        return null;
      }
    })
    .filter((x): x is DiscoveredDevice => x !== null);
}

export function saveDiagnosticRun(result: DiagnosticTestResult): void {
  getDb().run(
    `INSERT INTO diagnostic_runs (id, test_name, test_type, target, started_at, passed, payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      result.id,
      result.testName,
      result.testType,
      result.target,
      result.startedAt,
      result.passed ? 1 : 0,
      JSON.stringify(result),
    ]
  );
}

export function getDiagnosticHistory(limit = 100): DiagnosticTestResult[] {
  const rows = getDb().all<{ payload_json: string }>(
    'SELECT payload_json FROM diagnostic_runs ORDER BY started_at DESC LIMIT ?',
    [limit]
  );
  return rows
    .map((r) => {
      try {
        return JSON.parse(r.payload_json) as DiagnosticTestResult;
      } catch {
        return null;
      }
    })
    .filter((x): x is DiagnosticTestResult => x !== null);
}

export function getSettings(): Record<string, string> {
  const rows = getDb().all<{ key: string; value: string }>('SELECT key, value FROM app_settings');
  const out: Record<string, string> = {
    theme: 'dark',
    monitorIntervalMs: '3000',
    includePublicIp: 'true',
  };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export function updateSettings(updates: Record<string, string>): Record<string, string> {
  const db = getDb();
  const sql = `
    INSERT INTO app_settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `;
  for (const [k, v] of Object.entries(updates)) {
    if (['theme', 'monitorIntervalMs', 'includePublicIp'].includes(k)) {
      db.run(sql, [k, String(v)]);
    }
  }
  return getSettings();
}

export function clearHistory(): void {
  getDb().exec('DELETE FROM scan_history; DELETE FROM known_devices; DELETE FROM diagnostic_runs;');
}
