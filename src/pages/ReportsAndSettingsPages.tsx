import { useState } from 'react';
import { CheckCircle2, Download, FileJson, FileSpreadsheet, FileText, Play, Shield, Trash2, XCircle } from 'lucide-react';
import type { AutomatedTestSuiteReport } from '../types/netvision';
import { api } from '../services/api';
import { PageHeader } from '../components/PageHeader';

const CSV_EXPORTS: Array<{ kind: string; label: string; desc: string }> = [
  { kind: 'computer_inventory', label: 'Computer Inventory', desc: 'OS, BIOS, motherboard, hostname, user, privileges' },
  { kind: 'hardware_inventory', label: 'Hardware Inventory', desc: 'CPU, RAM, physical disks, GPUs' },
  { kind: 'network_adapters', label: 'Network Adapters', desc: 'Interfaces, MACs, drivers, link speeds' },
  { kind: 'ip_configuration', label: 'IP Configuration', desc: 'IPv4, netmasks, gateways, DHCP, IPv6' },
  { kind: 'dns_information', label: 'DNS Information', desc: 'Primary/secondary DNS, suffixes, search domains' },
  { kind: 'routing_table', label: 'Routing Table', desc: 'Active and persistent kernel routes' },
  { kind: 'arp_table', label: 'ARP Table', desc: 'IP-to-MAC neighbor discovery cache' },
  { kind: 'discovered_devices', label: 'Discovered Devices', desc: 'Discovered hosts, classifications, RTT' },
  { kind: 'open_ports', label: 'Open Ports', desc: 'Detected open TCP/UDP ports per host' },
  { kind: 'services', label: 'Services', desc: 'Identified service names, products, and versions' },
  { kind: 'diagnostic_results', label: 'Diagnostic Results', desc: 'Ping, DNS, traceroute, and TCP check log' },
];

export function ReportsExportsPage() {
  const [testReport, setTestReport] = useState<AutomatedTestSuiteReport | null>(null);
  const [runningTests, setRunningTests] = useState(false);

  const handleRunTests = async () => {
    setRunningTests(true);
    try {
      const report = await api.runAutomatedTests();
      setTestReport(report);
    } finally {
      setRunningTests(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports, Exports & Automated Verification"
        subtitle="Generate genuine UTF-8 PDF, CSV, and JSON reports directly from collected system & network records"
      />

      {/* Primary PDF & JSON Export */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <FileText className="w-4 h-4 text-sky-500" />
              <span>Technical PDF Report (16 Sections)</span>
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Includes cover page, computer &amp; OS identification, hardware inventory, network adapters, IP/DNS/routing configuration, discovery summary, devices, open ports/services, connectivity diagnostics, methodology, and collection limitations.
            </p>
          </div>
          <a
            href="/api/export/pdf"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white w-fit"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Technical PDF</span>
          </a>
        </section>

        <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <FileJson className="w-4 h-4 text-sky-500" />
              <span>Complete Structured JSON Export</span>
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Exports the complete UTF-8 structured telemetry bundle (system, hardware, network, Nmap status, latest discovery scan, and diagnostic history) preserving original field status metadata.
            </p>
          </div>
          <a
            href="/api/export/json"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 w-fit"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Full JSON</span>
          </a>
        </section>
      </div>

      {/* 11 Separate CSV Exports */}
      <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
          <FileSpreadsheet className="w-4 h-4 text-sky-500" />
          <span>Individual CSV Exports (UTF-8)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {CSV_EXPORTS.map((item) => (
            <a
              key={item.kind}
              href={`/api/export/csv/${item.kind}`}
              className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-sky-500/60 transition-colors flex items-start justify-between gap-3"
            >
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{item.label}</div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{item.desc}</div>
              </div>
              <Download className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
            </a>
          ))}
        </div>
      </section>

      {/* Automated Integration & Unit Test Suite Runner */}
      <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Automated Diagnostics &amp; Export Verification Suite (24 Checks)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Executes live system, hardware, network, Nmap, subnet calculation, export, and security guardrail tests.
            </p>
          </div>
          <button
            type="button"
            disabled={runningTests}
            onClick={handleRunTests}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{runningTests ? 'Running Test Suite...' : 'Run All 24 Tests'}</span>
          </button>
        </div>

        {testReport && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-6 text-xs font-mono tabular-nums">
              <span>Total: <strong>{testReport.total}</strong></span>
              <span className="text-emerald-500">Passed: <strong>{testReport.passed}</strong></span>
              <span className="text-rose-500">Failed: <strong>{testReport.failed}</strong></span>
              <span className="text-amber-500">Skipped: <strong>{testReport.skipped}</strong></span>
              <span className="text-slate-500">Run At: {new Date(testReport.runAt).toLocaleString()}</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3">Test</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3 text-right">Duration</th>
                    <th className="py-2">Result / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {testReport.results.map((r, i) => (
                    <tr key={i}>
                      <td className="py-2 pr-3 font-medium text-slate-900 dark:text-slate-100">{r.name}</td>
                      <td className="py-2 pr-3 text-slate-500">{r.category}</td>
                      <td className="py-2 pr-3 font-medium">
                        <span
                          className={`inline-flex items-center gap-1 ${
                            r.status === 'passed'
                              ? 'text-emerald-500'
                              : r.status === 'failed'
                                ? 'text-rose-500'
                                : 'text-amber-500'
                          }`}
                        >
                          {r.status === 'passed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : r.status === 'failed' ? (
                            <XCircle className="w-3.5 h-3.5" />
                          ) : null}
                          <span>{r.status.toUpperCase()}</span>
                        </span>
                      </td>
                      <td className="py-2 pr-3 font-mono tabular-nums text-right">{r.durationMs} ms</td>
                      <td className="py-2 text-slate-600 dark:text-slate-300">{r.message || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function SettingsPage({
  theme,
  onToggleTheme,
  includePublicIp,
  onTogglePublicIp,
  monitorIntervalMs,
  onChangeInterval,
  onClearHistory,
}: {
  theme: 'dark' | 'light';
  onToggleTheme: (next: 'dark' | 'light') => void;
  includePublicIp: boolean;
  onTogglePublicIp: (next: boolean) => void;
  monitorIntervalMs: number;
  onChangeInterval: (ms: number) => void;
  onClearHistory: () => Promise<void>;
}) {
  const [clearing, setClearing] = useState(false);
  const [clearedMsg, setClearedMsg] = useState<string | null>(null);

  const handleClear = async () => {
    setClearing(true);
    try {
      await onClearHistory();
      setClearedMsg('Local SQLite scan and diagnostic history cleared.');
      setTimeout(() => setClearedMsg(null), 3000);
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings & Security Policies"
        subtitle="Configure theme, monitoring cadence, public IP resolution, and local SQLite retention"
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
            Application Preferences
          </h2>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">Interface Theme</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Enterprise Dark Slate or High-Contrast Light</div>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => onToggleTheme('dark')}
                className={`px-3 py-1 text-xs rounded-md cursor-pointer ${
                  theme === 'dark' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium' : 'text-slate-500'
                }`}
              >
                Dark
              </button>
              <button
                type="button"
                onClick={() => onToggleTheme('light')}
                className={`px-3 py-1 text-xs rounded-md cursor-pointer ${
                  theme === 'light' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium' : 'text-slate-500'
                }`}
              >
                Light
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">Optional Public IP Detection</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Queries api.ipify.org when refreshing network config to separate public IP from local LAN IP
              </div>
            </div>
            <input
              type="checkbox"
              checked={includePublicIp}
              onChange={(e) => onTogglePublicIp(e.target.checked)}
              className="w-4 h-4 accent-sky-500 cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">Default Monitoring Interval</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Sampling cadence on the System Monitoring page</div>
            </div>
            <select
              value={monitorIntervalMs}
              onChange={(e) => onChangeInterval(Number(e.target.value))}
              className="px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value={2000}>2 seconds</option>
              <option value={3000}>3 seconds</option>
              <option value={5000}>5 seconds</option>
              <option value={10000}>10 seconds</option>
            </select>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">Clear Persisted History</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Removes saved scans, known devices, and diagnostic logs from netvision.db
              </div>
            </div>
            <button
              type="button"
              disabled={clearing}
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{clearing ? 'Clearing...' : 'Clear Database'}</span>
            </button>
          </div>
          {clearedMsg && <div className="text-xs text-emerald-500">{clearedMsg}</div>}
        </section>

        <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
            <Shield className="w-4 h-4 text-sky-500" />
            <span>Security &amp; Privilege Boundaries</span>
          </div>
          <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <li>• Standard user privileges are used wherever possible; elevation is never requested silently.</li>
            <li>• NETVISION PRO never modifies IP addresses, DNS settings, routes, firewall rules, or Windows Defender.</li>
            <li>• Wi-Fi passwords and stored credentials are never collected or displayed.</li>
            <li>• All Nmap and OS commands use validated arguments via execFile with zero shell interpolation.</li>
            <li>• External public IP scans and aggressive OS/traceroute profiles require explicit opt-in confirmation.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
