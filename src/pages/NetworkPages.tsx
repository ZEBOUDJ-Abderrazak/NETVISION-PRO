import { useState } from 'react';
import { Check, Copy, Download, Wifi, Network } from 'lucide-react';
import type { NetworkAdapterInfo, NetworkConfiguration } from '../types/netvision';
import { copyToClipboard } from '../services/api';
import { PageHeader } from '../components/PageHeader';
import { FieldValue, PropertyRow } from '../components/FieldDisplay';

function formatIpconfigText(net: NetworkConfiguration): string {
  const lines: string[] = [
    'NETVISION PRO — Complete Network Configuration (ipconfig /all equivalent)',
    `Collected At: ${net.collectedAt}`,
    `Collector: ${net.collectorStrategy}`,
    `Active Adapter: ${net.activeAdapterName.value || 'Not available'}`,
    `Local IPv4: ${net.primaryLocalIp.value || 'Not available'}`,
    `Subnet CIDR: ${net.primarySubnetCidr.value || 'Not available'}`,
    `Default Gateway: ${net.primaryGateway.value || 'Not available'}`,
    `Public IPv4 (External): ${net.publicNetwork.ipv4.value || net.publicNetwork.ipv4.reason || 'Not available'}`,
    `Public IPv6 (External): ${net.publicNetwork.ipv6.value || net.publicNetwork.ipv6.reason || 'Not available'}`,
    '',
  ];

  for (const a of net.adapters) {
    lines.push(`=== Adapter: ${a.name}${a.isActivePrimary ? ' [PRIMARY]' : ''} ===`);
    lines.push(`  Description . . . . . . : ${a.description.value || 'Not available'}`);
    lines.push(`  Physical Address (MAC)  : ${a.macAddress.value || a.macAddress.reason || 'Not available'}`);
    lines.push(`  Status / Speed  . . . . : ${a.connectionStatus.value || 'Unknown'} / ${a.linkSpeedMbps.value ? `${a.linkSpeedMbps.value} Mbps` : 'Unavailable'}`);
    lines.push(`  DHCP Enabled  . . . . . : ${a.ipv4.dhcpEnabled.value ?? 'Unavailable'}`);
    lines.push(`  DHCP Server . . . . . . : ${a.ipv4.dhcpServer.value || 'Unavailable'}`);
    for (const ip4 of a.ipv4.addresses) {
      lines.push(`  IPv4 Address  . . . . . : ${ip4.address} (Mask ${ip4.netmask} /${ip4.prefixLength})`);
    }
    for (const ip6 of a.ipv6.globalAddresses) {
      lines.push(`  Global IPv6 . . . . . . : ${ip6.address}/${ip6.prefixLength}`);
    }
    for (const ip6l of a.ipv6.linkLocalAddresses) {
      lines.push(`  Link-local IPv6 . . . . : ${ip6l.address}/${ip6l.prefixLength}`);
    }
    lines.push(`  Default Gateway . . . . : ${a.ipv4.defaultGateway.value || 'None'}`);
    lines.push(`  DNS Servers . . . . . . : ${a.dns.allServers.join(', ') || 'None'}`);
    if (a.wifi.isWifi) {
      lines.push(`  Wi-Fi SSID / Signal . . : ${a.wifi.ssid.value || 'Disconnected'} (${a.wifi.signalStrengthPercent.value ?? '—'}%)`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function NetworkConfigPage({
  network,
  loading,
  onRefresh,
}: {
  network: NetworkConfiguration | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  const [copiedAll, setCopiedAll] = useState(false);

  const handleCopyAll = async () => {
    if (!network) return;
    const ok = await copyToClipboard(formatIpconfigText(network));
    if (ok) {
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Network Configuration (ipconfig /all)"
        subtitle={network ? `${network.collectorStrategy}` : 'Collecting interfaces, routes, DNS, and ARP...'}
        collectedAt={network?.collectedAt}
        onRefresh={onRefresh}
        loading={loading}
        actions={
          network && (
            <>
              <button
                type="button"
                onClick={handleCopyAll}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedAll ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedAll ? 'Copied All' : 'Copy All'}</span>
              </button>
              <a
                href="/api/export/csv/ip_configuration"
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export IP CSV</span>
              </a>
            </>
          )
        }
      />

      {network && (
        <>
          {/* Local vs Public & Connectivity Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
                Local Network vs Public Internet Separation
              </h2>
              <div className="mt-2">
                <PropertyRow label="Active Adapter" field={network.activeAdapterName} />
                <PropertyRow label="Local IPv4 Address" field={network.primaryLocalIp} />
                <PropertyRow label="Calculated Subnet CIDR" field={network.primarySubnetCidr} />
                <PropertyRow label="Default Gateway" field={network.primaryGateway} />
                <PropertyRow label="Public IPv4 (External)" field={network.publicNetwork.ipv4} />
                <PropertyRow label="Public IPv6 (External)" field={network.publicNetwork.ipv6} />
              </div>
            </section>

            <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
                Connectivity, Proxy &amp; VPN State
              </h2>
              <div className="mt-2">
                <PropertyRow label="Local Network Reachable" field={network.connectivity.localNetworkReachable} />
                <PropertyRow label="Gateway Reachable" field={network.connectivity.gatewayReachable} />
                <PropertyRow label="Gateway ICMP Latency" field={network.connectivity.gatewayLatencyMs} formatter={(v) => `${v} ms`} />
                <PropertyRow label="Internet Reachable" field={network.connectivity.internetReachable} />
                <PropertyRow label="Public DNS Resolution" field={network.connectivity.publicDnsResolved} />
                <PropertyRow label="System Proxy Enabled" field={network.proxyConfig.enabled} />
                <PropertyRow label="Proxy Server" field={network.proxyConfig.server} />
                <PropertyRow label="Proxy Bypass List" field={network.proxyConfig.bypassList} />
              </div>
              {network.vpnConnections.length > 0 && (
                <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
                  <div className="font-medium text-slate-700 dark:text-slate-300 mb-1">VPN Connections</div>
                  {network.vpnConnections.map((v, i) => (
                    <div key={i} className="font-mono text-slate-600 dark:text-slate-400">
                      {v.name} — {v.status} {v.serverAddress ? `(${v.serverAddress})` : ''}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Per-Adapter ipconfig /all cards */}
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Adapter IP &amp; DNS Details ({network.adapters.length})
            </h2>
            {network.adapters.map((a) => (
              <AdapterDetailCard key={a.name} adapter={a} />
            ))}
          </div>

          {/* Routing Table & ARP Cache */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Active Routing Table ({network.routes.length})
                </h2>
                <a
                  href="/api/export/csv/routing_table"
                  className="text-xs text-sky-600 dark:text-sky-400 hover:underline"
                >
                  Export CSV
                </a>
              </div>
              {network.routes.length > 0 ? (
                <div className="mt-3 max-h-72 overflow-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-1.5 pr-2">Destination</th>
                        <th className="py-1.5 pr-2">Gateway</th>
                        <th className="py-1.5 pr-2">Interface</th>
                        <th className="py-1.5 text-right">Metric</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 font-mono tabular-nums">
                      {network.routes.slice(0, 60).map((r, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 pr-2">{r.destination}{r.netmaskOrPrefix}</td>
                          <td className="py-1.5 pr-2">{r.gateway}</td>
                          <td className="py-1.5 pr-2 font-sans">{r.interfaceName}</td>
                          <td className="py-1.5 text-right">{r.metric ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  {network.routesStatus.reason || 'No route entries collected.'}
                </p>
              )}
            </section>

            <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  ARP / Neighbor Discovery Cache ({network.arpTable.length})
                </h2>
                <a
                  href="/api/export/csv/arp_table"
                  className="text-xs text-sky-600 dark:text-sky-400 hover:underline"
                >
                  Export CSV
                </a>
              </div>
              {network.arpTable.length > 0 ? (
                <div className="mt-3 max-h-72 overflow-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-1.5 pr-2">IP Address</th>
                        <th className="py-1.5 pr-2">MAC Address</th>
                        <th className="py-1.5 pr-2">Interface</th>
                        <th className="py-1.5">State</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 font-mono tabular-nums">
                      {network.arpTable.map((n, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 pr-2">{n.ipAddress}</td>
                          <td className="py-1.5 pr-2">{n.macAddress}</td>
                          <td className="py-1.5 pr-2 font-sans">{n.interfaceName}</td>
                          <td className="py-1.5 font-sans">{n.state}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  {network.arpStatus.reason || 'ARP/neighbor table is currently empty or restricted.'}
                </p>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function AdapterDetailCard({ adapter }: { adapter: NetworkAdapterInfo }) {
  return (
    <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          {adapter.wifi.isWifi ? (
            <Wifi className="w-4 h-4 text-sky-500" />
          ) : (
            <Network className="w-4 h-4 text-sky-500" />
          )}
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {adapter.name}
          </h3>
          {adapter.isActivePrimary && (
            <span className="text-xs font-medium text-sky-600 dark:text-sky-400">· Primary Active Adapter</span>
          )}
        </div>
        <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
          {adapter.connectionStatus.value || 'Unknown'} · {adapter.linkSpeedMbps.value ? `${adapter.linkSpeedMbps.value} Mbps` : 'Speed unavailable'}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-x-8">
        <div>
          <PropertyRow label="Description" field={adapter.description} mono={false} />
          <PropertyRow label="Manufacturer" field={adapter.manufacturer} mono={false} />
          <PropertyRow label="MAC Address" field={adapter.macAddress} />
          <PropertyRow label="Adapter Type" field={adapter.adapterType} mono={false} />
          <PropertyRow label="Virtual Adapter" field={adapter.isVirtual} />
          <PropertyRow label="Interface Index / GUID" field={adapter.interfaceGuid.value ? adapter.interfaceGuid : adapter.interfaceIndex} />
          <PropertyRow label="Driver Version" field={adapter.driverVersion} />
          <PropertyRow label="Driver Date" field={adapter.driverDate} />
          <PropertyRow label="Network Category" field={adapter.networkCategory} mono={false} />
        </div>
        <div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 py-2.5 border-b border-slate-200/80 dark:border-slate-800/80">
            <div className="sm:col-span-4 text-xs font-medium text-slate-500 dark:text-slate-400">IPv4 Addresses</div>
            <div className="sm:col-span-8 font-mono tabular-nums text-xs text-slate-900 dark:text-slate-100 space-y-1">
              {adapter.ipv4.addresses.length > 0
                ? adapter.ipv4.addresses.map((ip, i) => (
                    <div key={i}>
                      {ip.address} <span className="text-slate-500">/ {ip.netmask} (/{ip.prefixLength})</span>
                    </div>
                  ))
                : 'None assigned'}
            </div>
          </div>
          <PropertyRow label="Default Gateway (IPv4)" field={adapter.ipv4.defaultGateway} />
          <PropertyRow label="DHCP Enabled" field={adapter.ipv4.dhcpEnabled} />
          <PropertyRow label="DHCP Server" field={adapter.ipv4.dhcpServer} />
          <PropertyRow label="DHCP Lease Obtained" field={adapter.ipv4.leaseObtained} />
          <PropertyRow label="DHCP Lease Expires" field={adapter.ipv4.leaseExpires} />
          <PropertyRow label="Primary DNS" field={adapter.dns.primary} />
          <PropertyRow label="Secondary DNS" field={adapter.dns.secondary} />
          <PropertyRow label="DNS Suffix" field={adapter.dns.suffix} />
          <PropertyRow label="DNS Configuration Source" field={adapter.dns.source} mono={false} />
          {adapter.dns.searchDomains.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 py-2.5 border-b border-slate-200/80 dark:border-slate-800/80">
              <div className="sm:col-span-4 text-xs font-medium text-slate-500 dark:text-slate-400">DNS Search Domains</div>
              <div className="sm:col-span-8 font-mono text-xs text-slate-900 dark:text-slate-100">
                {adapter.dns.searchDomains.join(', ')}
              </div>
            </div>
          )}
          <PropertyRow label="IPv6 Default Gateway" field={adapter.ipv6.gateway} />
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 py-2.5">
            <div className="sm:col-span-4 text-xs font-medium text-slate-500 dark:text-slate-400">IPv6 Addresses &amp; DNS</div>
            <div className="sm:col-span-8 font-mono tabular-nums text-xs text-slate-900 dark:text-slate-100 space-y-1 break-all">
              {adapter.ipv6.globalAddresses.map((ip, i) => (
                <div key={`g-${i}`}>{ip.address}/{ip.prefixLength} (Global)</div>
              ))}
              {adapter.ipv6.linkLocalAddresses.map((ip, i) => (
                <div key={`l-${i}`}>{ip.address}/{ip.prefixLength} (Link-local)</div>
              ))}
              {adapter.ipv6.globalAddresses.length === 0 && adapter.ipv6.linkLocalAddresses.length === 0 && (
                <span className="text-slate-500 font-sans">No IPv6 addresses assigned</span>
              )}
              {adapter.ipv6.dnsServers.length > 0 && (
                <div className="text-slate-500 dark:text-slate-400 pt-1">
                  IPv6 DNS: {adapter.ipv6.dnsServers.join(', ')}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {adapter.wifi.isWifi && (
        <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-6 gap-4 text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400">Wi-Fi SSID</div>
            <FieldValue field={adapter.wifi.ssid} mono={false} />
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Connection State</div>
            <FieldValue field={adapter.wifi.connectionState} mono={false} />
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Signal Strength</div>
            <FieldValue field={adapter.wifi.signalStrengthPercent} formatter={(v) => `${v}%`} />
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Channel</div>
            <FieldValue field={adapter.wifi.channel} />
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Frequency</div>
            <FieldValue field={adapter.wifi.frequencyMhz} formatter={(v) => `${v} MHz`} />
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Security Type</div>
            <FieldValue field={adapter.wifi.securityType} mono={false} />
          </div>
        </div>
      )}
    </section>
  );
}

export function NetworkAdaptersPage({
  network,
  loading,
  onRefresh,
}: {
  network: NetworkConfiguration | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Network Adapters"
        subtitle={network ? `${network.adapters.length} physical and virtual interface(s) detected` : 'Enumerating adapters...'}
        collectedAt={network?.collectedAt}
        onRefresh={onRefresh}
        loading={loading}
        actions={
          <a
            href="/api/export/csv/network_adapters"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Adapters CSV</span>
          </a>
        }
      />

      {network && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 font-medium">Adapter</th>
                <th className="py-3 px-4 font-medium">Type</th>
                <th className="py-3 px-4 font-medium">MAC Address</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Link Speed</th>
                <th className="py-3 px-4 font-medium">IPv4</th>
                <th className="py-3 px-4 font-medium">Manufacturer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {network.adapters.map((a) => (
                <tr key={a.name} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                    {a.name}
                    {a.isActivePrimary && <span className="ml-1.5 text-sky-500 font-normal">· Primary</span>}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{a.adapterType.value || '—'}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                    {a.macAddress.value || 'Unavailable'}
                  </td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-200">{a.connectionStatus.value || '—'}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                    {a.linkSpeedMbps.value ? `${a.linkSpeedMbps.value} Mbps` : 'Unavailable'}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                    {a.ipv4.addresses.map((x) => x.address).join(', ') || 'None'}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{a.manufacturer.value || 'Unavailable'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
