import { jsPDF } from 'jspdf';
import * as autoTableMod from 'jspdf-autotable';

const autoTable = (
  (autoTableMod as unknown as { autoTable?: typeof import('jspdf-autotable').default }).autoTable ||
  (autoTableMod as unknown as { default?: { autoTable?: typeof import('jspdf-autotable').default; default?: typeof import('jspdf-autotable').default } }).default?.autoTable ||
  (autoTableMod as unknown as { default?: { default?: typeof import('jspdf-autotable').default } }).default?.default ||
  (autoTableMod as unknown as { default: typeof import('jspdf-autotable').default }).default
);
import type {
  DataField,
  DiagnosticTestResult,
  DiscoveryScanRecord,
  HardwareInventory,
  NetworkConfiguration,
  NmapStatus,
  SystemIdentity,
} from '../../src/types/netvision.ts';

export interface FullReportBundle {
  generatedAt: string;
  system: SystemIdentity;
  hardware: HardwareInventory;
  network: NetworkConfiguration;
  nmapStatus: NmapStatus;
  latestScan: DiscoveryScanRecord | null;
  diagnostics: DiagnosticTestResult[];
}

function fmtField(f: DataField<unknown> | undefined | null): string {
  if (!f) return 'Not available';
  if (f.value !== null && f.value !== undefined && f.value !== '') {
    if (f.status === 'inferred') return `${String(f.value)} (Inferred)`;
    return String(f.value);
  }
  const map: Record<string, string> = {
    unavailable: 'Not available',
    access_denied: 'Access denied',
    unsupported: 'Unsupported',
    failed: 'Collection failed',
    not_scanned: 'Not yet scanned',
  };
  const label = map[f.status] || 'Not available';
  return f.reason ? `${label} — ${f.reason}` : label;
}

function fmtBytes(bytes: number | null | undefined): string {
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

function csvEscape(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function buildCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvEscape).join(',')];
  for (const row of rows) {
    lines.push(row.map(csvEscape).join(','));
  }
  return '\uFEFF' + lines.join('\r\n'); // UTF-8 BOM + CRLF for Excel on Windows
}

export type CsvExportKind =
  | 'computer_inventory'
  | 'hardware_inventory'
  | 'network_adapters'
  | 'ip_configuration'
  | 'dns_information'
  | 'routing_table'
  | 'arp_table'
  | 'discovered_devices'
  | 'open_ports'
  | 'services'
  | 'diagnostic_results';

export function generateCsvExport(kind: CsvExportKind, bundle: FullReportBundle): { filename: string; content: string } {
  const ts = bundle.generatedAt.replace(/[:.]/g, '-');
  const { system, hardware, network, latestScan, diagnostics } = bundle;

  switch (kind) {
    case 'computer_inventory': {
      const rows: unknown[][] = [
        ['Collected At', bundle.generatedAt, 'collected', ''],
        ['Operating System', system.osName.value, system.osName.status, system.osName.reason || ''],
        ['OS Edition', system.osEdition.value, system.osEdition.status, system.osEdition.reason || ''],
        ['OS Version', system.osVersion.value, system.osVersion.status, system.osVersion.reason || ''],
        ['OS Build', system.osBuild.value, system.osBuild.status, system.osBuild.reason || ''],
        ['Architecture', system.architecture.value, system.architecture.status, system.architecture.reason || ''],
        ['Hostname', system.hostname.value, system.hostname.status, system.hostname.reason || ''],
        ['Manufacturer', system.manufacturer.value, system.manufacturer.status, system.manufacturer.reason || ''],
        ['Model', system.model.value, system.model.status, system.model.reason || ''],
        ['BIOS Manufacturer', system.biosManufacturer.value, system.biosManufacturer.status, system.biosManufacturer.reason || ''],
        ['BIOS Version', system.biosVersion.value, system.biosVersion.status, system.biosVersion.reason || ''],
        ['Motherboard Manufacturer', system.motherboardManufacturer.value, system.motherboardManufacturer.status, system.motherboardManufacturer.reason || ''],
        ['Motherboard Model', system.motherboardModel.value, system.motherboardModel.status, system.motherboardModel.reason || ''],
        ['Serial Number', system.serialNumber.value, system.serialNumber.status, system.serialNumber.reason || ''],
        ['System UUID', system.systemUuid.value, system.systemUuid.status, system.systemUuid.reason || ''],
        ['Current User', system.currentUser.value, system.currentUser.status, system.currentUser.reason || ''],
        ['Domain / Workgroup', system.domainOrWorkgroup.value, system.domainOrWorkgroup.status, system.domainOrWorkgroup.reason || ''],
        ['Admin Privileges', system.isAdmin.value, system.isAdmin.status, system.isAdmin.reason || ''],
        ['UAC Status', system.uacStatus.value, system.uacStatus.status, system.uacStatus.reason || ''],
        ['Virtual Machine', system.isVirtualMachine.value, system.isVirtualMachine.status, system.isVirtualMachine.reason || ''],
        ['Hypervisor', system.hypervisor.value, system.hypervisor.status, system.hypervisor.reason || ''],
      ];
      return {
        filename: `netvision_computer_inventory_${ts}.csv`,
        content: buildCsv(['Property', 'Value', 'Status', 'Notes'], rows),
      };
    }

    case 'hardware_inventory': {
      const rows: unknown[][] = [
        ['CPU', 'Model', hardware.cpu.model.value, hardware.cpu.model.status, hardware.cpu.model.reason || ''],
        ['CPU', 'Manufacturer', hardware.cpu.manufacturer.value, hardware.cpu.manufacturer.status, hardware.cpu.manufacturer.reason || ''],
        ['CPU', 'Physical Cores', hardware.cpu.physicalCores.value, hardware.cpu.physicalCores.status, hardware.cpu.physicalCores.reason || ''],
        ['CPU', 'Logical Processors', hardware.cpu.logicalProcessors.value, hardware.cpu.logicalProcessors.status, hardware.cpu.logicalProcessors.reason || ''],
        ['CPU', 'Current Clock (MHz)', hardware.cpu.currentClockMhz.value, hardware.cpu.currentClockMhz.status, hardware.cpu.currentClockMhz.reason || ''],
        ['CPU', 'Utilization (%)', hardware.cpu.utilizationPercent.value, hardware.cpu.utilizationPercent.status, hardware.cpu.utilizationPercent.reason || ''],
        ['CPU', 'Temperature (C)', hardware.cpu.temperatureCelsius.value, hardware.cpu.temperatureCelsius.status, hardware.cpu.temperatureCelsius.reason || ''],
        ['Memory', 'Installed RAM', fmtBytes(hardware.memory.totalBytes.value), hardware.memory.totalBytes.status, ''],
        ['Memory', 'Available RAM', fmtBytes(hardware.memory.availableBytes.value), hardware.memory.availableBytes.status, ''],
        ['Memory', 'Utilization (%)', hardware.memory.utilizationPercent.value, hardware.memory.utilizationPercent.status, ''],
      ];
      for (const dk of hardware.storage.physicalDisks) {
        rows.push(['Disk', dk.model.value || dk.deviceId.value, fmtBytes(dk.capacityBytes.value), dk.mediaType.status, `${dk.mediaType.value || ''} ${dk.smartHealth.value || ''}`]);
      }
      for (const g of hardware.graphics) {
        rows.push(['GPU', g.model.value, fmtBytes(g.dedicatedMemoryBytes.value), g.model.status, g.driverVersion.value || '']);
      }
      return {
        filename: `netvision_hardware_inventory_${ts}.csv`,
        content: buildCsv(['Component', 'Item', 'Value', 'Status', 'Notes'], rows),
      };
    }

    case 'network_adapters': {
      const rows = network.adapters.map((a) => [
        a.name,
        a.description.value || '',
        a.manufacturer.value || '',
        a.macAddress.value || a.macAddress.reason || '',
        a.adapterType.value || '',
        a.isVirtual.value,
        a.connectionStatus.value || '',
        a.linkSpeedMbps.value ?? '',
        a.driverVersion.value || '',
        a.isActivePrimary,
      ]);
      return {
        filename: `netvision_network_adapters_${ts}.csv`,
        content: buildCsv(
          ['Name', 'Description', 'Manufacturer', 'MAC Address', 'Type', 'Virtual', 'Status', 'Link Speed (Mbps)', 'Driver Version', 'Active Primary'],
          rows
        ),
      };
    }

    case 'ip_configuration': {
      const rows = network.adapters.map((a) => [
        a.name,
        a.ipv4.addresses.map((x) => `${x.address}/${x.prefixLength}`).join('; '),
        a.ipv4.addresses.map((x) => x.netmask).join('; '),
        a.ipv4.defaultGateway.value || '',
        a.ipv4.dhcpEnabled.value ?? '',
        a.ipv4.dhcpServer.value || '',
        a.ipv6.globalAddresses.map((x) => `${x.address}/${x.prefixLength}`).join('; '),
        a.ipv6.linkLocalAddresses.map((x) => `${x.address}/${x.prefixLength}`).join('; '),
      ]);
      return {
        filename: `netvision_ip_configuration_${ts}.csv`,
        content: buildCsv(
          ['Adapter', 'IPv4/Prefix', 'Subnet Mask', 'Default Gateway', 'DHCP Enabled', 'DHCP Server', 'Global IPv6', 'Link-Local IPv6'],
          rows
        ),
      };
    }

    case 'dns_information': {
      const rows = network.adapters.map((a) => [
        a.name,
        a.dns.primary.value || '',
        a.dns.secondary.value || '',
        a.dns.allServers.join('; '),
        a.dns.suffix.value || '',
        a.dns.searchDomains.join('; '),
        a.dns.source.value || '',
      ]);
      return {
        filename: `netvision_dns_information_${ts}.csv`,
        content: buildCsv(['Adapter', 'Primary DNS', 'Secondary DNS', 'All DNS Servers', 'DNS Suffix', 'Search Domains', 'Source'], rows),
      };
    }

    case 'routing_table': {
      const rows = network.routes.map((r) => [
        r.destination,
        r.netmaskOrPrefix,
        r.gateway,
        r.interfaceName,
        r.metric ?? '',
        r.persistent ?? '',
      ]);
      return {
        filename: `netvision_routing_table_${ts}.csv`,
        content: buildCsv(['Destination', 'Netmask/Prefix', 'Gateway', 'Interface', 'Metric', 'Persistent'], rows),
      };
    }

    case 'arp_table': {
      const rows = network.arpTable.map((a) => [a.ipAddress, a.macAddress, a.interfaceName, a.state, a.type]);
      return {
        filename: `netvision_arp_table_${ts}.csv`,
        content: buildCsv(['IP Address', 'MAC Address', 'Interface', 'State', 'Type'], rows),
      };
    }

    case 'discovered_devices': {
      const devices = latestScan?.devices || [];
      const rows = devices.map((d) => [
        d.status,
        d.ipAddress,
        d.hostname.value || '',
        d.macAddress.value || d.macAddress.reason || '',
        d.vendor.value || '',
        d.deviceType,
        d.classificationConfidence,
        d.osGuess.value || '',
        d.responseTimeMs.value ?? '',
        d.openPorts.map((p) => `${p.port}/${p.protocol}`).join('; '),
        d.detectionMethod,
        d.lastDiscoveredAt,
      ]);
      return {
        filename: `netvision_discovered_devices_${ts}.csv`,
        content: buildCsv(
          ['Status', 'IP Address', 'Hostname', 'MAC Address', 'Manufacturer', 'Device Type', 'Confidence', 'OS Guess', 'RTT (ms)', 'Open Ports', 'Method', 'Last Seen'],
          rows
        ),
      };
    }

    case 'open_ports': {
      const rows: unknown[][] = [];
      for (const d of latestScan?.devices || []) {
        for (const p of d.openPorts) {
          rows.push([d.ipAddress, d.hostname.value || '', p.port, p.protocol, p.state, p.service, p.product || '', p.version || '']);
        }
      }
      return {
        filename: `netvision_open_ports_${ts}.csv`,
        content: buildCsv(['IP Address', 'Hostname', 'Port', 'Protocol', 'State', 'Service', 'Product', 'Version'], rows),
      };
    }

    case 'services': {
      const rows: unknown[][] = [];
      for (const d of latestScan?.devices || []) {
        for (const p of d.openPorts) {
          rows.push([d.ipAddress, p.service, `${p.port}/${p.protocol}`, p.product || '', p.version || '', p.extraInfo || '', d.scanSource]);
        }
      }
      return {
        filename: `netvision_services_${ts}.csv`,
        content: buildCsv(['Host IP', 'Service', 'Port/Proto', 'Product', 'Version', 'Extra Info', 'Scan Engine'], rows),
      };
    }

    case 'diagnostic_results': {
      const rows = diagnostics.map((t) => [
        t.testName,
        t.testType,
        t.target,
        t.startedAt,
        t.completedAt,
        t.passed ? 'PASSED' : 'FAILED',
        t.responseTimeMs ?? '',
        t.packetLossPercent ?? '',
        t.conclusion,
        t.errorDetails || '',
      ]);
      return {
        filename: `netvision_diagnostic_results_${ts}.csv`,
        content: buildCsv(
          ['Test Name', 'Type', 'Target', 'Started', 'Completed', 'Result', 'RTT (ms)', 'Packet Loss (%)', 'Conclusion', 'Error Details'],
          rows
        ),
      };
    }
  }
}

export function generateJsonExport(bundle: FullReportBundle): { filename: string; content: string } {
  const ts = bundle.generatedAt.replace(/[:.]/g, '-');
  return {
    filename: `netvision_full_report_${ts}.json`,
    content: JSON.stringify(bundle, null, 2),
  };
}

export function generatePdfReportBuffer(bundle: FullReportBundle): Buffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const { system, hardware, network, nmapStatus, latestScan, diagnostics } = bundle;
  const pageWidth = doc.internal.pageSize.getWidth();

  // 1. Report Cover
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 160, 'F');
  doc.setTextColor(248, 250, 252);
  doc.setFontSize(24);
  doc.text('NETVISION PRO', 40, 62);
  doc.setFontSize(12);
  doc.setTextColor(56, 189, 248);
  doc.text('Intelligent PC Diagnostics & Network Discovery Technical Report', 40, 86);
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  doc.text(`Generated: ${bundle.generatedAt}`, 40, 118);
  doc.text(`Target Host: ${fmtField(system.hostname)}  |  Platform: ${fmtField(system.osName)}`, 40, 134);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.text('Executive Summary & Data Integrity Notice', 40, 195);
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const notice =
    'All hardware, operating system, network configuration, discovery, and diagnostic entries in this report were collected directly from host system interfaces and authorized network probes. Fields marked Not available, Access denied, or Unsupported reflect genuine system boundaries.';
  doc.text(doc.splitTextToSize(notice, pageWidth - 80), 40, 212);

  // 2 & 3. Computer Identification & OS Info
  autoTable(doc, {
    startY: 255,
    head: [['Computer & OS Identification', 'Collected Value', 'Status']],
    body: [
      ['Operating System', fmtField(system.osName), system.osName.status],
      ['Edition / Version / Build', `${fmtField(system.osEdition)} | ${fmtField(system.osVersion)} | Build ${fmtField(system.osBuild)}`, system.osVersion.status],
      ['Architecture', fmtField(system.architecture), system.architecture.status],
      ['Hostname', fmtField(system.hostname), system.hostname.status],
      ['Manufacturer / Model', `${fmtField(system.manufacturer)} / ${fmtField(system.model)}`, system.model.status],
      ['BIOS', `${fmtField(system.biosManufacturer)} ${fmtField(system.biosVersion)}`, system.biosVersion.status],
      ['Motherboard', `${fmtField(system.motherboardManufacturer)} ${fmtField(system.motherboardModel)}`, system.motherboardModel.status],
      ['Serial Number / UUID', `${fmtField(system.serialNumber)} | ${fmtField(system.systemUuid)}`, system.serialNumber.status],
      ['User / Domain', `${fmtField(system.currentUser)} (${fmtField(system.domainOrWorkgroup)})`, system.currentUser.status],
      ['Privileges / UAC', `Admin: ${fmtField(system.isAdmin)} | UAC: ${fmtField(system.uacStatus)}`, system.isAdmin.status],
      ['VM / Hypervisor', `${fmtField(system.isVirtualMachine)} — ${fmtField(system.hypervisor)}`, system.hypervisor.status],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 9 },
    styles: { fontSize: 8.5, cellPadding: 4 },
  });

  // 4. Hardware Inventory
  doc.addPage();
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('Hardware Inventory', 40, 44);

  autoTable(doc, {
    startY: 56,
    head: [['Subsystem', 'Specification', 'Details']],
    body: [
      ['CPU', fmtField(hardware.cpu.model), `${fmtField(hardware.cpu.physicalCores)} cores / ${fmtField(hardware.cpu.logicalProcessors)} threads, ${fmtField(hardware.cpu.currentClockMhz)} MHz, Load: ${fmtField(hardware.cpu.utilizationPercent)}%`],
      ['Memory', `${fmtBytes(hardware.memory.totalBytes.value)} Total`, `Used: ${fmtBytes(hardware.memory.usedBytes.value)} (${fmtField(hardware.memory.utilizationPercent)}%), Slots: ${fmtField(hardware.memory.usedSlots)}/${fmtField(hardware.memory.totalSlots)}`],
      ...hardware.storage.physicalDisks.map((dk) => [
        'Physical Disk',
        fmtField(dk.model),
        `${fmtBytes(dk.capacityBytes.value)} · ${fmtField(dk.mediaType)} · Health: ${fmtField(dk.smartHealth)}`,
      ]),
      ...hardware.storage.volumes.map((v) => [
        'Volume',
        `${fmtField(v.mount)} (${fmtField(v.filesystem)})`,
        `Total ${fmtBytes(v.totalBytes.value)}, Free ${fmtBytes(v.freeBytes.value)}`,
      ]),
      ...hardware.graphics.map((g) => [
        'Graphics',
        fmtField(g.model),
        `VRAM: ${fmtBytes(g.dedicatedMemoryBytes.value)} · Driver: ${fmtField(g.driverVersion)}`,
      ]),
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 9 },
    styles: { fontSize: 8.5, cellPadding: 4 },
  });

  // 5, 6, 7, 8. Network Adapters, IP, DNS, Routing
  doc.addPage();
  doc.setFontSize(13);
  doc.text('Network Configuration, Adapters, DNS & Routing', 40, 44);
  doc.setFontSize(9);
  doc.text(
    `Active Adapter: ${fmtField(network.activeAdapterName)}  |  Local IP: ${fmtField(network.primaryLocalIp)}  |  Subnet: ${fmtField(network.primarySubnetCidr)}  |  Gateway: ${fmtField(network.primaryGateway)}  |  Public IPv4: ${fmtField(network.publicNetwork.ipv4)}`,
    40,
    60,
    { maxWidth: pageWidth - 80 }
  );

  autoTable(doc, {
    startY: 82,
    head: [['Adapter', 'MAC', 'Status', 'IPv4 Addresses', 'Gateway', 'DNS Servers']],
    body: network.adapters.map((a) => [
      a.name + (a.isActivePrimary ? ' (Primary)' : ''),
      fmtField(a.macAddress),
      fmtField(a.connectionStatus),
      a.ipv4.addresses.map((x) => `${x.address}/${x.prefixLength}`).join(', ') || 'None',
      fmtField(a.ipv4.defaultGateway),
      a.dns.allServers.join(', ') || 'None',
    ]),
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 4 },
  });

  const afterAdaptersY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 200;
  autoTable(doc, {
    startY: afterAdaptersY + 18,
    head: [['Route Destination', 'Mask/Prefix', 'Gateway', 'Interface', 'Metric']],
    body:
      network.routes.length > 0
        ? network.routes.slice(0, 25).map((r) => [r.destination, r.netmaskOrPrefix || '-', r.gateway, r.interfaceName, r.metric ?? '-'])
        : [['No routing entries collected', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 3.5 },
  });

  // 9, 10, 11, 12. Network Discovery Summary, Devices, Open Ports & Services
  doc.addPage();
  doc.setFontSize(13);
  doc.text('Network Discovery & Device Inventory', 40, 44);
  doc.setFontSize(9);
  const scanSummaryText = latestScan
    ? `Scan Target: ${latestScan.target}  |  Profile: ${latestScan.profile}  |  Engine: ${latestScan.engineUsed}  |  Methodology: ${latestScan.methodology}  |  Devices: ${latestScan.devicesFound}  |  Duration: ${latestScan.durationMs} ms`
    : `No network discovery scan has been executed yet. Nmap status: ${nmapStatus.installed ? `Installed v${nmapStatus.version}` : 'Not installed (native fallback ready)'}.`;
  doc.text(doc.splitTextToSize(scanSummaryText, pageWidth - 80), 40, 60);

  autoTable(doc, {
    startY: 92,
    head: [['IP Address', 'Hostname', 'MAC / Vendor', 'Type (Confidence)', 'OS Guess', 'Open Ports']],
    body:
      latestScan && latestScan.devices.length > 0
        ? latestScan.devices.map((d) => [
            d.ipAddress,
            fmtField(d.hostname),
            `${fmtField(d.macAddress)}\n${d.vendor.value || ''}`,
            `${d.deviceType} (${d.classificationConfidence})`,
            fmtField(d.osGuess),
            d.openPorts.map((p) => `${p.port}/${p.protocol} ${p.service}${p.version ? ` ${p.version}` : ''}`).join(', ') || 'None scanned/open',
          ])
        : [['No discovered devices recorded', '-', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 4 },
  });

  // 13, 14, 15, 16. Diagnostics, Methodology & Limitations
  const afterDevicesY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 220;
  autoTable(doc, {
    startY: afterDevicesY + 18,
    head: [['Diagnostic Test', 'Target', 'Result', 'RTT (ms)', 'Conclusion']],
    body:
      diagnostics.length > 0
        ? diagnostics.slice(0, 20).map((t) => [
            t.testName,
            t.target,
            t.passed ? 'PASSED' : 'FAILED',
            t.responseTimeMs ?? '-',
            t.conclusion,
          ])
        : [['No diagnostic tests recorded in current history', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 4 },
  });

  const limitations: string[] = [];
  if (!nmapStatus.installed) limitations.push(`Nmap not installed: ${nmapStatus.error || 'fallback engine used'}`);
  if (latestScan?.limitations?.length) limitations.push(...latestScan.limitations);
  if (system.serialNumber.status !== 'collected') limitations.push(`System Serial Number: ${fmtField(system.serialNumber)}`);
  if (hardware.cpu.temperatureCelsius.status !== 'collected') limitations.push(`CPU Temperature: ${fmtField(hardware.cpu.temperatureCelsius)}`);

  const afterDiagY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 400;
  if (afterDiagY < 700) {
    doc.setFontSize(11);
    doc.text('Scan Methodology & Collection Limitations', 40, afterDiagY + 24);
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const limText = limitations.length > 0 ? limitations.map((l) => `• ${l}`).join('\n') : 'All primary collectors completed without reported limitations.';
    doc.text(doc.splitTextToSize(limText, pageWidth - 80), 40, afterDiagY + 40);
  }

  const arrayBuffer = doc.output('arraybuffer');
  return Buffer.from(arrayBuffer);
}
