import type {
  AutomatedTestSuiteReport,
  DiagnosticTestResult,
  DiscoveredDevice,
  DiscoveryScanRecord,
  HardwareInventory,
  NetworkConfiguration,
  NmapStatus,
  ScanProfileId,
  SystemIdentity,
  SystemMonitorSnapshot,
} from '../types/netvision';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(text || `HTTP ${res.status}`);
  }
  if (!res.ok) {
    const errObj = parsed as { error?: string };
    throw new Error(errObj.error || `Request failed with HTTP ${res.status}`);
  }
  return parsed as T;
}

export const api = {
  getSystem: () => fetchJson<SystemIdentity>('/api/system'),
  getHardware: () => fetchJson<HardwareInventory>('/api/hardware'),
  getNetwork: (includePublic = true) =>
    fetchJson<NetworkConfiguration>(`/api/network?public=${includePublic ? 'true' : 'false'}`),
  getNmapStatus: () => fetchJson<NmapStatus>('/api/nmap/status'),
  runDiscovery: (payload: {
    target: string;
    excludedIps: string[];
    profile: ScanProfileId;
    authorizeExternal: boolean;
    authorizeAggressive: boolean;
  }) =>
    fetchJson<DiscoveryScanRecord>('/api/discovery/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  getDiscoveryHistory: () =>
    fetchJson<{
      scans: DiscoveryScanRecord[];
      knownDevices: DiscoveredDevice[];
      latestScan: DiscoveryScanRecord | null;
    }>('/api/discovery/history'),
  runDiagnostic: (payload: {
    testType: 'ping' | 'dns' | 'internet' | 'traceroute' | 'tcp_port';
    target?: string;
    port?: number;
    label?: string;
  }) =>
    fetchJson<DiagnosticTestResult>('/api/diagnostics/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  getDiagnosticHistory: () => fetchJson<DiagnosticTestResult[]>('/api/diagnostics/history'),
  getMonitorSnapshot: () => fetchJson<SystemMonitorSnapshot>('/api/monitoring/snapshot'),
  getSettings: () => fetchJson<Record<string, string>>('/api/settings'),
  saveSettings: (updates: Record<string, string>) =>
    fetchJson<Record<string, string>>('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    }),
  clearHistory: () =>
    fetchJson<{ ok: boolean }>('/api/history/clear', {
      method: 'POST',
    }),
  runAutomatedTests: () =>
    fetchJson<AutomatedTestSuiteReport>('/api/tests/run', {
      method: 'POST',
    }),
};

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return 'Not available';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

export function formatRate(bytesPerSec: number | null | undefined): string {
  if (bytesPerSec === null || bytesPerSec === undefined) return 'Sampling...';
  if (bytesPerSec < 1024) return `${bytesPerSec} B/s`;
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
  return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} MB/s`;
}

export function formatUptime(totalSeconds: number | null | undefined): string {
  if (totalSeconds === null || totalSeconds === undefined) return 'Not available';
  const d = Math.floor(totalSeconds / 86400);
  const h = Math.floor((totalSeconds % 86400) / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);
  const parts: string[] = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0 || d > 0) parts.push(`${h}h`);
  parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
