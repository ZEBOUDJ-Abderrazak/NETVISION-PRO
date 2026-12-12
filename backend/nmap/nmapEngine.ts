import fs from 'node:fs';
import net from 'node:net';
import dns from 'node:dns/promises';
import { randomUUID } from 'node:crypto';
import type {
  DeviceClassification,
  DiscoveredDevice,
  DiscoveryScanRecord,
  NmapStatus,
  OpenPortInfo,
  ScanProfileId,
} from '../../src/types/netvision.ts';
import {
  collected,
  expandIpv4Targets,
  inferred,
  isPrivateOrLinkLocalIp,
  isValidIpv4,
  isValidTargetSpec,
  safeExecFile,
  unavailable,
} from '../utils/exec.ts';
import { collectNetworkConfiguration } from '../network/networkCollector.ts';

const NMAP_OFFICIAL_URL = 'https://nmap.org/download.html';

export async function detectNmapStatus(): Promise<NmapStatus> {
  const checkedAt = new Date().toISOString();
  const candidates: string[] = ['nmap'];

  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files (x86)\\Nmap\\nmap.exe',
      'C:\\Program Files\\Nmap\\nmap.exe'
    );
  } else {
    candidates.push('/usr/bin/nmap', '/usr/local/bin/nmap', '/opt/homebrew/bin/nmap');
  }

  let foundPath: string | null = null;
  let versionStr: string | null = null;
  let execError: string | undefined;

  for (const candidate of candidates) {
    if (candidate !== 'nmap' && !fs.existsSync(candidate)) continue;
    const res = await safeExecFile(candidate, ['--version'], 5000);
    if (res.ok && res.stdout) {
      foundPath = candidate;
      const verMatch = res.stdout.match(/Nmap version\s+([0-9.]+)/i);
      versionStr = verMatch ? verMatch[1] : res.stdout.split('\n')[0]?.trim() || 'Unknown';
      break;
    } else if (res.error) {
      execError = res.error;
    }
  }

  let hasRawSocket = unavailable<boolean>('Nmap not installed');
  let permissionNotes = 'Nmap is not installed on this system. Native fallback discovery remains available.';

  if (foundPath) {
    const isRootOrAdmin =
      process.platform === 'win32'
        ? undefined
        : typeof process.getuid === 'function'
          ? process.getuid() === 0
          : false;
    if (process.platform === 'win32') {
      hasRawSocket = inferred(
        true,
        'Windows raw packet capture depends on Npcap service and Administrator elevation for OS detection (-O)',
        'Windows Npcap/Admin'
      );
      permissionNotes =
        'Host discovery (-sn) and TCP connect scans (-sT) work as standard user. OS detection (-O) and SYN scans (-sS) require Administrator privileges and Npcap.';
    } else {
      hasRawSocket = collected(Boolean(isRootOrAdmin), 'process.getuid()');
      permissionNotes = isRootOrAdmin
        ? 'Running with root privileges; raw socket scans (-sS, -O) are permitted.'
        : 'Running as non-root user; TCP connect (-sT) and ping discovery (-sn) work without elevation. OS detection (-O) requires root/CAP_NET_RAW.';
    }
  }

  const installInstructions =
    process.platform === 'win32'
      ? [
          '1. Visit the official Nmap download page: https://nmap.org/download.html',
          '2. Download the latest Windows self-installer (nmap-x.xx-setup.exe) from nmap.org.',
          '3. Run the installer and keep Npcap enabled (required for raw packet & ARP discovery on Windows).',
          '4. Ensure "Add Nmap to system PATH" is checked, or install to the default Program Files folder.',
          '5. Click "Retry Detection" in NETVISION PRO to verify installation.',
        ]
      : [
          '1. Visit https://nmap.org/download.html or use your OS package manager (e.g. sudo apt install nmap / brew install nmap).',
          '2. Verify with `nmap --version`.',
          '3. Click "Retry Detection" in NETVISION PRO.',
        ];

  return {
    checkedAt,
    installed: Boolean(foundPath),
    executablePath: foundPath,
    version: versionStr,
    accessible: Boolean(foundPath),
    hasRawSocketPrivileges: hasRawSocket,
    permissionNotes,
    downloadUrl: NMAP_OFFICIAL_URL,
    installInstructions,
    fallbackAvailable: true,
    error: foundPath ? undefined : execError || 'nmap executable not found in PATH or standard installation paths',
  };
}

function classifyDeviceWithEvidence(params: {
  ip: string;
  gatewayIp: string | null;
  vendor: string | null;
  hostname: string | null;
  osGuess: string | null;
  openPorts: OpenPortInfo[];
}): { type: DeviceClassification; confidence: 'high' | 'medium' | 'low' | 'none'; evidence: string } {
  const ports = new Set(params.openPorts.map((p) => p.port));
  const services = params.openPorts.map((p) => `${p.service} ${p.product || ''}`.toLowerCase()).join(' ');
  const vendor = (params.vendor || '').toLowerCase();
  const host = (params.hostname || '').toLowerCase();
  const osStr = (params.osGuess || '').toLowerCase();

  if (params.gatewayIp && params.ip === params.gatewayIp) {
    return {
      type: 'Router',
      confidence: 'high',
      evidence: `Matches active default gateway IP (${params.gatewayIp})`,
    };
  }
  if (ports.has(9100) || ports.has(631) || ports.has(515) || /hewlett|hp inc|epson|brother|canon|lexmark|xerox/.test(vendor)) {
    return {
      type: 'Printer',
      confidence: ports.has(9100) || ports.has(631) ? 'high' : 'medium',
      evidence: ports.has(9100) ? 'Print spooler/JetDirect port 9100 open' : `Printer vendor match (${params.vendor})`,
    };
  }
  if (ports.has(554) || /hikvision|dahua|axis|reolink|ubiquiti.*cam|amcrest/.test(vendor) || /rtsp/.test(services)) {
    return {
      type: 'Camera',
      confidence: 'high',
      evidence: ports.has(554) ? 'RTSP streaming port 554 open' : `Camera vendor match (${params.vendor})`,
    };
  }
  if (/synology|qnap|asustor|western digital|buffalo/.test(vendor) || ports.has(5000) || ports.has(5001)) {
    return {
      type: 'NAS',
      confidence: /synology|qnap/.test(vendor) ? 'high' : 'medium',
      evidence: `NAS vendor/management interface detected (${params.vendor || 'port 5000/5001'})`,
    };
  }
  if (/vmware|virtualbox|qemu|proxmox|microsoft.*hyper-v|xen|parallels/.test(vendor) || /vmware|virtualbox|qemu/.test(osStr)) {
    return {
      type: 'Virtual machine',
      confidence: 'medium',
      evidence: `Virtualization MAC OUI/OS indicator (${params.vendor || params.osGuess})`,
    };
  }
  if (/cisco|mikrotik|netgear|tp-link|asus|ubiquiti|aruba|juniper|d-link/.test(vendor)) {
    return {
      type: host.includes('ap') || /unifi/.test(host) ? 'Access Point' : 'Router',
      confidence: 'medium',
      evidence: `Networking equipment vendor OUI (${params.vendor})`,
    };
  }
  if (/apple|samsung|google|xiaomi|oneplus|huawei|motorola/.test(vendor) && ports.size === 0) {
    return {
      type: 'Mobile device',
      confidence: 'low',
      evidence: `Consumer/mobile vendor OUI (${params.vendor}) with no server ports open`,
    };
  }
  if (ports.has(22) || ports.has(80) || ports.has(443) || ports.has(3306) || ports.has(5432)) {
    if (/linux|ubuntu|debian|centos|red hat|windows server|freebsd/.test(osStr) || ports.has(3306) || ports.has(5432)) {
      return {
        type: 'Server',
        confidence: 'medium',
        evidence: `Server services detected (${[...ports].join(', ')})`,
      };
    }
  }
  if (ports.has(3389) || ports.has(445) || ports.has(135) || /windows|mac os|darwin|ubuntu/.test(osStr)) {
    return {
      type: /laptop|notebook|thinkpad|macbook|xps/.test(host) ? 'Laptop' : 'Computer',
      confidence: 'medium',
      evidence: `Workstation OS/ports detected (${params.osGuess || [...ports].join(', ')})`,
    };
  }

  return {
    type: 'Unknown device',
    confidence: 'none',
    evidence: 'Insufficient fingerprint evidence (host responded without identifiable ports, OS, or vendor OUI)',
  };
}

function parseNmapXml(xml: string, profile: ScanProfileId, gatewayIp: string | null, scanTime: string): DiscoveredDevice[] {
  const devices: DiscoveredDevice[] = [];
  const hostBlocks = xml.match(/<host\b[\s\S]*?<\/host>/g) || [];

  const decodeXml = (s: string) =>
    s
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");

  for (const block of hostBlocks) {
    const statusMatch = block.match(/<status\s+[^>]*state="([^"]+)"[^>]*reason="([^"]*)"/);
    const state = statusMatch?.[1] || 'unknown';
    const reason = statusMatch?.[2] || 'nmap';
    if (state !== 'up') continue;

    const ipv4Match = block.match(/<address\s+addr="([^"]+)"\s+addrtype="ipv4"/);
    const ipv6Match = block.match(/<address\s+addr="([^"]+)"\s+addrtype="ipv6"/);
    const ipAddress = ipv4Match?.[1] || ipv6Match?.[1];
    if (!ipAddress) continue;

    const macMatch = block.match(/<address\s+addr="([^"]+)"\s+addrtype="mac"(?:\s+vendor="([^"]*)")?/);
    const macAddr = macMatch?.[1]?.toUpperCase() || null;
    const vendor = macMatch?.[2] ? decodeXml(macMatch[2]) : null;

    const hostMatch = block.match(/<hostname\s+name="([^"]+)"\s+type="([^"]*)"/);
    const hostname = hostMatch?.[1] ? decodeXml(hostMatch[1]) : null;

    const rttMatch = block.match(/<times\s+srtt="(\d+)"/);
    const rttMs = rttMatch ? Number((Number(rttMatch[1]) / 1000).toFixed(2)) : null;

    const osMatch = block.match(/<osmatch\s+name="([^"]+)"\s+accuracy="(\d+)"/);
    const osGuess = osMatch?.[1] ? decodeXml(osMatch[1]) : null;
    const osAcc = osMatch?.[2] ? Number(osMatch[2]) : null;

    const openPorts: OpenPortInfo[] = [];
    const portRegex = /<port\s+protocol="(tcp|udp)"\s+portid="(\d+)">([\s\S]*?)<\/port>/g;
    let pMatch: RegExpExecArray | null;
    while ((pMatch = portRegex.exec(block)) !== null) {
      const protocol = pMatch[1] as 'tcp' | 'udp';
      const port = Number(pMatch[2]);
      const inner = pMatch[3];
      const pState = inner.match(/<state\s+state="([^"]+)"/)?.[1] || 'unknown';
      if (pState !== 'open') continue;
      const svcName = inner.match(/<service\s+[^>]*name="([^"]*)"/)?.[1] || 'unknown';
      const product = inner.match(/product="([^"]*)"/)?.[1];
      const version = inner.match(/version="([^"]*)"/)?.[1];
      const extraInfo = inner.match(/extrainfo="([^"]*)"/)?.[1];

      openPorts.push({
        port,
        protocol,
        state: pState,
        service: decodeXml(svcName),
        product: product ? decodeXml(product) : undefined,
        version: version ? decodeXml(version) : undefined,
        extraInfo: extraInfo ? decodeXml(extraInfo) : undefined,
      });
    }

    const cls = classifyDeviceWithEvidence({
      ip: ipAddress,
      gatewayIp,
      vendor,
      hostname,
      osGuess,
      openPorts,
    });

    devices.push({
      id: randomUUID(),
      ipAddress,
      macAddress: macAddr
        ? collected(macAddr, 'Nmap ARP/MAC')
        : unavailable('MAC unavailable (L3 routed host or non-privileged scan without ARP)'),
      vendor: vendor
        ? collected(vendor, 'Nmap MAC OUI DB')
        : unavailable(macAddr ? 'Vendor OUI not matched in Nmap database' : 'No MAC address'),
      hostname: hostname ? collected(hostname, 'Nmap DNS/NetBIOS') : unavailable('Hostname did not resolve'),
      reverseDns: hostname ? collected(hostname, 'PTR record') : unavailable('No PTR record'),
      status: 'online',
      detectionMethod: `Nmap (${profile}, reason: ${reason})`,
      firstDiscoveredAt: scanTime,
      lastDiscoveredAt: scanTime,
      responseTimeMs: rttMs !== null ? collected(rttMs, 'Nmap srtt') : unavailable('RTT not measured'),
      osGuess: osGuess
        ? inferred(osGuess, `Nmap OS fingerprint match (${osAcc}% confidence — probabilistic, not guaranteed)`, 'Nmap -O')
        : unavailable(profile === 'advanced_diagnostics' ? 'Insufficient open/closed ports for OS fingerprinting' : 'OS fingerprinting not run in this scan profile'),
      osConfidence: osAcc,
      deviceType: cls.type,
      classificationConfidence: cls.confidence,
      classificationEvidence: cls.evidence,
      openPorts,
      scanSource: 'nmap',
    });
  }

  return devices;
}

async function probeTcpPort(ip: string, port: number, timeoutMs = 450): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, ip);
  });
}

const WELL_KNOWN_PORTS: Array<{ port: number; service: string }> = [
  { port: 22, service: 'ssh' },
  { port: 53, service: 'domain' },
  { port: 80, service: 'http' },
  { port: 135, service: 'msrpc' },
  { port: 139, service: 'netbios-ssn' },
  { port: 443, service: 'https' },
  { port: 445, service: 'microsoft-ds' },
  { port: 548, service: 'afp' },
  { port: 554, service: 'rtsp' },
  { port: 631, service: 'ipp' },
  { port: 3306, service: 'mysql' },
  { port: 3389, service: 'ms-wbt-server' },
  { port: 5000, service: 'upnp/nas-http' },
  { port: 8080, service: 'http-proxy' },
  { port: 9100, service: 'jetdirect' },
];

async function runNativeFallbackDiscovery(params: {
  target: string;
  excludedIps: string[];
  profile: ScanProfileId;
  gatewayIp: string | null;
  localIp: string | null;
  arpMap: Map<string, string>;
  startedAt: string;
}): Promise<{ devices: DiscoveredDevice[]; limitations: string[] }> {
  const { ips, truncated, totalInRange } = expandIpv4Targets(params.target, params.excludedIps, 256);
  const limitations: string[] = [
    'Nmap is not installed — using native OS ping sweep, ARP neighbor cache, reverse DNS, and TCP connect probing.',
    'OS fingerprinting and detailed banner service version detection require Nmap.',
  ];
  if (truncated) {
    limitations.push(`Target range contained ${totalInRange} hosts; native fallback capped sweep at 256 hosts.`);
  }

  const pingOne = async (ip: string): Promise<{ ip: string; up: boolean; rttMs: number | null; method: string }> => {
    const isWin = process.platform === 'win32';
    const args = isWin ? ['-n', '1', '-w', '450', ip] : ['-c', '1', '-W', '1', ip];
    const t0 = Date.now();
    const res = await safeExecFile('ping', args, 1500);
    const elapsed = Date.now() - t0;
    if (res.ok) {
      const m = res.stdout.match(/(?:time|temps|zeit|tiempo)\s*([=<])\s*([0-9.,]+)\s*ms/i);
      const parsedRtt = m ? (m[1] === '<' && Number(m[2].replace(',', '.')) <= 1 ? 0.5 : Number(m[2].replace(',', '.'))) : elapsed;
      return { ip, up: true, rttMs: parsedRtt, method: 'ICMP Echo' };
    }
    if (ip === params.localIp) {
      return { ip, up: true, rttMs: 0.1, method: 'Local host interface' };
    }
    if (params.arpMap.has(ip)) {
      return { ip, up: true, rttMs: null, method: 'OS ARP cache' };
    }
    return { ip, up: false, rttMs: null, method: 'None' };
  };

  // Run with bounded concurrency of 24
  const liveHosts: Array<{ ip: string; rttMs: number | null; method: string }> = [];
  const queue = [...ips];
  const workers = Array.from({ length: Math.min(24, Math.max(1, queue.length)) }, async () => {
    while (queue.length > 0) {
      const ip = queue.shift();
      if (!ip) break;
      const r = await pingOne(ip);
      if (r.up) liveHosts.push({ ip: r.ip, rttMs: r.rttMs, method: r.method });
    }
  });
  await Promise.all(workers);

  // Refresh ARP cache after ping sweep
  const netAfter = await collectNetworkConfiguration(false);
  const refreshedArp = new Map(params.arpMap);
  for (const entry of netAfter.arpTable) {
    refreshedArp.set(entry.ipAddress, entry.macAddress);
  }

  const doPortCheck = params.profile !== 'basic_discovery';
  const devices: DiscoveredDevice[] = [];

  for (const host of liveHosts) {
    let ptr: string | null = null;
    try {
      const names = await dns.reverse(host.ip);
      ptr = names[0] || null;
    } catch {
      ptr = null;
    }

    const openPorts: OpenPortInfo[] = [];
    if (doPortCheck) {
      const checks = await Promise.all(
        WELL_KNOWN_PORTS.map(async (p) => ((await probeTcpPort(host.ip, p.port, 400)) ? p : null))
      );
      for (const hit of checks) {
        if (hit) {
          openPorts.push({
            port: hit.port,
            protocol: 'tcp',
            state: 'open',
            service: hit.service,
          });
        }
      }
    }

    const mac = refreshedArp.get(host.ip) || null;
    const cls = classifyDeviceWithEvidence({
      ip: host.ip,
      gatewayIp: params.gatewayIp,
      vendor: null,
      hostname: ptr,
      osGuess: null,
      openPorts,
    });

    devices.push({
      id: randomUUID(),
      ipAddress: host.ip,
      macAddress: mac ? collected(mac, 'ARP neighbor table') : unavailable('MAC not present in local L2 ARP table'),
      vendor: unavailable('MAC OUI vendor lookup database requires Nmap'),
      hostname: ptr ? collected(ptr, 'Reverse DNS') : unavailable('No reverse DNS PTR record'),
      reverseDns: ptr ? collected(ptr, 'dns.reverse()') : unavailable('No PTR record'),
      status: 'online',
      detectionMethod: `Native fallback (${host.method})`,
      firstDiscoveredAt: params.startedAt,
      lastDiscoveredAt: params.startedAt,
      responseTimeMs: host.rttMs !== null ? collected(host.rttMs, host.method) : unavailable('RTT not measured'),
      osGuess: unavailable('OS fingerprinting requires Nmap (-O)'),
      osConfidence: null,
      deviceType: cls.type,
      classificationConfidence: cls.confidence,
      classificationEvidence: cls.evidence,
      openPorts,
      scanSource: 'native_fallback',
    });
  }

  devices.sort((a, b) => a.ipAddress.localeCompare(b.ipAddress, undefined, { numeric: true }));
  return { devices, limitations };
}

export interface DiscoveryRequest {
  target: string;
  excludedIps?: string[];
  profile: ScanProfileId;
  authorizeExternal?: boolean;
  authorizeAggressive?: boolean;
}

export async function runNetworkDiscovery(req: DiscoveryRequest): Promise<DiscoveryScanRecord> {
  const target = req.target.trim();
  if (!isValidTargetSpec(target)) {
    throw new Error('Invalid target specification. Provide a valid IPv4 address, CIDR (e.g. 192.168.1.0/24), or IPv4 range.');
  }

  const excludedIps = (req.excludedIps || []).map((x) => x.trim()).filter(Boolean);
  for (const ex of excludedIps) {
    if (!isValidIpv4(ex)) {
      throw new Error(`Invalid excluded IP address: ${ex}`);
    }
  }

  // Verify external target authorization
  const baseIp = target.split('/')[0].split('-')[0];
  if (isValidIpv4(baseIp) && !isPrivateOrLinkLocalIp(baseIp) && !req.authorizeExternal) {
    throw new Error('Scanning non-private/external IP addresses requires explicit user authorization.');
  }

  if (req.profile === 'advanced_diagnostics' && !req.authorizeAggressive) {
    throw new Error('Profile 4 (Advanced Diagnostics) requires explicit authorization confirmation.');
  }

  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const netCfg = await collectNetworkConfiguration(false);
  const gatewayIp = netCfg.primaryGateway.value;
  const localIp = netCfg.primaryLocalIp.value;
  const arpMap = new Map(netCfg.arpTable.map((a) => [a.ipAddress, a.macAddress]));

  const nmapStatus = await detectNmapStatus();
  const limitations: string[] = [];

  if (nmapStatus.installed && nmapStatus.executablePath) {
    const args: string[] = [];
    let methodology = '';

    if (req.profile === 'basic_discovery') {
      args.push('-sn', '-T3');
      methodology = 'Nmap Profile 1 — Basic Host Discovery (nmap -sn -T3)';
    } else if (req.profile === 'standard_inventory') {
      args.push('-F', '-T3');
      methodology = 'Nmap Profile 2 — Standard Authorized Inventory (nmap -F -T3 top 100 ports)';
    } else if (req.profile === 'service_identification') {
      args.push('-sV', '--version-intensity', '5', '-F', '-T3');
      methodology = 'Nmap Profile 3 — Service & Version Identification (nmap -sV -F -T3)';
    } else {
      args.push('-sV', '-O', '--osscan-guess', '--traceroute', '-T3');
      methodology = 'Nmap Profile 4 — Advanced Diagnostics (nmap -sV -O --traceroute)';
    }

    if (excludedIps.length > 0) {
      args.push('--exclude', excludedIps.join(','));
    }
    args.push('-oX', '-', target);

    const execRes = await safeExecFile(nmapStatus.executablePath, args, 120000);
    const completedAt = new Date().toISOString();
    const durationMs = Date.now() - t0;

    if (!execRes.ok && !execRes.stdout.includes('<nmaprun')) {
      return {
        id: randomUUID(),
        startedAt,
        completedAt,
        durationMs,
        target,
        excludedIps,
        profile: req.profile,
        methodology,
        engineUsed: 'nmap',
        status: 'failed',
        error: execRes.stderr?.trim() || execRes.error || 'Nmap execution failed',
        limitations: ['Nmap command returned an error before producing scan results.'],
        devicesFound: 0,
        devicesOnline: 0,
        devicesOffline: 0,
        devicesWithMac: 0,
        devicesWithOpenPorts: 0,
        devices: [],
      };
    }

    if (execRes.stderr && /requires root|administrator|npcap|privileges/i.test(execRes.stderr)) {
      limitations.push(execRes.stderr.trim());
    }

    const devices = parseNmapXml(execRes.stdout, req.profile, gatewayIp, completedAt);
    if (devices.length === 0) {
      limitations.push('Zero live hosts responded on the target range (hosts may block ICMP/TCP probes or subnet may have no active peers).');
    }

    return {
      id: randomUUID(),
      startedAt,
      completedAt,
      durationMs,
      target,
      excludedIps,
      profile: req.profile,
      methodology,
      engineUsed: 'nmap',
      status: 'completed',
      limitations,
      devicesFound: devices.length,
      devicesOnline: devices.filter((d) => d.status === 'online').length,
      devicesOffline: 0,
      devicesWithMac: devices.filter((d) => d.macAddress.status === 'collected').length,
      devicesWithOpenPorts: devices.filter((d) => d.openPorts.length > 0).length,
      devices,
    };
  }

  // Native fallback when Nmap is not installed
  const fallback = await runNativeFallbackDiscovery({
    target,
    excludedIps,
    profile: req.profile,
    gatewayIp,
    localIp,
    arpMap,
    startedAt,
  });
  const completedAt = new Date().toISOString();
  const durationMs = Date.now() - t0;

  if (fallback.devices.length === 0) {
    fallback.limitations.push('Zero live hosts responded to ICMP echo or appeared in the local ARP table.');
  }

  return {
    id: randomUUID(),
    startedAt,
    completedAt,
    durationMs,
    target,
    excludedIps,
    profile: req.profile,
    methodology: `Native Discovery Fallback (${req.profile === 'basic_discovery' ? 'ICMP + ARP + Reverse DNS' : 'ICMP + ARP + Reverse DNS + TCP connect common ports'})`,
    engineUsed: 'native_fallback',
    status: 'completed',
    limitations: fallback.limitations,
    devicesFound: fallback.devices.length,
    devicesOnline: fallback.devices.filter((d) => d.status === 'online').length,
    devicesOffline: 0,
    devicesWithMac: fallback.devices.filter((d) => d.macAddress.status === 'collected').length,
    devicesWithOpenPorts: fallback.devices.filter((d) => d.openPorts.length > 0).length,
    devices: fallback.devices,
  };
}
