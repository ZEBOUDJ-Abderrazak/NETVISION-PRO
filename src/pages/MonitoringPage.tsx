import { useEffect, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SystemMonitorSnapshot } from '../types/netvision';
import { api, formatBytes, formatRate, formatUptime } from '../services/api';
import { PageHeader } from '../components/PageHeader';

interface SessionPoint {
  time: string;
  cpu: number;
  ram: number;
  rxKbps: number;
  txKbps: number;
}

export function MonitoringPage({ defaultIntervalMs = 3000 }: { defaultIntervalMs?: number }) {
  const [snapshot, setSnapshot] = useState<SystemMonitorSnapshot | null>(null);
  const [history, setHistory] = useState<SessionPoint[]>([]);
  const [paused, setPaused] = useState(false);
  const [intervalMs, setIntervalMs] = useState(defaultIntervalMs);
  const [error, setError] = useState<string | null>(null);

  const poll = async () => {
    try {
      const snap = await api.getMonitorSnapshot();
      setSnapshot(snap);
      setError(null);
      setHistory((prev) => {
        const next: SessionPoint = {
          time: new Date(snap.timestamp).toLocaleTimeString(),
          cpu: snap.cpuPercent ?? 0,
          ram: snap.memoryPercent ?? 0,
          rxKbps: snap.netRxBytesPerSec !== null ? Number((snap.netRxBytesPerSec / 1024).toFixed(1)) : 0,
          txKbps: snap.netTxBytesPerSec !== null ? Number((snap.netTxBytesPerSec / 1024).toFixed(1)) : 0,
        };
        const updated = [...prev, next];
        return updated.slice(-40);
      });
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    poll();
  }, []);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(poll, intervalMs);
    return () => clearInterval(id);
  }, [paused, intervalMs]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Real-Time System Monitoring"
        subtitle={`Live session measurements only (${history.length} sample(s) collected this session)`}
        collectedAt={snapshot?.timestamp}
        onRefresh={poll}
        actions={
          <div className="flex items-center gap-2">
            <select
              value={intervalMs}
              onChange={(e) => setIntervalMs(Number(e.target.value))}
              aria-label="Refresh interval"
              className="px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
            >
              <option value={2000}>2s interval</option>
              <option value={3000}>3s interval</option>
              <option value={5000}>5s interval</option>
              <option value={10000}>10s interval</option>
            </select>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{paused ? 'Resume' : 'Pause'}</span>
            </button>
          </div>
        }
      />

      {error && (
        <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-500">
          {error}
        </div>
      )}

      {/* Live Metrics Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="text-xs text-slate-500 dark:text-slate-400">CPU Utilization</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {snapshot?.cpuPercent !== null && snapshot?.cpuPercent !== undefined ? `${snapshot.cpuPercent}%` : '—'}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="text-xs text-slate-500 dark:text-slate-400">RAM Utilization</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {snapshot?.memoryPercent !== null && snapshot?.memoryPercent !== undefined ? `${snapshot.memoryPercent}%` : '—'}
          </div>
          <div className="text-[11px] font-mono text-slate-500">
            {formatBytes(snapshot?.memoryUsedBytes)} / {formatBytes(snapshot?.memoryTotalBytes)}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Root Disk Usage</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {snapshot?.diskPercent !== null && snapshot?.diskPercent !== undefined ? `${snapshot.diskPercent}%` : 'N/A'}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Net Download / Upload</div>
          <div className="mt-1 text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            Down: {formatRate(snapshot?.netRxBytesPerSec)}
          </div>
          <div className="text-sm font-semibold font-mono tabular-nums text-sky-500">
            Up: {formatRate(snapshot?.netTxBytesPerSec)}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="text-xs text-slate-500 dark:text-slate-400">System Uptime</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatUptime(snapshot?.uptimeSeconds)}
          </div>
        </div>
      </div>

      {/* Real-Time Session Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
            CPU &amp; Memory Utilization (% — Current Session)
          </h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#94A3B8' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#94A3B8' }} />
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }} />
                <Area type="monotone" dataKey="cpu" name="CPU %" stroke="#38BDF8" fill="#38BDF8" fillOpacity={0.18} />
                <Area type="monotone" dataKey="ram" name="RAM %" stroke="#10B981" fill="#10B981" fillOpacity={0.14} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
            Network Throughput (KB/s — Current Session)
          </h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#94A3B8' }} />
                <YAxis tick={{ fontSize: 10, fill: '#94A3B8' }} />
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 12 }} />
                <Area type="monotone" dataKey="rxKbps" name="Download KB/s" stroke="#38BDF8" fill="#38BDF8" fillOpacity={0.18} />
                <Area type="monotone" dataKey="txKbps" name="Upload KB/s" stroke="#F59E0B" fill="#F59E0B" fillOpacity={0.14} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Processes & Active Connections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
            Top Running Processes ({snapshot?.processes.length || 0})
          </h2>
          <div className="mt-2 max-h-72 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-1.5 pr-2">PID</th>
                  <th className="py-1.5 pr-2">Process</th>
                  <th className="py-1.5 pr-2 text-right">CPU</th>
                  <th className="py-1.5 text-right">Memory</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 font-mono tabular-nums">
                {snapshot?.processes.map((p) => (
                  <tr key={p.pid}>
                    <td className="py-1.5 pr-2">{p.pid}</td>
                    <td className="py-1.5 pr-2 font-sans text-slate-800 dark:text-slate-200">{p.name}</td>
                    <td className="py-1.5 pr-2 text-right">{p.cpuPercent !== null ? `${p.cpuPercent}%` : '—'}</td>
                    <td className="py-1.5 text-right">{formatBytes(p.memoryBytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
            Active Network Connections ({snapshot?.activeConnections.length || 0})
          </h2>
          <div className="mt-2 max-h-72 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-1.5 pr-2">Proto</th>
                  <th className="py-1.5 pr-2">Local Endpoint</th>
                  <th className="py-1.5 pr-2">Remote Endpoint</th>
                  <th className="py-1.5">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 font-mono tabular-nums">
                {snapshot?.activeConnections.length ? (
                  snapshot.activeConnections.map((c, idx) => (
                    <tr key={idx}>
                      <td className="py-1.5 pr-2">{c.protocol}</td>
                      <td className="py-1.5 pr-2">{c.localAddress}</td>
                      <td className="py-1.5 pr-2">{c.remoteAddress}</td>
                      <td className="py-1.5 font-sans">{c.state}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="py-6 text-center font-sans text-slate-500">
                      No active socket connections returned.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
