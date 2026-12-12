import os from 'node:os';
import fs from 'node:fs';
import type { SystemMonitorSnapshot } from '../../src/types/netvision.ts';
import { runPowerShellJson, safeExecFile } from '../utils/exec.ts';

let prevCpuTimes: { idle: number; total: number } | null = null;
let prevNetTotals: { ts: number; rx: number; tx: number } | null = null;

function readCpuPercent(): number {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const c of cpus) {
    idle += c.times.idle;
    total += c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq;
  }
  if (!prevCpuTimes) {
    prevCpuTimes = { idle, total };
    // Instant approximation from loadavg if single sample
    const load1 = os.loadavg()[0];
    if (load1 > 0 && cpus.length > 0) {
      return Math.min(100, Number(((load1 / cpus.length) * 100).toFixed(1)));
    }
    return Number((((total - idle) / Math.max(1, total)) * 100).toFixed(1));
  }
  const totalDiff = total - prevCpuTimes.total;
  const idleDiff = idle - prevCpuTimes.idle;
  prevCpuTimes = { idle, total };
  if (totalDiff <= 0) return 0;
  return Number((((totalDiff - idleDiff) / totalDiff) * 100).toFixed(1));
}

async function getWindowsMonitorData(): Promise<Partial<SystemMonitorSnapshot>> {
  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$os = Get-CimInstance Win32_OperatingSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'" | Select-Object -First 1
$stats = @(Get-NetAdapterStatistics)
$procs = @(Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 15 Id, ProcessName, CPU, WorkingSet64)
$conns = @(Get-NetTCPConnection | Select-Object -First 25 LocalAddress, LocalPort, RemoteAddress, RemotePort, State, OwningProcess)

[PSCustomObject]@{
  cpuLoad = $cpu.LoadPercentage
  memTotal = [int64]$os.TotalVisibleMemorySize * 1024
  memFree = [int64]$os.FreePhysicalMemory * 1024
  diskSize = [int64]$disk.Size
  diskFree = [int64]$disk.FreeSpace
  netStats = @($stats | ForEach-Object { @{ name = $_.Name; rx = [int64]$_.ReceivedBytes; tx = [int64]$_.SentBytes } })
  procs = @($procs | ForEach-Object { @{ pid = $_.Id; name = $_.ProcessName; cpu = $_.CPU; mem = [int64]$_.WorkingSet64 } })
  conns = @($conns | ForEach-Object {
    @{
      proto = 'TCP'
      local = "$($_.LocalAddress):$($_.LocalPort)"
      remote = "$($_.RemoteAddress):$($_.RemotePort)"
      state = "$($_.State)"
      pid = $_.OwningProcess
    }
  })
} | ConvertTo-Json -Depth 5
`;

  const ps = await runPowerShellJson<any>(psScript, 15000);
  if (!ps.ok || !ps.data) return {};
  const d = ps.data;
  const memTotal = typeof d.memTotal === 'number' ? d.memTotal : os.totalmem();
  const memFree = typeof d.memFree === 'number' ? d.memFree : os.freemem();
  const memUsed = Math.max(0, memTotal - memFree);
  const diskPct =
    d.diskSize > 0 ? Number((((d.diskSize - d.diskFree) / d.diskSize) * 100).toFixed(1)) : null;

  const adapterStatuses: SystemMonitorSnapshot['adapterStatuses'] = Array.isArray(d.netStats)
    ? d.netStats.map((s: any) => ({
        name: String(s.name),
        status: 'Up',
        rxBytes: Number(s.rx || 0),
        txBytes: Number(s.tx || 0),
      }))
    : [];

  const totalRx = adapterStatuses.reduce((acc, a) => acc + a.rxBytes, 0);
  const totalTx = adapterStatuses.reduce((acc, a) => acc + a.txBytes, 0);
  const nowMs = Date.now();
  let rxRate: number | null = null;
  let txRate: number | null = null;
  if (prevNetTotals && nowMs > prevNetTotals.ts) {
    const dt = (nowMs - prevNetTotals.ts) / 1000;
    rxRate = Math.max(0, Math.round((totalRx - prevNetTotals.rx) / dt));
    txRate = Math.max(0, Math.round((totalTx - prevNetTotals.tx) / dt));
  }
  prevNetTotals = { ts: nowMs, rx: totalRx, tx: totalTx };

  return {
    cpuPercent: typeof d.cpuLoad === 'number' ? d.cpuLoad : readCpuPercent(),
    memoryTotalBytes: memTotal,
    memoryUsedBytes: memUsed,
    memoryPercent: Number(((memUsed / Math.max(1, memTotal)) * 100).toFixed(1)),
    diskPercent: diskPct,
    netRxBytesPerSec: rxRate,
    netTxBytesPerSec: txRate,
    adapterStatuses,
    processes: Array.isArray(d.procs)
      ? d.procs.map((p: any) => ({
          pid: Number(p.pid),
          name: String(p.name),
          cpuPercent: typeof p.cpu === 'number' ? Number(p.cpu.toFixed(1)) : null,
          memoryBytes: Number(p.mem || 0),
          user: 'Windows',
        }))
      : [],
    activeConnections: Array.isArray(d.conns)
      ? d.conns.map((c: any) => ({
          protocol: 'TCP',
          localAddress: String(c.local),
          remoteAddress: String(c.remote),
          state: String(c.state),
          pid: typeof c.pid === 'number' ? c.pid : null,
        }))
      : [],
  };
}

async function getLinuxMonitorData(): Promise<Partial<SystemMonitorSnapshot>> {
  const cpuPercent = readCpuPercent();

  let memTotal = os.totalmem();
  let memAvail = os.freemem();
  try {
    const memInfo = fs.readFileSync('/proc/meminfo', 'utf8');
    const t = memInfo.match(/MemTotal:\s*(\d+)\s*kB/);
    const a = memInfo.match(/MemAvailable:\s*(\d+)\s*kB/);
    if (t) memTotal = Number(t[1]) * 1024;
    if (a) memAvail = Number(a[1]) * 1024;
  } catch {
    // ignore
  }
  const memUsed = Math.max(0, memTotal - memAvail);
  const memoryPercent = Number(((memUsed / Math.max(1, memTotal)) * 100).toFixed(1));

  let diskPercent: number | null = null;
  const dfRes = await safeExecFile('df', ['-B1', '-P', '/'], 3000);
  if (dfRes.stdout.trim()) {
    const line = dfRes.stdout.trim().split('\n')[1];
    const parts = line?.trim().split(/\s+/);
    if (parts && parts.length >= 5) {
      const total = Number(parts[1]);
      const used = Number(parts[2]);
      if (total > 0) diskPercent = Number(((used / total) * 100).toFixed(1));
    }
  }
  if (diskPercent === null) {
    try {
      const st = fs.statfsSync('/');
      if (st.blocks > 0) {
        diskPercent = Number((((st.blocks - st.bfree) / st.blocks) * 100).toFixed(1));
      }
    } catch {
      // ignore
    }
  }

  // Network counters from /proc/net/dev
  const adapterStatuses: Array<{ name: string; status: string; rxBytes: number; txBytes: number }> = [];
  try {
    const netDev = fs.readFileSync('/proc/net/dev', 'utf8').split('\n').slice(2);
    for (const line of netDev) {
      if (!line.includes(':')) continue;
      const [ifacePart, statsPart] = line.split(':');
      const name = ifacePart.trim();
      const cols = statsPart.trim().split(/\s+/);
      if (cols.length >= 9) {
        adapterStatuses.push({
          name,
          status: 'Up',
          rxBytes: Number(cols[0]) || 0,
          txBytes: Number(cols[8]) || 0,
        });
      }
    }
  } catch {
    // fallback from os.networkInterfaces
    for (const name of Object.keys(os.networkInterfaces())) {
      adapterStatuses.push({ name, status: 'Up', rxBytes: 0, txBytes: 0 });
    }
  }

  const totalRx = adapterStatuses.filter((a) => a.name !== 'lo').reduce((acc, a) => acc + a.rxBytes, 0);
  const totalTx = adapterStatuses.filter((a) => a.name !== 'lo').reduce((acc, a) => acc + a.txBytes, 0);
  const nowMs = Date.now();
  let rxRate: number | null = null;
  let txRate: number | null = null;
  if (prevNetTotals && nowMs > prevNetTotals.ts) {
    const dt = (nowMs - prevNetTotals.ts) / 1000;
    rxRate = Math.max(0, Math.round((totalRx - prevNetTotals.rx) / dt));
    txRate = Math.max(0, Math.round((totalTx - prevNetTotals.tx) / dt));
  }
  prevNetTotals = { ts: nowMs, rx: totalRx, tx: totalTx };

  // Processes via ps
  const processes: SystemMonitorSnapshot['processes'] = [];
  const psRes = await safeExecFile('ps', ['-eo', 'pid,comm,%cpu,rss,user', '--sort=-rss'], 3000);
  if (psRes.ok) {
    const lines = psRes.stdout.trim().split('\n').slice(1, 18);
    for (const line of lines) {
      const m = line.trim().match(/^(\d+)\s+(\S+)\s+([0-9.]+)\s+(\d+)\s+(\S+)$/);
      if (m) {
        processes.push({
          pid: Number(m[1]),
          name: m[2],
          cpuPercent: Number(m[3]),
          memoryBytes: Number(m[4]) * 1024,
          user: m[5],
        });
      }
    }
  }

  // Active connections via ss -tun
  const activeConnections: SystemMonitorSnapshot['activeConnections'] = [];
  const ssRes = await safeExecFile('ss', ['-tun', '-H'], 3000);
  if (ssRes.ok && ssRes.stdout.trim()) {
    for (const line of ssRes.stdout.trim().split('\n').slice(0, 25)) {
      const cols = line.trim().split(/\s+/);
      if (cols.length >= 6) {
        activeConnections.push({
          protocol: cols[0].toUpperCase(),
          localAddress: cols[4],
          remoteAddress: cols[5],
          state: cols[1],
          pid: null,
        });
      }
    }
  } else {
    // Fallback read /proc/net/tcp
    try {
      const tcpRaw = fs.readFileSync('/proc/net/tcp', 'utf8').trim().split('\n').slice(1, 20);
      const parseHexAddr = (hexAddr: string) => {
        const [ipHex, portHex] = hexAddr.split(':');
        if (!ipHex || ipHex.length !== 8) return hexAddr;
        const b = [0, 2, 4, 6].map((i) => parseInt(ipHex.slice(i, i + 2), 16));
        return `${b[3]}.${b[2]}.${b[1]}.${b[0]}:${parseInt(portHex, 16)}`;
      };
      const stateMap: Record<string, string> = {
        '01': 'ESTABLISHED',
        '02': 'SYN_SENT',
        '06': 'TIME_WAIT',
        '0A': 'LISTEN',
      };
      for (const line of tcpRaw) {
        const cols = line.trim().split(/\s+/);
        if (cols.length >= 4) {
          activeConnections.push({
            protocol: 'TCP',
            localAddress: parseHexAddr(cols[1]),
            remoteAddress: parseHexAddr(cols[2]),
            state: stateMap[cols[3]] || cols[3],
            pid: null,
          });
        }
      }
    } catch {
      // ignore
    }
  }

  return {
    cpuPercent,
    memoryTotalBytes: memTotal,
    memoryUsedBytes: memUsed,
    memoryPercent,
    diskPercent,
    netRxBytesPerSec: rxRate,
    netTxBytesPerSec: txRate,
    adapterStatuses,
    processes,
    activeConnections,
  };
}

export async function collectSystemMonitorSnapshot(): Promise<SystemMonitorSnapshot> {
  const data = process.platform === 'win32' ? await getWindowsMonitorData() : await getLinuxMonitorData();
  return {
    timestamp: new Date().toISOString(),
    cpuPercent: data.cpuPercent ?? null,
    memoryPercent: data.memoryPercent ?? null,
    memoryUsedBytes: data.memoryUsedBytes ?? null,
    memoryTotalBytes: data.memoryTotalBytes ?? null,
    diskPercent: data.diskPercent ?? null,
    netRxBytesPerSec: data.netRxBytesPerSec ?? null,
    netTxBytesPerSec: data.netTxBytesPerSec ?? null,
    uptimeSeconds: Math.floor(os.uptime()),
    adapterStatuses: data.adapterStatuses || [],
    processes: data.processes || [],
    activeConnections: data.activeConnections || [],
  };
}
