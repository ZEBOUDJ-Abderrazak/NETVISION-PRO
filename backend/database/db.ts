import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { DiagnosticTestResult, DiscoveredDevice, DiscoveryScanRecord } from '../../src/types/netvision.ts';

const DB_PATH = path.resolve(process.cwd(), 'netvision.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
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
`);

export function saveDiscoveryScan(scan: DiscoveryScanRecord): DiscoveryScanRecord {
  const existingRows = db.prepare('SELECT ip_address, first_discovered_at, last_discovered_at, payload_json FROM known_devices').all() as Array<{
    ip_address: string;
    first_discovered_at: string;
    last_discovered_at: string;
    payload_json: string;
  }>;

  const existingByIp = new Map(existingRows.map((r) => [r.ip_address, r]));
  const currentIps = new Set(scan.devices.map((d) => d.ipAddress));

  const enrichedDevices: DiscoveredDevice[] = scan.devices.map((d) => {
    const prev = existingByIp.get(d.ipAddress);
    return {
      ...d,
      firstDiscoveredAt: prev ? prev.first_discovered_at : d.firstDiscoveredAt,
    };
  });

  // Track previously discovered devices that did not respond in this scan (only when scanning the same subnet/range)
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
        // ignore
      }
    }
  }

  const upsertDevice = db.prepare(`
    INSERT INTO known_devices (ip_address, first_discovered_at, last_discovered_at, last_status, payload_json)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(ip_address) DO UPDATE SET
      last_discovered_at = excluded.last_discovered_at,
      last_status = excluded.last_status,
      payload_json = excluded.payload_json
  `);

  for (const dev of enrichedDevices) {
    upsertDevice.run(dev.ipAddress, dev.firstDiscoveredAt, dev.lastDiscoveredAt, 'online', JSON.stringify(dev));
  }
  for (const off of offlineDevices) {
    upsertDevice.run(off.ipAddress, off.firstDiscoveredAt, off.lastDiscoveredAt, 'offline', JSON.stringify(off));
  }

  const updatedScan: DiscoveryScanRecord = {
    ...scan,
    devicesOffline: offlineDevices.length,
    devices: enrichedDevices,
  };

  db.prepare(`
    INSERT INTO scan_history (id, started_at, completed_at, duration_ms, target, profile, engine_used, status, devices_found, payload_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    updatedScan.id,
    updatedScan.startedAt,
    updatedScan.completedAt,
    updatedScan.durationMs,
    updatedScan.target,
    updatedScan.profile,
    updatedScan.engineUsed,
    updatedScan.status,
    updatedScan.devicesFound,
    JSON.stringify(updatedScan)
  );

  return updatedScan;
}

export function getScanHistory(limit = 50): DiscoveryScanRecord[] {
  const rows = db
    .prepare('SELECT payload_json FROM scan_history ORDER BY started_at DESC LIMIT ?')
    .all(limit) as Array<{ payload_json: string }>;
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
  const rows = db.prepare('SELECT payload_json FROM known_devices ORDER BY last_discovered_at DESC').all() as Array<{
    payload_json: string;
  }>;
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
  db.prepare(`
    INSERT INTO diagnostic_runs (id, test_name, test_type, target, started_at, passed, payload_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    result.id,
    result.testName,
    result.testType,
    result.target,
    result.startedAt,
    result.passed ? 1 : 0,
    JSON.stringify(result)
  );
}

export function getDiagnosticHistory(limit = 100): DiagnosticTestResult[] {
  const rows = db
    .prepare('SELECT payload_json FROM diagnostic_runs ORDER BY started_at DESC LIMIT ?')
    .all(limit) as Array<{ payload_json: string }>;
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
  const rows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{ key: string; value: string }>;
  const out: Record<string, string> = {
    theme: 'dark',
    monitorIntervalMs: '3000',
    includePublicIp: 'true',
  };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export function updateSettings(updates: Record<string, string>): Record<string, string> {
  const stmt = db.prepare(`
    INSERT INTO app_settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);
  for (const [k, v] of Object.entries(updates)) {
    if (['theme', 'monitorIntervalMs', 'includePublicIp'].includes(k)) {
      stmt.run(k, String(v));
    }
  }
  return getSettings();
}

export function clearHistory(): void {
  db.exec('DELETE FROM scan_history; DELETE FROM known_devices; DELETE FROM diagnostic_runs;');
}
