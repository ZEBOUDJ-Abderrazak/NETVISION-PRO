import { ArrowRight, Play, ShieldAlert, ShieldCheck, Radar } from 'lucide-react';
import type {
  DiscoveryScanRecord,
  HardwareInventory,
  NetworkConfiguration,
  NmapStatus,
  SystemIdentity,
} from '../types/netvision';
import { formatBytes, formatUptime } from '../services/api';
import { PageHeader } from '../components/PageHeader';
import { FieldValue } from '../components/FieldDisplay';

export function OverviewPage({
  system,
  hardware,
  network,
  nmapStatus,
  latestScan,
  loading,
  scanning,
  onRefreshAll,
  onQuickSubnetScan,
  onNavigate,
}: {
  system: SystemIdentity | null;
  hardware: HardwareInventory | null;
  network: NetworkConfiguration | null;
  nmapStatus: NmapStatus | null;
  latestScan: DiscoveryScanRecord | null;
  loading: boolean;
  scanning: boolean;
  onRefreshAll: () => void;
  onQuickSubnetScan: () => void;
  onNavigate: (page: string) => void;
}) {
  const subnet = network?.primarySubnetCidr.value || network?.primaryLocalIp.value;

  return (
    <div className="space-y-6">
      <PageHeader
        title="System & Network Overview"
        subtitle={
          system
            ? `${system.hostname.value || 'Host'} · ${system.osName.value || system.platform}`
            : 'Collecting host telemetry...'
        }
        collectedAt={network?.collectedAt || system?.collectedAt}
        onRefresh={onRefreshAll}
        loading={loading}
        actions={
          <button
            type="button"
            onClick={onQuickSubnetScan}
            disabled={scanning || !subnet}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{scanning ? 'Scanning Subnet...' : subnet ? `Scan ${subnet}` : 'No Active Subnet'}</span>
          </button>
        }
      />

      {/* Primary KPI Grid — all calculated from real collected data */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Local IPv4 &amp; Subnet</div>
          <div className="mt-1.5">
            <FieldValue field={network?.primaryLocalIp} />
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {network?.primarySubnetCidr.value ? `Subnet ${network.primarySubnetCidr.value}` : 'Subnet unavailable'}
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Default Gateway &amp; DNS</div>
          <div className="mt-1.5">
            <FieldValue field={network?.primaryGateway} />
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            DNS: {network?.primaryDnsServers.length ? network.primaryDnsServers.join(', ') : 'Not available'}
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Public IPv4 (External)</div>
          <div className="mt-1.5">
            <FieldValue field={network?.publicNetwork.ipv4} />
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Adapter: {network?.activeAdapterName.value || 'Not available'}
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Discovery Engine</div>
          <div className="mt-1.5 flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
            {nmapStatus?.installed ? (
              <>
                <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>Nmap v{nmapStatus.version}</span>
              </>
            ) : (
              <>
                <Radar className="w-4 h-4 text-amber-500 shrink-0" />
                <span>Native Fallback Active</span>
              </>
            )}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {nmapStatus?.installed
              ? 'Nmap binary verified'
              : 'Nmap not installed — click Discovery to install'}
          </div>
        </div>
      </div>

      {/* Host & Scan Summary Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-5 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Host Machine Identity
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('computer')}
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                <span>Inspect Computer</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <dl className="mt-3 space-y-2.5 text-xs">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Operating System</dt>
                <dd className="font-mono tabular-nums text-right text-slate-900 dark:text-slate-100">
                  {system?.osName.value || 'Not available'} {system?.osEdition.value ? `(${system.osEdition.value})` : ''}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Version / Build</dt>
                <dd className="font-mono tabular-nums text-right text-slate-900 dark:text-slate-100">
                  {system?.osVersion.value || 'Not available'} · {system?.osBuild.value || 'N/A'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Hardware Model</dt>
                <dd className="font-mono text-right text-slate-900 dark:text-slate-100">
                  {system?.manufacturer.value || 'Not available'} {system?.model.value || ''}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Processor</dt>
                <dd className="font-mono tabular-nums text-right text-slate-900 dark:text-slate-100 truncate max-w-[260px]">
                  {hardware?.cpu.model.value || 'Not available'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Installed Memory</dt>
                <dd className="font-mono tabular-nums text-right text-slate-900 dark:text-slate-100">
                  {formatBytes(hardware?.memory.totalBytes.value)} ({hardware?.memory.utilizationPercent.value ?? '—'}% used)
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Uptime &amp; Privileges</dt>
                <dd className="font-mono tabular-nums text-right text-slate-900 dark:text-slate-100">
                  {formatUptime(system?.uptimeSeconds.value)} · {system?.isAdmin.value ? 'Elevated' : 'Standard User'}
                </dd>
              </div>
            </dl>
          </div>

          {system && system.isAdmin.value === false && (
            <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Running with standard user privileges. Some deep probes (Nmap OS detection `-O`, raw SYN scans, thermal sensors) require elevation.
              </span>
            </div>
          )}
        </section>

        <section className="lg:col-span-7 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Network Discovery Statistics
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('devices')}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              <span>All Discovered Devices</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {latestScan ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 py-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Devices Discovered</div>
                  <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {latestScan.devicesFound}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Online / Offline</div>
                  <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    <span className="text-emerald-500">{latestScan.devicesOnline}</span>
                    <span className="text-slate-400 mx-1">/</span>
                    <span className="text-slate-500">{latestScan.devicesOffline}</span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Identified MACs</div>
                  <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {latestScan.devicesWithMac}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Hosts w/ Open Ports</div>
                  <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {latestScan.devicesWithOpenPorts}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Scan Duration</div>
                  <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {(latestScan.durationMs / 1000).toFixed(2)}s
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Last Scan</div>
                  <div className="mt-1 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {new Date(latestScan.completedAt).toLocaleString()}
                  </div>
                </div>
              </div>

              <div className="mt-3 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                <span>Target: <strong className="font-mono text-slate-700 dark:text-slate-200">{latestScan.target}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Engine: <strong className="text-slate-700 dark:text-slate-200">{latestScan.engineUsed}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Profile: <strong className="text-slate-700 dark:text-slate-200">{latestScan.profile}</strong></span>
              </div>

              {latestScan.devices.length > 0 ? (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <th className="py-2 pr-3 font-medium">IP Address</th>
                        <th className="py-2 pr-3 font-medium">Hostname</th>
                        <th className="py-2 pr-3 font-medium">MAC / Vendor</th>
                        <th className="py-2 pr-3 font-medium">Type</th>
                        <th className="py-2 text-right font-medium">Ports</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                      {latestScan.devices.slice(0, 6).map((dev) => (
                        <tr key={dev.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2 pr-3 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {dev.ipAddress}
                          </td>
                          <td className="py-2 pr-3 text-slate-600 dark:text-slate-300 truncate max-w-[160px]">
                            {dev.hostname.value || 'Not resolved'}
                          </td>
                          <td className="py-2 pr-3 font-mono text-slate-600 dark:text-slate-300">
                            {dev.macAddress.value || 'Unavailable'}
                          </td>
                          <td className="py-2 pr-3 text-slate-700 dark:text-slate-200">{dev.deviceType}</td>
                          <td className="py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {dev.openPorts.length}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                  Zero live hosts responded in the latest scan. {latestScan.limitations[0] || ''}
                </div>
              )}
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Not yet scanned
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md">
                No network discovery scan has been run yet. Click &ldquo;Scan {subnet || 'Subnet'}&rdquo; above or open Network Discovery to configure an authorized scan.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('discovery')}
                className="mt-4 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Open Network Discovery
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
