import os from 'node:os';
import fs from 'node:fs';
import dns from 'node:dns/promises';
import type {
  ArpNeighborEntry,
  DataField,
  NetworkAdapterInfo,
  NetworkConfiguration,
  RouteEntry,
} from '../../src/types/netvision.ts';
import {
  calculateIpv4SubnetCidr,
  collected,
  inferred,
  isValidIpv4,
  netmaskToPrefixLength,
  runPowerShellJson,
  safeExecFile,
  unavailable,
} from '../utils/exec.ts';

async function checkPublicIp(url: string): Promise<DataField<string>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return unavailable(`HTTP ${res.status} from public IP endpoint`);
    const json = (await res.json()) as { ip?: string };
    if (json.ip) return collected(json.ip, url);
    return unavailable('Endpoint did not return IP field');
  } catch (err) {
    return unavailable(`Public network unreachable or blocked (${(err as Error).message})`);
  } finally {
    clearTimeout(timer);
  }
}

async function pingOnce(target: string): Promise<{ reachable: boolean; latencyMs: number | null }> {
  if (!target) return { reachable: false, latencyMs: null };
  const isWin = process.platform === 'win32';
  const args = isWin ? ['-n', '1', '-w', '1500', target] : ['-c', '1', '-W', '2', target];
  const start = Date.now();
  const res = await safeExecFile('ping', args, 3500);
  const elapsed = Date.now() - start;
  if (!res.ok) return { reachable: false, latencyMs: null };
  const rttMatch = res.stdout.match(/(?:time|temps|zeit|tiempo)\s*([=<])\s*([0-9.,]+)\s*ms/i);
  if (rttMatch) {
    const val = Number(rttMatch[2].replace(',', '.'));
    return { reachable: true, latencyMs: rttMatch[1] === '<' && val <= 1 ? 0.5 : val };
  }
  return {
    reachable: true,
    latencyMs: elapsed,
  };
}

async function collectWindowsNetwork(includePublicIp: boolean): Promise<NetworkConfiguration> {
  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$adapters = @(Get-NetAdapter -IncludeHidden)
$ipConfigs = @(Get-NetIPConfiguration)
$wmiConfigs = @(Get-CimInstance Win32_NetworkAdapterConfiguration)
$wmiAdapters = @(Get-CimInstance Win32_NetworkAdapter)
$routes = @(Get-NetRoute -AddressFamily IPv4 | Select-Object -First 120 DestinationPrefix, NextHop, InterfaceAlias, RouteMetric, PolicyStore)
$neigh = @(Get-NetNeighbor -AddressFamily IPv4 | Where-Object { $_.State -ne 'Unreachable' } | Select-Object -First 150 IPAddress, LinkLayerAddress, InterfaceAlias, State)
$profiles = @(Get-NetConnectionProfile)
$vpns = @(Get-VpnConnection)
$proxy = Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$wlanRaw = netsh wlan show interfaces 2>$null

$adapterOut = @($adapters | ForEach-Object {
  $a = $_
  $cfg = $ipConfigs | Where-Object { $_.InterfaceIndex -eq $a.ifIndex } | Select-Object -First 1
  $wmiCfg = $wmiConfigs | Where-Object { $_.InterfaceIndex -eq $a.ifIndex } | Select-Object -First 1
  $wmiAdp = $wmiAdapters | Where-Object { $_.InterfaceIndex -eq $a.ifIndex } | Select-Object -First 1
  $prof = $profiles | Where-Object { $_.InterfaceIndex -eq $a.ifIndex } | Select-Object -First 1
  $ipv4s = @(Get-NetIPAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4)
  $ipv6s = @(Get-NetIPAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv6)
  $dns4 = (Get-DnsClientServerAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4).ServerAddresses
  $dns6 = (Get-DnsClientServerAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv6).ServerAddresses
  @{
    name = $a.Name
    description = $a.InterfaceDescription
    manufacturer = $wmiAdp.Manufacturer
    ifIndex = $a.ifIndex
    mac = $a.MacAddress
    mediaType = $a.MediaType
    isVirtual = $a.Virtual
    status = $a.Status
    linkSpeed = $a.LinkSpeed
    driverVersion = $a.DriverVersion
    driverDate = $a.DriverDate
    guid = $a.InterfaceGuid
    ipv4 = @($ipv4s | ForEach-Object { @{ ip = $_.IPAddress; prefix = $_.PrefixLength } })
    ipv6 = @($ipv6s | ForEach-Object { @{ ip = $_.IPAddress; prefix = $_.PrefixLength } })
    gw4 = if ($cfg.IPv4DefaultGateway) { $cfg.IPv4DefaultGateway.NextHop } else { $null }
    gw6 = if ($cfg.IPv6DefaultGateway) { $cfg.IPv6DefaultGateway.NextHop } else { $null }
    dhcpEnabled = $wmiCfg.DHCPEnabled
    dhcpServer = $wmiCfg.DHCPServer
    leaseObtained = if ($wmiCfg.DHCPLeaseObtained) { $wmiCfg.DHCPLeaseObtained.ToString('o') } else { $null }
    leaseExpires = if ($wmiCfg.DHCPLeaseExpires) { $wmiCfg.DHCPLeaseExpires.ToString('o') } else { $null }
    dns4 = @($dns4)
    dns6 = @($dns6)
    dnsSuffix = $wmiCfg.DNSDomain
    searchDomains = @($wmiCfg.DNSDomainSuffixSearchOrder)
    networkCategory = if ($prof) { "$($prof.NetworkCategory)" } else { $null }
  }
})

[PSCustomObject]@{
  adapters = $adapterOut
  routes = $routes
  neigh = $neigh
  profiles = @($profiles | ForEach-Object {
    @{
      name = $_.Name
      category = "$($_.NetworkCategory)"
      interfaceAlias = $_.InterfaceAlias
      ipv4 = "$($_.IPv4Connectivity)"
      ipv6 = "$($_.IPv6Connectivity)"
    }
  })
  vpns = @($vpns | ForEach-Object { @{ name = $_.Name; status = "$($_.ConnectionStatus)"; server = $_.ServerAddress } })
  proxy = @{
    enabled = [bool]($proxy.ProxyEnable -eq 1)
    server = $proxy.ProxyServer
    override = $proxy.ProxyOverride
  }
  wlanText = ($wlanRaw -join "\n")
} | ConvertTo-Json -Depth 6
`;

  const now = new Date().toISOString();
  const ps = await runPowerShellJson<any>(psScript, 25000);
  if (!ps.ok || !ps.data) {
    return collectGenericPosixNetwork(includePublicIp, `Windows PowerShell NetAdapter query failed (${ps.error}); fell back to Node os.networkInterfaces()`);
  }

  const d = ps.data;
  const wlanText = String(d.wlanText || '').replace(/\u00a0/g, ' ');
  const wlanSsid = wlanText.match(/^\s*SSID\s*:\s*(.+)$/im)?.[1]?.trim() || null;
  const wlanState = wlanText.match(/^\s*(?:State|État|Etat|Status|Estado)\s*:\s*(.+)$/im)?.[1]?.trim() || null;
  const wlanSignal = wlanText.match(/^\s*(?:Signal|Qualité du signal)\s*:\s*(\d+)\s*%/im)?.[1] || null;
  const wlanChannel = wlanText.match(/^\s*(?:Channel|Canal|Kanal)\s*:\s*(\d+)/im)?.[1] || null;
  const wlanAuth = wlanText.match(/^\s*(?:Authentication|Authentification|Authentifizierung|Autenticación)\s*:\s*(.+)$/im)?.[1]?.trim() || null;
  const wlanChannelNum = wlanChannel ? Number(wlanChannel) : null;
  const wlanFreqMhz =
    wlanChannelNum === null
      ? null
      : wlanChannelNum === 14
        ? 2484
        : wlanChannelNum >= 1 && wlanChannelNum <= 13
          ? 2407 + wlanChannelNum * 5
          : wlanChannelNum >= 32 && wlanChannelNum <= 177
            ? 5000 + wlanChannelNum * 5
            : null;

  const prefixToMask = (prefix: number) => {
    const maskInt = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
    return [(maskInt >>> 24) & 255, (maskInt >>> 16) & 255, (maskInt >>> 8) & 255, maskInt & 255].join('.');
  };

  const parseSpeedMbps = (s: unknown): number | null => {
    if (!s) return null;
    const str = String(s);
    const m = str.match(/([0-9.]+)\s*(Gbps|Mbps|Kbps)/i);
    if (!m) return null;
    const val = Number(m[1]);
    if (m[2].toLowerCase() === 'gbps') return val * 1000;
    if (m[2].toLowerCase() === 'kbps') return val / 1000;
    return val;
  };

  const adapters: NetworkAdapterInfo[] = (d.adapters || []).map((a: any) => {
    const ipv4Addrs = (a.ipv4 || [])
      .filter((x: any) => isValidIpv4(x.ip) && x.ip !== '127.0.0.1')
      .map((x: any) => ({
        address: x.ip,
        netmask: prefixToMask(Number(x.prefix || 24)),
        prefixLength: Number(x.prefix || 24),
      }));

    const ipv6Global = (a.ipv6 || [])
      .filter((x: any) => x.ip && !String(x.ip).startsWith('fe80') && x.ip !== '::1')
      .map((x: any) => ({ address: x.ip, prefixLength: Number(x.prefix || 64) }));
    const ipv6LinkLocal = (a.ipv6 || [])
      .filter((x: any) => x.ip && String(x.ip).startsWith('fe80'))
      .map((x: any) => ({ address: x.ip, prefixLength: Number(x.prefix || 64) }));

    const isWifi = /wi-?fi|wireless|802\.11|wlan/i.test(`${a.name} ${a.description}`);
    const dnsList: string[] = Array.isArray(a.dns4) ? a.dns4.filter(Boolean) : [];
    const speedMbps = parseSpeedMbps(a.linkSpeed);

    return {
      name: String(a.name || 'Adapter'),
      description: a.description ? collected(String(a.description), 'Get-NetAdapter') : unavailable('Unavailable'),
      manufacturer: a.manufacturer ? collected(String(a.manufacturer), 'Win32_NetworkAdapter') : unavailable('Unavailable'),
      interfaceIndex: typeof a.ifIndex === 'number' ? collected(a.ifIndex, 'Get-NetAdapter') : unavailable('Unavailable'),
      macAddress: a.mac ? collected(String(a.mac), 'Get-NetAdapter') : unavailable('No MAC address'),
      adapterType: a.mediaType ? collected(String(a.mediaType), 'Get-NetAdapter') : unavailable('Unavailable'),
      isVirtual: typeof a.isVirtual === 'boolean' ? collected(a.isVirtual, 'Get-NetAdapter') : unavailable('Unavailable'),
      connectionStatus: a.status ? collected(String(a.status), 'Get-NetAdapter') : unavailable('Unavailable'),
      linkSpeedMbps: speedMbps !== null ? collected(speedMbps, 'Get-NetAdapter') : unavailable('Link speed unavailable'),
      driverVersion: a.driverVersion ? collected(String(a.driverVersion), 'Get-NetAdapter') : unavailable('Unavailable'),
      driverDate: a.driverDate ? collected(String(a.driverDate), 'Get-NetAdapter') : unavailable('Unavailable'),
      interfaceGuid: a.guid ? collected(String(a.guid), 'Get-NetAdapter') : unavailable('Unavailable'),
      isActivePrimary: false,
      ipv4: {
        addresses: ipv4Addrs,
        defaultGateway: a.gw4 ? collected(String(a.gw4), 'Get-NetIPConfiguration') : unavailable('No default gateway'),
        dhcpEnabled: typeof a.dhcpEnabled === 'boolean' ? collected(a.dhcpEnabled, 'Win32_NetworkAdapterConfiguration') : unavailable('Unavailable'),
        dhcpServer: a.dhcpServer ? collected(String(a.dhcpServer), 'Win32_NetworkAdapterConfiguration') : unavailable('No DHCP server'),
        leaseObtained: a.leaseObtained ? collected(String(a.leaseObtained), 'Win32_NetworkAdapterConfiguration') : unavailable('Unavailable'),
        leaseExpires: a.leaseExpires ? collected(String(a.leaseExpires), 'Win32_NetworkAdapterConfiguration') : unavailable('Unavailable'),
      },
      ipv6: {
        globalAddresses: ipv6Global,
        linkLocalAddresses: ipv6LinkLocal,
        gateway: a.gw6 ? collected(String(a.gw6), 'Get-NetIPConfiguration') : unavailable('No IPv6 gateway'),
        dnsServers: Array.isArray(a.dns6) ? a.dns6.filter(Boolean) : [],
      },
      dns: {
        primary: dnsList[0] ? collected(dnsList[0], 'Get-DnsClientServerAddress') : unavailable('No DNS server'),
        secondary: dnsList[1] ? collected(dnsList[1], 'Get-DnsClientServerAddress') : unavailable('No secondary DNS'),
        allServers: dnsList,
        suffix: a.dnsSuffix ? collected(String(a.dnsSuffix), 'Win32_NetworkAdapterConfiguration') : unavailable('No DNS suffix'),
        searchDomains: Array.isArray(a.searchDomains) ? a.searchDomains.filter(Boolean) : [],
        source: collected(a.dhcpEnabled ? 'DHCP / Windows DNS Client' : 'Static / Windows DNS Client', 'Windows DNS'),
      },
      wifi: {
        isWifi,
        ssid: isWifi && wlanSsid ? collected(wlanSsid, 'netsh wlan') : unavailable(isWifi ? (wlanState || 'Wi-Fi not connected') : 'Not a Wi-Fi adapter'),
        connectionState: isWifi && wlanState ? collected(wlanState, 'netsh wlan') : unavailable(isWifi ? 'Disconnected' : 'Not a Wi-Fi adapter'),
        signalStrengthPercent: isWifi && wlanSignal ? collected(Number(wlanSignal), 'netsh wlan') : unavailable('Signal unavailable (not connected)'),
        frequencyMhz:
          isWifi && wlanFreqMhz !== null
            ? inferred(wlanFreqMhz, `Derived from IEEE 802.11 channel ${wlanChannelNum}`, 'netsh wlan channel')
            : unavailable('Frequency unavailable (Wi-Fi disconnected or channel unknown)'),
        channel: isWifi && wlanChannelNum !== null ? collected(wlanChannelNum, 'netsh wlan') : unavailable('Channel unavailable'),
        securityType: isWifi && wlanAuth ? collected(wlanAuth, 'netsh wlan') : unavailable('Security unavailable'),
      },
      networkCategory: a.networkCategory ? collected(String(a.networkCategory), 'Get-NetConnectionProfile') : unavailable('No active network profile'),
    };
  });

  // Identify primary active adapter
  const primary =
    adapters.find((a) => a.connectionStatus.value === 'Up' && a.ipv4.addresses.length > 0 && a.ipv4.defaultGateway.value) ||
    adapters.find((a) => a.connectionStatus.value === 'Up' && a.ipv4.addresses.length > 0) ||
    adapters.find((a) => a.ipv4.addresses.length > 0);
  if (primary) primary.isActivePrimary = true;

  const primaryIp = primary?.ipv4.addresses[0]?.address || null;
  const primaryMask = primary?.ipv4.addresses[0]?.netmask || null;
  const subnetCidr = primaryIp && primaryMask ? calculateIpv4SubnetCidr(primaryIp, primaryMask) : null;
  const gw = primary?.ipv4.defaultGateway.value || null;

  const routes: RouteEntry[] = (d.routes || []).map((r: any) => {
    const [dest, prefix] = String(r.DestinationPrefix || '/').split('/');
    return {
      destination: dest || String(r.DestinationPrefix || ''),
      netmaskOrPrefix: prefix ? `/${prefix}` : '',
      gateway: String(r.NextHop || ''),
      interfaceName: String(r.InterfaceAlias || ''),
      metric: typeof r.RouteMetric === 'number' ? r.RouteMetric : null,
      persistent: r.PolicyStore ? String(r.PolicyStore).includes('Persistent') : null,
    };
  });

  const arpTable: ArpNeighborEntry[] = (d.neigh || [])
    .filter((n: any) => n.LinkLayerAddress && n.LinkLayerAddress !== '00-00-00-00-00-00')
    .map((n: any) => ({
      ipAddress: String(n.IPAddress || ''),
      macAddress: String(n.LinkLayerAddress || '').replace(/-/g, ':').toUpperCase(),
      interfaceName: String(n.InterfaceAlias || ''),
      state: String(n.State || ''),
      type: 'ARP',
    }));

  const gwPing = gw ? await pingOnce(gw) : { reachable: false, latencyMs: null };
  let publicDnsOk = false;
  try {
    const resolved = await dns.resolve4('one.one.one.one');
    publicDnsOk = resolved.length > 0;
  } catch {
    publicDnsOk = false;
  }

  const publicIpv4 = includePublicIp
    ? await checkPublicIp('https://api.ipify.org?format=json')
    : unavailable<string>('Public IP lookup not requested or skipped');
  const publicIpv6 = includePublicIp
    ? await checkPublicIp('https://api64.ipify.org?format=json')
    : unavailable<string>('Public IPv6 lookup not requested or skipped');

  return {
    collectedAt: now,
    collectorStrategy: 'Windows Native (Get-NetAdapter, Get-NetIPConfiguration, CIM, netsh)',
    activeAdapterName: primary ? collected(primary.name, 'Active interface') : unavailable('No active IPv4 adapter found'),
    primaryLocalIp: primaryIp ? collected(primaryIp, 'Get-NetIPAddress') : unavailable('No local IPv4 assigned'),
    primarySubnetCidr: subnetCidr ? collected(subnetCidr, 'Computed from IP + Prefix') : unavailable('Subnet cannot be calculated'),
    primaryGateway: gw ? collected(gw, 'Get-NetIPConfiguration') : unavailable('No default gateway'),
    primaryDnsServers: primary?.dns.allServers || [],
    adapters,
    routes,
    routesStatus: collected(routes.length, 'Get-NetRoute'),
    arpTable,
    arpStatus: collected(arpTable.length, 'Get-NetNeighbor'),
    networkProfiles: Array.isArray(d.profiles) ? d.profiles : [],
    vpnConnections: Array.isArray(d.vpns) ? d.vpns : [],
    proxyConfig: {
      enabled: collected(Boolean(d.proxy?.enabled), 'Windows Registry'),
      server: d.proxy?.server ? collected(String(d.proxy.server), 'Windows Registry') : unavailable('No proxy server configured'),
      bypassList: d.proxy?.override ? collected(String(d.proxy.override), 'Windows Registry') : unavailable('No proxy bypass list'),
    },
    connectivity: {
      localNetworkReachable: collected(Boolean(primaryIp), 'Local interface check'),
      gatewayReachable: gw ? collected(gwPing.reachable, 'ICMP Ping') : unavailable('No gateway to test'),
      gatewayLatencyMs: gwPing.latencyMs !== null ? collected(gwPing.latencyMs, 'ICMP Ping') : unavailable('Gateway unreachable'),
      internetReachable: collected(publicDnsOk || publicIpv4.status === 'collected', 'DNS / HTTPS check'),
      publicDnsResolved: collected(publicDnsOk, 'dns.resolve4'),
    },
    publicNetwork: {
      ipv4: publicIpv4,
      ipv6: publicIpv6,
      source: 'External HTTPS IP lookup (api.ipify.org) — distinct from local LAN IP',
    },
  };
}

async function collectGenericPosixNetwork(includePublicIp: boolean, strategyOverride?: string): Promise<NetworkConfiguration> {
  const now = new Date().toISOString();
  const ifaces = os.networkInterfaces();

  // Read /etc/resolv.conf for DNS servers and search domains
  const dnsServers: string[] = [];
  const searchDomains: string[] = [];
  try {
    const resolv = fs.readFileSync('/etc/resolv.conf', 'utf8');
    for (const line of resolv.split('\n')) {
      const ns = line.match(/^\s*nameserver\s+(\S+)/);
      if (ns) dnsServers.push(ns[1]);
      const search = line.match(/^\s*(?:search|domain)\s+(.+)/);
      if (search) searchDomains.push(...search[1].trim().split(/\s+/));
    }
  } catch {
    // ignore
  }

  // Try `ip -j route` then `/proc/net/route`
  const routes: RouteEntry[] = [];
  const ipRouteRes = await safeExecFile('ip', ['-j', 'route', 'show'], 3000);
  if (ipRouteRes.ok && ipRouteRes.stdout.trim()) {
    try {
      const parsed = JSON.parse(ipRouteRes.stdout) as Array<Record<string, any>>;
      for (const r of parsed) {
        routes.push({
          destination: String(r.dst || ''),
          netmaskOrPrefix: '',
          gateway: String(r.gateway || 'On-link'),
          interfaceName: String(r.dev || ''),
          metric: typeof r.metric === 'number' ? r.metric : null,
          persistent: null,
        });
      }
    } catch {
      // ignore
    }
  } else if (fs.existsSync('/proc/net/route')) {
    try {
      const raw = fs.readFileSync('/proc/net/route', 'utf8').trim().split('\n').slice(1);
      const hexToIp = (hex: string) => {
        if (hex.length !== 8) return hex;
        const b = [0, 2, 4, 6].map((i) => parseInt(hex.slice(i, i + 2), 16));
        return `${b[3]}.${b[2]}.${b[1]}.${b[0]}`;
      };
      for (const line of raw) {
        const cols = line.trim().split(/\s+/);
        if (cols.length >= 8) {
          routes.push({
            destination: hexToIp(cols[1]),
            netmaskOrPrefix: hexToIp(cols[7]),
            gateway: hexToIp(cols[2]) === '0.0.0.0' ? 'On-link' : hexToIp(cols[2]),
            interfaceName: cols[0],
            metric: Number(cols[6]),
            persistent: null,
          });
        }
      }
    } catch {
      // ignore
    }
  }

  // ARP table via `ip -j neigh` or `/proc/net/arp`
  const arpTable: ArpNeighborEntry[] = [];
  const ipNeighRes = await safeExecFile('ip', ['-j', 'neigh', 'show'], 3000);
  if (ipNeighRes.ok && ipNeighRes.stdout.trim()) {
    try {
      const parsed = JSON.parse(ipNeighRes.stdout) as Array<Record<string, any>>;
      for (const n of parsed) {
        if (n.lladdr) {
          arpTable.push({
            ipAddress: String(n.dst || ''),
            macAddress: String(n.lladdr).toUpperCase(),
            interfaceName: String(n.dev || ''),
            state: Array.isArray(n.state) ? n.state.join(',') : String(n.state || ''),
            type: 'ARP/NDP',
          });
        }
      }
    } catch {
      // ignore
    }
  } else if (fs.existsSync('/proc/net/arp')) {
    try {
      const raw = fs.readFileSync('/proc/net/arp', 'utf8').trim().split('\n').slice(1);
      for (const line of raw) {
        const cols = line.trim().split(/\s+/);
        if (cols.length >= 6 && cols[3] !== '00:00:00:00:00:00') {
          arpTable.push({
            ipAddress: cols[0],
            macAddress: cols[3].toUpperCase(),
            interfaceName: cols[5],
            state: cols[2] === '0x2' ? 'REACHABLE' : cols[2],
            type: 'ARP',
          });
        }
      }
    } catch {
      // ignore
    }
  }

  const defaultRoute = routes.find((r) => r.destination === 'default' || r.destination === '0.0.0.0');

  const adapters: NetworkAdapterInfo[] = Object.entries(ifaces).map(([name, addrs]) => {
    const list = addrs || [];
    const ipv4 = list
      .filter((a) => a.family === 'IPv4')
      .map((a) => ({
        address: a.address,
        netmask: a.netmask,
        prefixLength: netmaskToPrefixLength(a.netmask),
      }));
    const ipv6Global = list
      .filter((a) => a.family === 'IPv6' && !a.internal && !a.address.startsWith('fe80'))
      .map((a) => ({ address: a.address, prefixLength: netmaskToPrefixLength(a.netmask) }));
    const ipv6Link = list
      .filter((a) => a.family === 'IPv6' && a.address.startsWith('fe80'))
      .map((a) => ({ address: a.address, prefixLength: 64 }));

    const mac = list.find((a) => a.mac && a.mac !== '00:00:00:00:00:00')?.mac?.toUpperCase() || null;
    const isInternal = list.every((a) => a.internal);
    const isWifi = /^wl/i.test(name);
    const gwForIface =
      routes.find((r) => r.interfaceName === name && (r.destination === 'default' || r.destination === '0.0.0.0'))?.gateway ||
      (defaultRoute && defaultRoute.interfaceName === name ? defaultRoute.gateway : null);

    return {
      name,
      description: collected(isInternal ? 'Loopback Interface' : `Network Interface (${name})`, 'os.networkInterfaces()'),
      manufacturer: unavailable('Adapter vendor requires PCI/sysfs access'),
      interfaceIndex: unavailable('Interface index unavailable in os.networkInterfaces()'),
      macAddress: mac ? collected(mac, 'os.networkInterfaces()') : unavailable('No MAC assigned (loopback/virtual)'),
      adapterType: collected(isInternal ? 'Loopback' : isWifi ? 'IEEE 802.11 Wireless' : 'Ethernet / Virtual', 'os.networkInterfaces()'),
      isVirtual: inferred(isInternal || /^(veth|docker|br-|tun|tap)/i.test(name), 'Inferred from interface name/loopback flag', 'os.networkInterfaces()'),
      connectionStatus: collected(list.length > 0 ? 'Up' : 'Down', 'os.networkInterfaces()'),
      linkSpeedMbps: unavailable('Link speed requires /sys/class/net/<iface>/speed'),
      driverVersion: unavailable('Driver version unavailable in container/POSIX'),
      driverDate: unavailable('Driver date unavailable on Linux'),
      interfaceGuid: unavailable('Interface GUID is Windows-specific'),
      isActivePrimary: false,
      ipv4: {
        addresses: ipv4,
        defaultGateway: gwForIface && gwForIface !== 'On-link' ? collected(gwForIface, 'Routing table') : unavailable('No default gateway on this interface'),
        dhcpEnabled: unavailable('DHCP lease metadata not exposed in /etc/resolv.conf'),
        dhcpServer: unavailable('DHCP server address unavailable'),
        leaseObtained: unavailable('DHCP lease timestamp unavailable'),
        leaseExpires: unavailable('DHCP lease expiration unavailable'),
      },
      ipv6: {
        globalAddresses: ipv6Global,
        linkLocalAddresses: ipv6Link,
        gateway: unavailable('IPv6 gateway not parsed'),
        dnsServers: dnsServers.filter((d) => d.includes(':')),
      },
      dns: {
        primary: dnsServers[0] ? collected(dnsServers[0], '/etc/resolv.conf') : unavailable('No DNS in /etc/resolv.conf'),
        secondary: dnsServers[1] ? collected(dnsServers[1], '/etc/resolv.conf') : unavailable('No secondary DNS'),
        allServers: dnsServers,
        suffix: searchDomains[0] ? collected(searchDomains[0], '/etc/resolv.conf') : unavailable('No DNS suffix'),
        searchDomains,
        source: collected('/etc/resolv.conf', '/etc/resolv.conf'),
      },
      wifi: {
        isWifi,
        ssid: unavailable(isWifi ? 'iwgetid/nmcli unavailable' : 'Not a Wi-Fi adapter'),
        connectionState: unavailable(isWifi ? 'Unknown' : 'Not a Wi-Fi adapter'),
        signalStrengthPercent: unavailable('Unavailable'),
        frequencyMhz: unavailable('Unavailable'),
        channel: unavailable('Unavailable'),
        securityType: unavailable('Unavailable'),
      },
      networkCategory: unavailable('Network profile category is Windows NLM-specific'),
    };
  });

  const primary =
    adapters.find((a) => !a.isVirtual.value && a.ipv4.addresses.some((x) => x.address !== '127.0.0.1') && a.ipv4.defaultGateway.value) ||
    adapters.find((a) => a.ipv4.addresses.some((x) => x.address !== '127.0.0.1'));
  if (primary) primary.isActivePrimary = true;

  const primaryAddr = primary?.ipv4.addresses.find((x) => x.address !== '127.0.0.1');
  const subnetCidr = primaryAddr ? calculateIpv4SubnetCidr(primaryAddr.address, primaryAddr.netmask) : null;
  const gw = primary?.ipv4.defaultGateway.value || (defaultRoute && defaultRoute.gateway !== 'On-link' ? defaultRoute.gateway : null);

  const gwPing = gw ? await pingOnce(gw) : { reachable: false, latencyMs: null };
  let publicDnsOk = false;
  try {
    const resolved = await dns.resolve4('one.one.one.one');
    publicDnsOk = resolved.length > 0;
  } catch {
    publicDnsOk = false;
  }

  const publicIpv4 = includePublicIp
    ? await checkPublicIp('https://api.ipify.org?format=json')
    : unavailable<string>('Public IP lookup not requested');
  const publicIpv6 = includePublicIp
    ? await checkPublicIp('https://api64.ipify.org?format=json')
    : unavailable<string>('Public IPv6 lookup not requested');

  const envProxy = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy || null;

  return {
    collectedAt: now,
    collectorStrategy: strategyOverride || 'POSIX/Linux native (os.networkInterfaces, ip route/neigh, /etc/resolv.conf)',
    activeAdapterName: primary ? collected(primary.name, 'os.networkInterfaces()') : unavailable('No non-loopback IPv4 adapter active'),
    primaryLocalIp: primaryAddr ? collected(primaryAddr.address, 'os.networkInterfaces()') : unavailable('No non-loopback IPv4'),
    primarySubnetCidr: subnetCidr ? collected(subnetCidr, 'Computed from IP + Netmask') : unavailable('Subnet cannot be calculated'),
    primaryGateway: gw ? collected(gw, 'Routing table') : unavailable('No default gateway found in routing table'),
    primaryDnsServers: dnsServers,
    adapters,
    routes,
    routesStatus: routes.length > 0 ? collected(routes.length, 'Routing table') : unavailable('Routing table empty or inaccessible'),
    arpTable,
    arpStatus: arpTable.length > 0 ? collected(arpTable.length, 'ARP / Neighbor table') : unavailable('ARP/Neighbor table empty or inaccessible'),
    networkProfiles: [],
    vpnConnections: [],
    proxyConfig: {
      enabled: collected(Boolean(envProxy), 'Environment proxy vars'),
      server: envProxy ? collected(envProxy, 'HTTP_PROXY/HTTPS_PROXY') : unavailable('No proxy configured'),
      bypassList: process.env.NO_PROXY ? collected(process.env.NO_PROXY, 'NO_PROXY') : unavailable('No proxy bypass list'),
    },
    connectivity: {
      localNetworkReachable: collected(Boolean(primaryAddr), 'Interface check'),
      gatewayReachable: gw ? collected(gwPing.reachable, 'ICMP Ping') : unavailable('No gateway to test'),
      gatewayLatencyMs: gwPing.latencyMs !== null ? collected(gwPing.latencyMs, 'ICMP Ping') : unavailable('Gateway unreachable'),
      internetReachable: collected(publicDnsOk || publicIpv4.status === 'collected', 'DNS / HTTPS check'),
      publicDnsResolved: collected(publicDnsOk, 'dns.resolve4'),
    },
    publicNetwork: {
      ipv4: publicIpv4,
      ipv6: publicIpv6,
      source: 'External HTTPS IP lookup (api.ipify.org) — distinct from local LAN IP',
    },
  };
}

export async function collectNetworkConfiguration(includePublicIp = true): Promise<NetworkConfiguration> {
  if (process.platform === 'win32') return collectWindowsNetwork(includePublicIp);
  return collectGenericPosixNetwork(includePublicIp);
}
