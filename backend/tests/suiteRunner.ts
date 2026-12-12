import type { AutomatedTestResultItem, AutomatedTestSuiteReport } from '../../src/types/netvision.ts';
import { collectSystemIdentity } from '../system/osCollector.ts';
import { collectHardwareInventory } from '../hardware/hardwareCollector.ts';
import { collectNetworkConfiguration } from '../network/networkCollector.ts';
import { detectNmapStatus, runNetworkDiscovery } from '../nmap/nmapEngine.ts';
import {
  calculateIpv4SubnetCidr,
  isValidIpv4,
  isValidIpv4Cidr,
  isValidTargetSpec,
} from '../utils/exec.ts';
import {
  generateCsvExport,
  generateJsonExport,
  generatePdfReportBuffer,
  type FullReportBundle,
} from '../exports/exportEngine.ts';
import { runPingDiagnostic } from '../diagnostics/diagnosticsEngine.ts';
import { initDatabase } from '../database/db.ts';

async function runCheck(
  name: string,
  category: string,
  fn: () => Promise<'passed' | { status: 'passed' | 'skipped'; message?: string }>
): Promise<AutomatedTestResultItem> {
  const t0 = Date.now();
  try {
    const res = await fn();
    if (typeof res === 'string') {
      return { name, category, status: res, durationMs: Date.now() - t0 };
    }
    return { name, category, status: res.status, message: res.message, durationMs: Date.now() - t0 };
  } catch (err) {
    return {
      name,
      category,
      status: 'failed',
      durationMs: Date.now() - t0,
      message: (err as Error).message,
    };
  }
}

export async function runAutomatedTestSuite(): Promise<AutomatedTestSuiteReport> {
  await initDatabase();
  const results: AutomatedTestResultItem[] = [];

  const sys = await collectSystemIdentity();
  const hw = await collectHardwareInventory();
  const netCfg = await collectNetworkConfiguration(false);
  const nmap = await detectNmapStatus();

  // 1. Operating system detection
  results.push(
    await runCheck('1. Operating system detection', 'System', async () => {
      if (sys.osName.status !== 'collected' || !sys.osName.value) throw new Error('OS name not collected');
      return { status: 'passed', message: `Detected ${sys.osName.value} (${sys.platform})` };
    })
  );

  // 2. Windows version identification
  results.push(
    await runCheck('2. Windows version identification', 'System', async () => {
      if (process.platform !== 'win32') {
        return { status: 'skipped', message: `Host OS is ${process.platform}, not Windows; OS version collected as ${sys.osVersion.value}` };
      }
      if (!sys.osEdition.value || !sys.osBuild.value) throw new Error('Windows edition or build missing');
      return { status: 'passed', message: `${sys.osName.value} ${sys.osEdition.value} Build ${sys.osBuild.value}` };
    })
  );

  // 3. Computer hostname
  results.push(
    await runCheck('3. Computer hostname', 'System', async () => {
      if (sys.hostname.status !== 'collected' || !sys.hostname.value) throw new Error('Hostname missing');
      return { status: 'passed', message: sys.hostname.value };
    })
  );

  // 4. CPU information
  results.push(
    await runCheck('4. CPU information', 'Hardware', async () => {
      if (!hw.cpu.model.value || !hw.cpu.logicalProcessors.value) throw new Error('CPU model or logical cores missing');
      return { status: 'passed', message: `${hw.cpu.model.value} (${hw.cpu.logicalProcessors.value} logical)` };
    })
  );

  // 5. RAM information
  results.push(
    await runCheck('5. RAM information', 'Hardware', async () => {
      if (!hw.memory.totalBytes.value || hw.memory.totalBytes.value <= 0) throw new Error('RAM total bytes invalid');
      return { status: 'passed', message: `${(hw.memory.totalBytes.value / 1024 ** 3).toFixed(2)} GB total` };
    })
  );

  // 6. Disk information
  results.push(
    await runCheck('6. Disk information', 'Hardware', async () => {
      if (hw.storage.volumes.length === 0 && hw.storage.physicalDisks.length === 0) {
        throw new Error('No storage volumes or physical disks collected');
      }
      return {
        status: 'passed',
        message: `${hw.storage.physicalDisks.length} physical disk(s), ${hw.storage.volumes.length} volume(s)`,
      };
    })
  );

  // 7. Network adapter detection
  results.push(
    await runCheck('7. Network adapter detection', 'Network', async () => {
      if (netCfg.adapters.length === 0) throw new Error('Zero network adapters detected');
      return { status: 'passed', message: `${netCfg.adapters.length} adapter(s) detected` };
    })
  );

  // 8. MAC address collection
  results.push(
    await runCheck('8. MAC address collection', 'Network', async () => {
      const withMac = netCfg.adapters.filter((a) => a.macAddress.status === 'collected');
      if (withMac.length === 0) {
        return { status: 'skipped', message: 'Only loopback/sandbox interface present without hardware MAC address' };
      }
      return { status: 'passed', message: `${withMac.length} adapter(s) with MAC address` };
    })
  );

  // 9. IPv4 collection
  results.push(
    await runCheck('9. IPv4 collection', 'Network', async () => {
      const ipv4s = netCfg.adapters.flatMap((a) => a.ipv4.addresses);
      if (ipv4s.length === 0) throw new Error('No IPv4 addresses collected');
      return { status: 'passed', message: `${ipv4s.length} IPv4 address(es) collected` };
    })
  );

  // 10. IPv6 collection
  results.push(
    await runCheck('10. IPv6 collection', 'Network', async () => {
      const ipv6s = netCfg.adapters.flatMap((a) => [...a.ipv6.globalAddresses, ...a.ipv6.linkLocalAddresses]);
      if (ipv6s.length === 0) {
        return { status: 'skipped', message: 'IPv6 is not assigned on this host interface' };
      }
      return { status: 'passed', message: `${ipv6s.length} IPv6 address(es) collected` };
    })
  );

  // 11. Gateway detection
  results.push(
    await runCheck('11. Gateway detection', 'Network', async () => {
      if (netCfg.primaryGateway.status !== 'collected') {
        return { status: 'skipped', message: netCfg.primaryGateway.reason || 'No default gateway exposed' };
      }
      return { status: 'passed', message: netCfg.primaryGateway.value || '' };
    })
  );

  // 12. DNS detection
  results.push(
    await runCheck('12. DNS detection', 'Network', async () => {
      if (netCfg.primaryDnsServers.length === 0) {
        return { status: 'skipped', message: 'No DNS server listed on host resolver configuration' };
      }
      return { status: 'passed', message: netCfg.primaryDnsServers.join(', ') };
    })
  );

  // 13. Routing table collection
  results.push(
    await runCheck('13. Routing table collection', 'Network', async () => {
      if (netCfg.routes.length === 0) {
        return { status: 'skipped', message: netCfg.routesStatus.reason || 'Routing table empty/restricted' };
      }
      return { status: 'passed', message: `${netCfg.routes.length} route entries` };
    })
  );

  // 14. ARP table collection
  results.push(
    await runCheck('14. ARP table collection', 'Network', async () => {
      if (netCfg.arpTable.length === 0) {
        return { status: 'skipped', message: netCfg.arpStatus.reason || 'ARP cache empty' };
      }
      return { status: 'passed', message: `${netCfg.arpTable.length} ARP entries` };
    })
  );

  // 15. Nmap installation detection
  results.push(
    await runCheck('15. Nmap installation detection', 'Nmap', async () => {
      if (typeof nmap.installed !== 'boolean') throw new Error('Nmap status invalid');
      return {
        status: 'passed',
        message: nmap.installed ? `Installed at ${nmap.executablePath}` : 'Accurately detected Nmap not installed (fallback active)',
      };
    })
  );

  // 16. Nmap version verification
  results.push(
    await runCheck('16. Nmap version verification', 'Nmap', async () => {
      if (!nmap.installed) {
        return { status: 'skipped', message: 'Nmap is not installed on this host' };
      }
      if (!nmap.version) throw new Error('Nmap installed but version failed to parse');
      return { status: 'passed', message: `Nmap v${nmap.version}` };
    })
  );

  // 17. Local network calculation
  results.push(
    await runCheck('17. Local network calculation', 'Discovery', async () => {
      const calc = calculateIpv4SubnetCidr('192.168.10.42', '255.255.255.0');
      if (calc !== '192.168.10.0/24') throw new Error(`Expected 192.168.10.0/24, got ${calc}`);
      const calc22 = calculateIpv4SubnetCidr('10.20.31.5', '255.255.252.0');
      if (calc22 !== '10.20.28.0/22') throw new Error(`Expected 10.20.28.0/22, got ${calc22}`);
      return { status: 'passed', message: 'CIDR subnet calculator verified (/24 and /22)' };
    })
  );

  // 18. Authorized subnet discovery (loopback /32 safe self-scan)
  let sampleScan = null;
  results.push(
    await runCheck('18. Authorized host discovery', 'Discovery', async () => {
      sampleScan = await runNetworkDiscovery({
        target: '127.0.0.1',
        profile: 'basic_discovery',
      });
      if (sampleScan.status !== 'completed') throw new Error(sampleScan.error || 'Discovery failed');
      return {
        status: 'passed',
        message: `Completed via ${sampleScan.engineUsed} (${sampleScan.devicesFound} host(s), ${sampleScan.durationMs} ms)`,
      };
    })
  );

  // 19. Device result parsing & input validation
  results.push(
    await runCheck('19. Device result & target validation', 'Discovery', async () => {
      if (!isValidIpv4('192.168.1.1') || isValidIpv4('999.1.1.1')) throw new Error('IPv4 validator failed');
      if (!isValidIpv4Cidr('10.0.0.0/24') || isValidTargetSpec('127.0.0.1; rm -rf /')) {
        throw new Error('Target injection validation failed');
      }
      return { status: 'passed', message: 'Strict IP/CIDR validation rejects shell injection attempts' };
    })
  );

  const samplePing = await runPingDiagnostic('127.0.0.1', 'Loopback Test');
  const bundle: FullReportBundle = {
    generatedAt: new Date().toISOString(),
    system: sys,
    hardware: hw,
    network: netCfg,
    nmapStatus: nmap,
    latestScan: sampleScan,
    diagnostics: [samplePing],
  };

  // 20. PDF export
  results.push(
    await runCheck('20. PDF export generation', 'Exports', async () => {
      const pdf = generatePdfReportBuffer(bundle);
      if (!pdf || pdf.length < 1000 || !pdf.subarray(0, 4).toString().startsWith('%PDF')) {
        throw new Error('Generated PDF header/content invalid');
      }
      return { status: 'passed', message: `Generated valid PDF (${pdf.length} bytes)` };
    })
  );

  // 21. CSV export
  results.push(
    await runCheck('21. CSV export generation', 'Exports', async () => {
      const csv = generateCsvExport('computer_inventory', bundle);
      if (!csv.content.includes('Operating System')) throw new Error('CSV export missing expected columns');
      return { status: 'passed', message: `Generated UTF-8 CSV (${csv.content.length} chars)` };
    })
  );

  // 22. JSON export
  results.push(
    await runCheck('22. JSON export generation', 'Exports', async () => {
      const json = generateJsonExport(bundle);
      const parsed = JSON.parse(json.content) as FullReportBundle;
      if (!parsed.system || !parsed.hardware || !parsed.network) throw new Error('JSON export missing sections');
      return { status: 'passed', message: `Generated structured JSON (${json.content.length} chars)` };
    })
  );

  // 23. Application permissions check
  results.push(
    await runCheck('23. Application permissions detection', 'Security', async () => {
      if (sys.isAdmin.status === 'failed') throw new Error('Permission check threw error');
      return { status: 'passed', message: `Admin=${String(sys.isAdmin.value)} (${sys.isAdmin.status})` };
    })
  );

  // 24. Error handling on invalid target
  results.push(
    await runCheck('24. Error handling & safety guardrails', 'Security', async () => {
      let rejected = false;
      try {
        await runNetworkDiscovery({ target: '8.8.8.8', profile: 'basic_discovery', authorizeExternal: false });
      } catch {
        rejected = true;
      }
      if (!rejected) throw new Error('External scan without explicit authorization was not blocked');
      return { status: 'passed', message: 'Unauthorized external target & invalid inputs rejected cleanly' };
    })
  );

  return {
    runAt: new Date().toISOString(),
    total: results.length,
    passed: results.filter((r) => r.status === 'passed').length,
    failed: results.filter((r) => r.status === 'failed').length,
    skipped: results.filter((r) => r.status === 'skipped').length,
    results,
  };
}
