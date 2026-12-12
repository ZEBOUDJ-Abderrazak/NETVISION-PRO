import { Fragment, useEffect, useState } from 'react';
import { CheckCircle2, Download, Play, XCircle } from 'lucide-react';
import type {
  DiagnosticTestResult,
  DiscoveredDevice,
  NetworkConfiguration,
} from '../types/netvision';
import { PageHeader } from '../components/PageHeader';

export function DiagnosticsPage({
  network,
  devices,
  history,
  running,
  onRunTest,
}: {
  network: NetworkConfiguration | null;
  devices: DiscoveredDevice[];
  history: DiagnosticTestResult[];
  running: boolean;
  onRunTest: (payload: {
    testType: 'ping' | 'dns' | 'internet' | 'traceroute' | 'tcp_port';
    target?: string;
    port?: number;
    label?: string;
  }) => Promise<void>;
}) {
  const [pingTarget, setPingTarget] = useState(network?.primaryGateway.value || '127.0.0.1');
  const [dnsTarget, setDnsTarget] = useState('cloudflare.com');
  const [traceTarget, setTraceTarget] = useState('1.1.1.1');
  const [tcpHost, setTcpHost] = useState(network?.primaryGateway.value || '127.0.0.1');
  const [tcpPort, setTcpPort] = useState('443');
  const [selectedDeviceIp, setSelectedDeviceIp] = useState(devices[0]?.ipAddress || '');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const gatewayIp = network?.primaryGateway.value;

  useEffect(() => {
    if (gatewayIp) {
      setPingTarget((prev) => (prev === '127.0.0.1' ? gatewayIp : prev));
      setTcpHost((prev) => (prev === '127.0.0.1' ? gatewayIp : prev));
    }
  }, [gatewayIp]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Network Diagnostics Center"
        subtitle="Real-time ICMP ping, DNS timing, internet reachability, route tracing, and TCP port connectivity"
        actions={
          <a
            href="/api/export/csv/diagnostic_results"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Diagnostics CSV</span>
          </a>
        }
      />

      {/* Quick Action Bar */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-3">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Ping Host or Gateway
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={pingTarget}
              onChange={(e) => setPingTarget(e.target.value)}
              placeholder="IP or hostname"
              className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={running || !pingTarget}
              onClick={() => onRunTest({ testType: 'ping', target: pingTarget })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Play className="w-3 h-3" />
              <span>Ping</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={running || !gatewayIp}
              onClick={() =>
                gatewayIp && onRunTest({ testType: 'ping', target: gatewayIp, label: `Ping Gateway (${gatewayIp})` })
              }
              className="px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              Ping Gateway {gatewayIp ? `(${gatewayIp})` : '(Unavailable)'}
            </button>
            {devices.length > 0 && (
              <div className="flex items-center gap-1">
                <select
                  value={selectedDeviceIp || devices[0]?.ipAddress}
                  onChange={(e) => setSelectedDeviceIp(e.target.value)}
                  className="px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                >
                  {devices.map((d) => (
                    <option key={d.id} value={d.ipAddress}>
                      {d.ipAddress}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={running}
                  onClick={() =>
                    onRunTest({
                      testType: 'ping',
                      target: selectedDeviceIp || devices[0]?.ipAddress,
                      label: `Ping Device (${selectedDeviceIp || devices[0]?.ipAddress})`,
                    })
                  }
                  className="px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Ping Device
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-3">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            DNS Resolution &amp; Internet Check
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={dnsTarget}
              onChange={(e) => setDnsTarget(e.target.value)}
              placeholder="Hostname (e.g. cloudflare.com)"
              className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={running || !dnsTarget}
              onClick={() => onRunTest({ testType: 'dns', target: dnsTarget })}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50 cursor-pointer shrink-0"
            >
              Test DNS
            </button>
          </div>
          <button
            type="button"
            disabled={running}
            onClick={() => onRunTest({ testType: 'internet' })}
            className="w-full px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Run Internet Connectivity Verification
          </button>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-3">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Route Trace &amp; TCP Port Test
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={traceTarget}
              onChange={(e) => setTraceTarget(e.target.value)}
              placeholder="Traceroute target"
              className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={running || !traceTarget}
              onClick={() => onRunTest({ testType: 'traceroute', target: traceTarget })}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              Trace Route
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={tcpHost}
              onChange={(e) => setTcpHost(e.target.value)}
              placeholder="Host/IP"
              className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <input
              type="number"
              min={1}
              max={65535}
              value={tcpPort}
              onChange={(e) => setTcpPort(e.target.value)}
              placeholder="Port"
              className="w-20 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={running || !tcpHost || !tcpPort}
              onClick={() => onRunTest({ testType: 'tcp_port', target: tcpHost, port: Number(tcpPort) })}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50 cursor-pointer shrink-0"
            >
              TCP Test
            </button>
          </div>
        </div>
      </div>

      {/* Diagnostic Results Table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Diagnostic Reports ({history.length})
          </h2>
          {running && <span className="text-xs text-sky-500">Executing diagnostic probe...</span>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2.5 px-4">Test Name</th>
                <th className="py-2.5 px-4">Target</th>
                <th className="py-2.5 px-4">Start / End</th>
                <th className="py-2.5 px-4">Result</th>
                <th className="py-2.5 px-4 text-right">Response Time</th>
                <th className="py-2.5 px-4">Diagnostic Conclusion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {history.length > 0 ? (
                history.map((t) => (
                  <Fragment key={t.id}>
                    <tr
                      onClick={() => setExpandedId(expandedId === t.id ? null : t.id)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                    >
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">{t.testName}</td>
                      <td className="py-2.5 px-4 font-mono">{t.target}{t.port ? `:${t.port}` : ''}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">
                        {new Date(t.startedAt).toLocaleTimeString()} – {new Date(t.completedAt).toLocaleTimeString()}
                      </td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            t.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {t.passed ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                          <span>{t.passed ? 'PASSED' : 'FAILED'}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right">
                        {t.responseTimeMs !== null ? `${t.responseTimeMs} ms` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                        {t.conclusion}
                        {t.errorDetails && (
                          <div className="text-[11px] text-rose-500 mt-0.5">{t.errorDetails}</div>
                        )}
                      </td>
                    </tr>
                    {expandedId === t.id && (
                      <tr className="bg-slate-50 dark:bg-slate-950/70">
                        <td colSpan={6} className="p-4">
                          <div className="text-[11px] font-medium text-slate-500 mb-1">Raw Diagnostic Output</div>
                          <pre className="text-xs font-mono whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                            {t.rawOutput || t.details}
                          </pre>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    No diagnostic tests run yet. Choose any connectivity test above to begin.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
