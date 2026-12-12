import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  DiscoveredDevice,
  DiscoveryScanRecord,
  NetworkConfiguration,
  NmapStatus,
  ScanProfileId,
} from '../types/netvision';
import { PageHeader } from '../components/PageHeader';
import { FieldValue, PropertyRow } from '../components/FieldDisplay';

const PROFILES: Array<{
  id: ScanProfileId;
  title: string;
  desc: string;
  warning?: string;
}> = [
  {
    id: 'basic_discovery',
    title: 'Profile 1 — Basic Discovery',
    desc: 'Host discovery (-sn) to identify live devices on the target subnet with minimal traffic.',
  },
  {
    id: 'standard_inventory',
    title: 'Profile 2 — Standard Inventory',
    desc: 'Host discovery plus top common ports inventory on authorized local hosts.',
  },
  {
    id: 'service_identification',
    title: 'Profile 3 — Service Identification',
    desc: 'Identify accessible TCP services and banner versions (-sV) on explicitly authorized devices.',
  },
  {
    id: 'advanced_diagnostics',
    title: 'Profile 4 — Advanced Diagnostics',
    desc: 'Service versions, OS fingerprinting (-O), and route tracing (--traceroute).',
    warning: 'Requires explicit authorization and Administrator/root privileges with Npcap for OS fingerprinting.',
  },
];

export function NetworkDiscoveryPage({
  nmapStatus,
  network,
  latestScan,
  scanning,
  scanError,
  onRetryNmap,
  onRunScan,
  onSelectDevice,
}: {
  nmapStatus: NmapStatus | null;
  network: NetworkConfiguration | null;
  latestScan: DiscoveryScanRecord | null;
  scanning: boolean;
  scanError: string | null;
  onRetryNmap: () => void;
  onRunScan: (req: {
    target: string;
    excludedIps: string[];
    profile: ScanProfileId;
    authorizeExternal: boolean;
    authorizeAggressive: boolean;
  }) => Promise<void>;
  onSelectDevice: (dev: DiscoveredDevice) => void;
}) {
  const detectedSubnet = network?.primarySubnetCidr.value || network?.primaryLocalIp.value || '127.0.0.1';
  const [target, setTarget] = useState<string>(detectedSubnet);
  const [targetTouched, setTargetTouched] = useState(false);
  const [excludedText, setExcludedText] = useState<string>('');
  const [profile, setProfile] = useState<ScanProfileId>('basic_discovery');
  const [authorizeExternal, setAuthorizeExternal] = useState(false);
  const [authorizeAggressive, setAuthorizeAggressive] = useState(false);

  useEffect(() => {
    if (!targetTouched && detectedSubnet && detectedSubnet !== '127.0.0.1') {
      setTarget(detectedSubnet);
    }
  }, [detectedSubnet, targetTouched]);

  const handleUseDetectedSubnet = () => {
    setTargetTouched(false);
    if (network?.primarySubnetCidr.value) setTarget(network.primarySubnetCidr.value);
    else if (network?.primaryLocalIp.value) setTarget(network.primaryLocalIp.value);
  };

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    const excludedIps = excludedText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    await onRunScan({
      target,
      excludedIps,
      profile,
      authorizeExternal,
      authorizeAggressive,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Network Discovery & Nmap Engine"
        subtitle={
          nmapStatus?.installed
            ? `Nmap v${nmapStatus.version} verified at ${nmapStatus.executablePath}`
            : 'Nmap not installed — native OS discovery fallback active'
        }
        collectedAt={nmapStatus?.checkedAt}
        actions={
          <button
            type="button"
            onClick={onRetryNmap}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Nmap Detection</span>
          </button>
        }
      />

      {/* Nmap Detection & Official Installation Card */}
      <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {nmapStatus?.installed ? (
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-500" />
              )}
              <span>
                {nmapStatus?.installed
                  ? `Nmap Ready (Version ${nmapStatus.version})`
                  : 'Nmap Executable Not Detected'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {nmapStatus?.permissionNotes}
            </p>
            {nmapStatus?.installed ? (
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Executable: {nmapStatus.executablePath}
              </div>
            ) : (
              <div className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <div className="font-medium text-slate-800 dark:text-slate-200">
                  Official Installation Steps (never installs silently):
                </div>
                <ol className="space-y-1 list-none text-slate-500 dark:text-slate-400">
                  {nmapStatus?.installInstructions.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            )}
          </div>

          {!nmapStatus?.installed && (
            <div className="flex flex-col gap-2 shrink-0">
              <a
                href={nmapStatus?.downloadUrl || 'https://nmap.org/download.html'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white whitespace-nowrap"
              >
                <span>Download Official Nmap</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                Source: nmap.org/download.html
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Discovery Configuration Form */}
      <form
        onSubmit={handleStart}
        className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Authorized Target &amp; Scan Profile
          </h2>
          <button
            type="button"
            onClick={handleUseDetectedSubnet}
            className="text-xs text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
          >
            Use Detected Subnet ({detectedSubnet})
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Target IP, CIDR Subnet, or Range
            </label>
            <input
              type="text"
              value={target}
              onChange={(e) => {
                setTargetTouched(true);
                setTarget(e.target.value);
              }}
              placeholder="e.g. 192.168.1.0/24 or 192.168.1.10-50"
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Exclude Specific IPs (comma-separated, optional)
            </label>
            <input
              type="text"
              value={excludedText}
              onChange={(e) => setExcludedText(e.target.value)}
              placeholder="e.g. 192.168.1.1, 192.168.1.254"
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {PROFILES.map((p) => (
            <label
              key={p.id}
              className={`p-3.5 rounded-lg border cursor-pointer transition-colors ${
                profile === p.id
                  ? 'border-sky-500 bg-sky-500/5'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center gap-2">
                <input
                  type="radio"
                  name="scanProfile"
                  checked={profile === p.id}
                  onChange={() => setProfile(p.id)}
                  className="accent-sky-500"
                />
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {p.title}
                </span>
              </div>
              <p className="mt-1 pl-5 text-xs text-slate-500 dark:text-slate-400">{p.desc}</p>
              {p.warning && (
                <p className="mt-1 pl-5 text-[11px] text-amber-600 dark:text-amber-400">{p.warning}</p>
              )}
            </label>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={authorizeExternal}
                onChange={(e) => setAuthorizeExternal(e.target.checked)}
                className="accent-sky-500"
              />
              <span>Authorize external/non-private target scanning (required only for public IPs)</span>
            </label>
            {profile === 'advanced_diagnostics' && (
              <label className="flex items-center gap-2 cursor-pointer text-amber-600 dark:text-amber-400">
                <input
                  type="checkbox"
                  checked={authorizeAggressive}
                  onChange={(e) => setAuthorizeAggressive(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>Confirm explicit authorization for Profile 4 OS fingerprinting &amp; traceroute</span>
              </label>
            )}
          </div>

          <button
            type="submit"
            disabled={scanning}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{scanning ? 'Scanning Network...' : 'Run Authorized Scan'}</span>
          </button>
        </div>

        {scanError && (
          <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-400">
            {scanError}
          </div>
        )}
      </form>

      {/* Latest Scan Summary & Limitations */}
      {latestScan && (
        <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Latest Discovery Results — {latestScan.target}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {latestScan.methodology} · {latestScan.devicesFound} device(s) in {(latestScan.durationMs / 1000).toFixed(2)}s
              </p>
            </div>
            <a
              href="/api/export/csv/discovered_devices"
              className="inline-flex items-center gap-1.5 text-xs text-sky-600 dark:text-sky-400 hover:underline"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Devices CSV</span>
            </a>
          </div>

          {latestScan.limitations.length > 0 && (
            <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/5 text-xs text-amber-700 dark:text-amber-300 space-y-1">
              <div className="font-medium">Scan Limitations &amp; Notices</div>
              {latestScan.limitations.map((lim, i) => (
                <div key={i}>• {lim}</div>
              ))}
            </div>
          )}

          {latestScan.devices.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3">IP Address</th>
                    <th className="py-2 pr-3">Hostname</th>
                    <th className="py-2 pr-3">MAC Address</th>
                    <th className="py-2 pr-3">Device Type</th>
                    <th className="py-2 pr-3">RTT</th>
                    <th className="py-2 text-right">Open Ports</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {latestScan.devices.map((d) => (
                    <tr
                      key={d.id}
                      onClick={() => onSelectDevice(d)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                    >
                      <td className="py-2.5 pr-3 font-mono tabular-nums font-medium text-sky-600 dark:text-sky-400">
                        {d.ipAddress}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-200">
                        {d.hostname.value || 'Not resolved'}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-slate-600 dark:text-slate-300">
                        {d.macAddress.value || 'Unavailable'}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-200">
                        {d.deviceType} <span className="text-slate-400">({d.classificationConfidence})</span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {d.responseTimeMs.value !== null ? `${d.responseTimeMs.value} ms` : '—'}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {d.openPorts.map((p) => p.port).join(', ') || 'None'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export function DiscoveredDevicesPage({
  devices,
  selectedDevice,
  onSelectDevice,
  onScanSingleDevice,
  onRefresh,
  scanning,
}: {
  devices: DiscoveredDevice[];
  selectedDevice: DiscoveredDevice | null;
  onSelectDevice: (dev: DiscoveredDevice | null) => void;
  onScanSingleDevice: (ip: string) => void;
  onRefresh: () => void;
  scanning: boolean;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [sortBy, setSortBy] = useState<'ip' | 'type' | 'ports'>('ip');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = devices.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (!q) return true;
      return (
        d.ipAddress.toLowerCase().includes(q) ||
        (d.hostname.value || '').toLowerCase().includes(q) ||
        (d.macAddress.value || '').toLowerCase().includes(q) ||
        (d.vendor.value || '').toLowerCase().includes(q) ||
        d.deviceType.toLowerCase().includes(q)
      );
    });
    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'ip') {
        cmp = a.ipAddress.localeCompare(b.ipAddress, undefined, { numeric: true });
      } else if (sortBy === 'type') {
        cmp = a.deviceType.localeCompare(b.deviceType);
      } else {
        cmp = a.openPorts.length - b.openPorts.length;
      }
      return sortAsc ? cmp : -cmp;
    });
    return list;
  }, [devices, search, statusFilter, sortBy, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const toggleSort = (col: 'ip' | 'type' | 'ports') => {
    if (sortBy === col) setSortAsc(!sortAsc);
    else {
      setSortBy(col);
      setSortAsc(true);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Discovered Devices"
        subtitle={`${devices.length} total recorded device(s) from genuine network discovery`}
        onRefresh={onRefresh}
        actions={
          <a
            href="/api/export/csv/discovered_devices"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </a>
        }
      />

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search IP, hostname, MAC, vendor, or type..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/70">
          {(['all', 'online', 'offline'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatusFilter(st);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs rounded-md capitalize cursor-pointer ${
                statusFilter === st
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Devices Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium">
                <button type="button" onClick={() => toggleSort('ip')} className="inline-flex items-center gap-1 cursor-pointer">
                  <span>IP Address</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 px-4 font-medium">Hostname</th>
              <th className="py-3 px-4 font-medium">MAC Address</th>
              <th className="py-3 px-4 font-medium">Manufacturer</th>
              <th className="py-3 px-4 font-medium">
                <button type="button" onClick={() => toggleSort('type')} className="inline-flex items-center gap-1 cursor-pointer">
                  <span>Device Type</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 px-4 font-medium">Operating System</th>
              <th className="py-3 px-4 font-medium text-right">
                <button type="button" onClick={() => toggleSort('ports')} className="inline-flex items-center gap-1 cursor-pointer">
                  <span>Open Ports</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 px-4 font-medium">Last Seen</th>
              <th className="py-3 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {paged.length > 0 ? (
              paged.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-medium">
                    <span className={d.status === 'online' ? 'text-emerald-500' : 'text-slate-400'}>
                      {d.status === 'online' ? 'Online' : 'Offline'}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums">
                    <button
                      type="button"
                      onClick={() => onSelectDevice(d)}
                      className="text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                    >
                      {d.ipAddress}
                    </button>
                  </td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-200">{d.hostname.value || 'Not available'}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {d.macAddress.value || 'Not available'}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{d.vendor.value || 'Not available'}</td>
                  <td className="py-3 px-4 text-slate-800 dark:text-slate-200">{d.deviceType}</td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                    {d.osGuess.value ? `${d.osGuess.value} (Inferred)` : 'Not scanned'}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-700 dark:text-slate-200">
                    {d.openPorts.length > 0 ? d.openPorts.map((p) => p.port).join(', ') : '0'}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {new Date(d.lastDiscoveredAt).toLocaleTimeString()}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => onSelectDevice(d)}
                      className="text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      Details
                    </button>
                    <button
                      type="button"
                      disabled={scanning}
                      onClick={() => onScanSingleDevice(d.ipAddress)}
                      className="text-slate-600 dark:text-slate-300 hover:underline disabled:opacity-50 cursor-pointer"
                    >
                      Scan
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={10} className="py-10 text-center text-slate-500 dark:text-slate-400">
                  {devices.length === 0
                    ? 'No discovered devices recorded yet. Run an authorized scan in Network Discovery.'
                    : 'No devices match your current search/filter.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            Page {page} of {totalPages} ({filtered.length} device(s))
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Device Detail Modal/Drawer */}
      {selectedDevice && (
        <DeviceDetailPanel
          device={selectedDevice}
          scanning={scanning}
          onClose={() => onSelectDevice(null)}
          onRescan={() => onScanSingleDevice(selectedDevice.ipAddress)}
        />
      )}
    </div>
  );
}

export function DeviceDetailPanel({
  device,
  scanning,
  onClose,
  onRescan,
}: {
  device: DiscoveredDevice;
  scanning: boolean;
  onClose: () => void;
  onRescan: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
      <div className="w-full max-w-2xl h-full overflow-y-auto bg-white dark:bg-[#0B1120] border-l border-slate-200 dark:border-slate-800 p-6 space-y-6">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold font-mono text-slate-900 dark:text-slate-100">
              {device.ipAddress}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {device.deviceType} · Confidence: {device.classificationConfidence} · {device.status.toUpperCase()}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={scanning}
              onClick={onRescan}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50 cursor-pointer"
            >
              {scanning ? 'Scanning...' : 'Service Scan Host'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              aria-label="Close detail panel"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Identification &amp; Evidence
          </h3>
          <PropertyRow label="IP Address" field={{ value: device.ipAddress, status: 'collected' }} />
          <PropertyRow label="Hostname" field={device.hostname} />
          <PropertyRow label="Reverse DNS (PTR)" field={device.reverseDns} />
          <PropertyRow label="MAC Address" field={device.macAddress} />
          <PropertyRow label="Vendor / Manufacturer" field={device.vendor} mono={false} />
          <PropertyRow label="Detection Method" field={{ value: device.detectionMethod, status: 'collected' }} mono={false} />
          <PropertyRow label="Response Time" field={device.responseTimeMs} formatter={(v) => `${v} ms`} />
          <PropertyRow label="OS Fingerprint" field={device.osGuess} mono={false} />
          <div className="py-2 text-xs text-slate-500 dark:text-slate-400">
            <strong>Classification Evidence:</strong> {device.classificationEvidence}
          </div>
        </section>

        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Discovery History
          </h3>
          <div className="grid grid-cols-2 gap-4 text-xs font-mono">
            <div>
              <div className="text-slate-500 font-sans">First Discovered</div>
              <div className="mt-0.5 text-slate-900 dark:text-slate-100">
                {new Date(device.firstDiscoveredAt).toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-slate-500 font-sans">Last Discovered</div>
              <div className="mt-0.5 text-slate-900 dark:text-slate-100">
                {new Date(device.lastDiscoveredAt).toLocaleString()}
              </div>
            </div>
          </div>
        </section>

        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Open Ports &amp; Services ({device.openPorts.length})
          </h3>
          {device.openPorts.length > 0 ? (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-2">Port</th>
                  <th className="py-2 pr-2">Service</th>
                  <th className="py-2 pr-2">Product</th>
                  <th className="py-2">Version</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 font-mono">
                {device.openPorts.map((p, idx) => (
                  <tr key={idx}>
                    <td className="py-2 pr-2">{p.port}/{p.protocol}</td>
                    <td className="py-2 pr-2">{p.service}</td>
                    <td className="py-2 pr-2 font-sans">{p.product || '—'}</td>
                    <td className="py-2">{p.version || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No open ports recorded (either host has no open ports in scanned range or only host discovery was executed).
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

export function PortsServicesPage({ devices }: { devices: DiscoveredDevice[] }) {
  const rows = useMemo(() => {
    const out: Array<{
      ip: string;
      hostname: string;
      port: number;
      protocol: string;
      service: string;
      product: string;
      version: string;
      engine: string;
    }> = [];
    for (const d of devices) {
      for (const p of d.openPorts) {
        out.push({
          ip: d.ipAddress,
          hostname: d.hostname.value || '—',
          port: p.port,
          protocol: p.protocol,
          service: p.service,
          product: p.product || '—',
          version: p.version || '—',
          engine: d.scanSource,
        });
      }
    }
    return out;
  }, [devices]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Port & Service Inventory"
        subtitle={`${rows.length} open port(s) / service(s) identified across discovered devices`}
        actions={
          <div className="flex gap-2">
            <a
              href="/api/export/csv/open_ports"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Ports CSV</span>
            </a>
            <a
              href="/api/export/csv/services"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-sky-600 text-white"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Services CSV</span>
            </a>
          </div>
        }
      />

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-3 px-4">Host IP</th>
              <th className="py-3 px-4">Hostname</th>
              <th className="py-3 px-4">Port / Proto</th>
              <th className="py-3 px-4">Service</th>
              <th className="py-3 px-4">Product</th>
              <th className="py-3 px-4">Version</th>
              <th className="py-3 px-4">Source</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 font-mono">
            {rows.length > 0 ? (
              rows.map((r, i) => (
                <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 text-sky-600 dark:text-sky-400">{r.ip}</td>
                  <td className="py-2.5 px-4 font-sans text-slate-700 dark:text-slate-200">{r.hostname}</td>
                  <td className="py-2.5 px-4 tabular-nums">{r.port}/{r.protocol}</td>
                  <td className="py-2.5 px-4">{r.service}</td>
                  <td className="py-2.5 px-4 font-sans">{r.product}</td>
                  <td className="py-2.5 px-4">{r.version}</td>
                  <td className="py-2.5 px-4 font-sans text-slate-500">{r.engine}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={7} className="py-10 text-center font-sans text-slate-500 dark:text-slate-400">
                  No open ports or services have been recorded yet. Run Profile 2, 3, or 4 in Network Discovery.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ScanHistoryPage({
  scans,
  onSelectScan,
}: {
  scans: DiscoveryScanRecord[];
  onSelectScan: (scan: DiscoveryScanRecord) => void;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Scan History"
        subtitle={`${scans.length} persisted network discovery scan(s) stored in local SQLite database`}
      />

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-3 px-4">Timestamp</th>
              <th className="py-3 px-4">Target</th>
              <th className="py-3 px-4">Profile</th>
              <th className="py-3 px-4">Engine</th>
              <th className="py-3 px-4 text-right">Devices</th>
              <th className="py-3 px-4 text-right">Duration</th>
              <th className="py-3 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {scans.length > 0 ? (
              scans.map((s) => (
                <tr
                  key={s.id}
                  onClick={() => onSelectScan(s)}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                >
                  <td className="py-3 px-4 font-mono tabular-nums">{new Date(s.startedAt).toLocaleString()}</td>
                  <td className="py-3 px-4 font-mono text-sky-600 dark:text-sky-400">{s.target}</td>
                  <td className="py-3 px-4">{s.profile}</td>
                  <td className="py-3 px-4">{s.engineUsed}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right">{s.devicesFound}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right">{(s.durationMs / 1000).toFixed(2)}s</td>
                  <td className="py-3 px-4">{s.status}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={7} className="py-10 text-center text-slate-500 dark:text-slate-400">
                  No scans recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
