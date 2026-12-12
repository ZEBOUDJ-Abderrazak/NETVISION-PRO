import os from 'node:os';
import fs from 'node:fs';
import type { DataField, PlatformKind, SystemIdentity } from '../../src/types/netvision.ts';
import {
  accessDenied,
  collected,
  inferred,
  runPowerShellJson,
  safeExecFile,
  unavailable,
  unsupported,
} from '../utils/exec.ts';

function readTextIfAccessible(filePath: string): { value: string | null; reason?: string; denied?: boolean } {
  try {
    if (!fs.existsSync(filePath)) {
      return { value: null, reason: `Path ${filePath} does not exist in this environment` };
    }
    const content = fs.readFileSync(filePath, 'utf8').trim();
    if (!content) {
      return { value: null, reason: `${filePath} returned empty content` };
    }
    return { value: content };
  } catch (err: unknown) {
    const code = (err as { code?: string }).code;
    if (code === 'EACCES' || code === 'EPERM') {
      return { value: null, denied: true, reason: `Access denied reading ${filePath} (${code})` };
    }
    return { value: null, reason: `Cannot read ${filePath}: ${(err as Error).message}` };
  }
}

function fieldFromFile(filePath: string, sourceLabel: string): DataField<string> {
  const res = readTextIfAccessible(filePath);
  if (res.value !== null) return collected(res.value, sourceLabel);
  if (res.denied) return accessDenied(res.reason || 'Access denied', sourceLabel);
  return unavailable(res.reason || 'Unavailable', sourceLabel);
}

async function collectWindowsIdentity(): Promise<SystemIdentity> {
  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$os = Get-CimInstance Win32_OperatingSystem
$cs = Get-CimInstance Win32_ComputerSystem
$bios = Get-CimInstance Win32_BIOS
$board = Get-CimInstance Win32_BaseBoard
$csp = Get-CimInstance Win32_ComputerSystemProduct
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
$isAdmin = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$uacReg = Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System' -Name 'EnableLUA'
$edition = (Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion' -Name 'EditionID').EditionID
$displayVer = (Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion' -Name 'DisplayVersion').DisplayVersion
$culture = [System.Globalization.CultureInfo]::CurrentUICulture.Name
$tz = (Get-TimeZone).Id
[PSCustomObject]@{
  osCaption = $os.Caption
  osEdition = $edition
  osVersion = $os.Version
  osDisplayVersion = $displayVer
  osBuild = $os.BuildNumber
  osArch = $os.OSArchitecture
  hostname = $env:COMPUTERNAME
  csManufacturer = $cs.Manufacturer
  csModel = $cs.Model
  csDomain = $cs.Domain
  csPartOfDomain = $cs.PartOfDomain
  hypervisorPresent = $cs.HypervisorPresent
  biosManufacturer = $bios.Manufacturer
  biosVersion = $bios.SMBIOSBIOSVersion
  biosReleaseDate = if ($bios.ReleaseDate) { $bios.ReleaseDate.ToString('o') } else { $null }
  boardManufacturer = $board.Manufacturer
  boardProduct = $board.Product
  serialNumber = $bios.SerialNumber
  uuid = $csp.UUID
  username = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  lastBoot = if ($os.LastBootUpTime) { $os.LastBootUpTime.ToString('o') } else { $null }
  installDate = if ($os.InstallDate) { $os.InstallDate.ToString('o') } else { $null }
  language = $culture
  timeZone = $tz
  isAdmin = $isAdmin
  uacEnabled = if ($null -ne $uacReg.EnableLUA) { [bool]($uacReg.EnableLUA -eq 1) } else { $null }
} | ConvertTo-Json -Depth 4
`;

  const ps = await runPowerShellJson<Record<string, unknown>>(psScript, 20000);
  const now = new Date().toISOString();
  const uptime = os.uptime();
  const bootIso = new Date(Date.now() - uptime * 1000).toISOString();

  if (!ps.ok || !ps.data) {
    const errMsg = ps.error || 'PowerShell CIM query failed';
    return {
      collectedAt: now,
      platform: 'win32',
      collectorStrategy: 'Windows CIM/WMI via PowerShell (fallback to Node.js os module)',
      osName: collected(os.type(), 'Node os.type()'),
      osEdition: unavailable(errMsg, 'Win32_OperatingSystem'),
      osVersion: collected(os.release(), 'Node os.release()'),
      osBuild: unavailable(errMsg, 'Win32_OperatingSystem'),
      architecture: collected(os.arch(), 'Node os.arch()'),
      hostname: collected(os.hostname(), 'Node os.hostname()'),
      manufacturer: unavailable(errMsg, 'Win32_ComputerSystem'),
      model: unavailable(errMsg, 'Win32_ComputerSystem'),
      biosManufacturer: unavailable(errMsg, 'Win32_BIOS'),
      biosVersion: unavailable(errMsg, 'Win32_BIOS'),
      biosReleaseDate: unavailable(errMsg, 'Win32_BIOS'),
      motherboardManufacturer: unavailable(errMsg, 'Win32_BaseBoard'),
      motherboardModel: unavailable(errMsg, 'Win32_BaseBoard'),
      serialNumber: unavailable(errMsg, 'Win32_BIOS'),
      systemUuid: unavailable(errMsg, 'Win32_ComputerSystemProduct'),
      currentUser: collected(os.userInfo().username, 'Node os.userInfo()'),
      domainOrWorkgroup: unavailable(errMsg, 'Win32_ComputerSystem'),
      uptimeSeconds: collected(Math.floor(uptime), 'Node os.uptime()'),
      bootTime: collected(bootIso, 'Computed from os.uptime()'),
      installDate: unavailable(errMsg, 'Win32_OperatingSystem'),
      systemLanguage: collected(Intl.DateTimeFormat().resolvedOptions().locale, 'Intl'),
      timeZone: collected(Intl.DateTimeFormat().resolvedOptions().timeZone, 'Intl'),
      currentDateTime: collected(now, 'System clock'),
      isAdmin: unavailable(errMsg, 'WindowsPrincipal'),
      uacStatus: unavailable(errMsg, 'Registry EnableLUA'),
      isVirtualMachine: unavailable(errMsg, 'Win32_ComputerSystem'),
      hypervisor: unavailable(errMsg, 'Win32_ComputerSystem'),
    };
  }

  const d = ps.data;
  const str = (k: string): string | null => (typeof d[k] === 'string' && d[k].trim() ? String(d[k]).trim() : null);
  const vmKeywords = ['vmware', 'virtualbox', 'vbox', 'qemu', 'kvm', 'hyper-v', 'microsoft corporation', 'xen', 'parallels'];
  const combinedModel = `${str('csManufacturer') ?? ''} ${str('csModel') ?? ''}`.toLowerCase();
  const isVmDetected = Boolean(d.hypervisorPresent) || vmKeywords.some((k) => combinedModel.includes(k));

  return {
    collectedAt: now,
    platform: 'win32',
    collectorStrategy: 'Windows CIM/WMI via PowerShell Get-CimInstance',
    osName: str('osCaption') ? collected(str('osCaption')!, 'Win32_OperatingSystem') : collected(os.type(), 'os.type()'),
    osEdition: str('osEdition') ? collected(str('osEdition')!, 'Registry EditionID') : unavailable('EditionID unavailable'),
    osVersion: str('osVersion')
      ? collected(`${str('osVersion')}${str('osDisplayVersion') ? ` (${str('osDisplayVersion')})` : ''}`, 'Win32_OperatingSystem')
      : collected(os.release(), 'os.release()'),
    osBuild: str('osBuild') ? collected(str('osBuild')!, 'Win32_OperatingSystem') : unavailable('Build unavailable'),
    architecture: str('osArch') ? collected(str('osArch')!, 'Win32_OperatingSystem') : collected(os.arch(), 'os.arch()'),
    hostname: str('hostname') ? collected(str('hostname')!, 'COMPUTERNAME') : collected(os.hostname(), 'os.hostname()'),
    manufacturer: str('csManufacturer') ? collected(str('csManufacturer')!, 'Win32_ComputerSystem') : unavailable('Manufacturer unavailable'),
    model: str('csModel') ? collected(str('csModel')!, 'Win32_ComputerSystem') : unavailable('Model unavailable'),
    biosManufacturer: str('biosManufacturer') ? collected(str('biosManufacturer')!, 'Win32_BIOS') : unavailable('BIOS manufacturer unavailable'),
    biosVersion: str('biosVersion') ? collected(str('biosVersion')!, 'Win32_BIOS') : unavailable('BIOS version unavailable'),
    biosReleaseDate: str('biosReleaseDate') ? collected(str('biosReleaseDate')!, 'Win32_BIOS') : unavailable('BIOS release date unavailable'),
    motherboardManufacturer: str('boardManufacturer') ? collected(str('boardManufacturer')!, 'Win32_BaseBoard') : unavailable('Motherboard manufacturer unavailable'),
    motherboardModel: str('boardProduct') ? collected(str('boardProduct')!, 'Win32_BaseBoard') : unavailable('Motherboard model unavailable'),
    serialNumber: str('serialNumber') ? collected(str('serialNumber')!, 'Win32_BIOS') : accessDenied('Serial number restricted or not exposed by firmware'),
    systemUuid: str('uuid') ? collected(str('uuid')!, 'Win32_ComputerSystemProduct') : accessDenied('UUID restricted or unavailable'),
    currentUser: str('username') ? collected(str('username')!, 'WindowsIdentity') : collected(os.userInfo().username, 'os.userInfo()'),
    domainOrWorkgroup: str('csDomain')
      ? collected(`${str('csDomain')} (${d.csPartOfDomain ? 'Domain' : 'Workgroup'})`, 'Win32_ComputerSystem')
      : unavailable('Domain/Workgroup unavailable'),
    uptimeSeconds: collected(Math.floor(uptime), 'os.uptime()'),
    bootTime: str('lastBoot') ? collected(str('lastBoot')!, 'Win32_OperatingSystem') : collected(bootIso, 'os.uptime()'),
    installDate: str('installDate') ? collected(str('installDate')!, 'Win32_OperatingSystem') : unavailable('Install date unavailable'),
    systemLanguage: str('language') ? collected(str('language')!, 'CultureInfo') : collected(Intl.DateTimeFormat().resolvedOptions().locale, 'Intl'),
    timeZone: str('timeZone') ? collected(str('timeZone')!, 'Get-TimeZone') : collected(Intl.DateTimeFormat().resolvedOptions().timeZone, 'Intl'),
    currentDateTime: collected(now, 'System clock'),
    isAdmin: typeof d.isAdmin === 'boolean' ? collected(d.isAdmin, 'WindowsPrincipal') : unavailable('Privilege check failed'),
    uacStatus:
      typeof d.uacEnabled === 'boolean'
        ? collected(d.uacEnabled ? 'Enabled (EnableLUA=1)' : 'Disabled (EnableLUA=0)', 'Registry EnableLUA')
        : accessDenied('Registry UAC key unreadable'),
    isVirtualMachine: collected(isVmDetected, 'Win32_ComputerSystem'),
    hypervisor: d.hypervisorPresent
      ? collected(str('csManufacturer') || 'Hypervisor detected', 'Win32_ComputerSystem.HypervisorPresent')
      : collected('None detected', 'Win32_ComputerSystem'),
  };
}

async function collectLinuxIdentity(): Promise<SystemIdentity> {
  const now = new Date().toISOString();
  const uptime = os.uptime();
  const bootIso = new Date(Date.now() - uptime * 1000).toISOString();

  const osReleaseRaw = readTextIfAccessible('/etc/os-release');
  const osMap: Record<string, string> = {};
  if (osReleaseRaw.value) {
    for (const line of osReleaseRaw.value.split('\n')) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) {
        osMap[m[1]] = m[2].replace(/^"|"$/g, '');
      }
    }
  }

  const uid = typeof process.getuid === 'function' ? process.getuid() : null;
  const domainRes = await safeExecFile('hostname', ['-d'], 2000);
  const virtRes = await safeExecFile('systemd-detect-virt', [], 2000);
  const unameRes = await safeExecFile('uname', ['-v'], 2000);

  let vmDetected = false;
  let hypervisorField: DataField<string> = unavailable('No hypervisor detection tool available (systemd-detect-virt not present)');
  if (virtRes.ok && virtRes.stdout.trim() && virtRes.stdout.trim() !== 'none') {
    vmDetected = true;
    hypervisorField = collected(virtRes.stdout.trim(), 'systemd-detect-virt');
  } else if (virtRes.ok && virtRes.stdout.trim() === 'none') {
    hypervisorField = collected('None (bare metal)', 'systemd-detect-virt');
  } else {
    const cpuinfo = readTextIfAccessible('/proc/cpuinfo');
    if (cpuinfo.value && /hypervisor/i.test(cpuinfo.value)) {
      vmDetected = true;
      hypervisorField = inferred('Hypervisor flag present in /proc/cpuinfo', 'Specific hypervisor vendor not exposed', '/proc/cpuinfo');
    } else if (os.release().toLowerCase().includes('gvisor')) {
      vmDetected = true;
      hypervisorField = inferred('gVisor sandbox kernel', 'Inferred from kernel release string', 'os.release()');
    }
  }

  let installDateField: DataField<string> = unavailable('OS installation timestamp not exposed in standard Linux procfs');
  try {
    const stat = fs.statSync('/etc/machine-id');
    if (stat.birthtime && stat.birthtime.getTime() > 0) {
      installDateField = inferred(stat.birthtime.toISOString(), 'Derived from /etc/machine-id creation timestamp', '/etc/machine-id');
    }
  } catch {
    // keep unavailable
  }

  const archMap: Record<string, string> = { x64: 'x64', ia32: 'x86', arm64: 'ARM64' };

  return {
    collectedAt: now,
    platform: 'linux',
    collectorStrategy: 'Linux native (/etc/os-release, /proc, /sys/class/dmi/id, Node.js os)',
    osName: osMap.NAME ? collected(osMap.NAME, '/etc/os-release') : collected(os.type(), 'os.type()'),
    osEdition: osMap.PRETTY_NAME ? collected(osMap.PRETTY_NAME, '/etc/os-release') : unavailable('Edition not defined in /etc/os-release'),
    osVersion: osMap.VERSION_ID ? collected(`${osMap.VERSION_ID} (Kernel ${os.release()})`, '/etc/os-release') : collected(os.release(), 'os.release()'),
    osBuild: unameRes.ok && unameRes.stdout.trim() ? collected(unameRes.stdout.trim(), 'uname -v') : collected(os.release(), 'os.release()'),
    architecture: collected(archMap[os.arch()] || os.arch(), 'os.arch()'),
    hostname: collected(os.hostname(), 'os.hostname()'),
    manufacturer: fieldFromFile('/sys/class/dmi/id/sys_vendor', 'DMI sys_vendor'),
    model: fieldFromFile('/sys/class/dmi/id/product_name', 'DMI product_name'),
    biosManufacturer: fieldFromFile('/sys/class/dmi/id/bios_vendor', 'DMI bios_vendor'),
    biosVersion: fieldFromFile('/sys/class/dmi/id/bios_version', 'DMI bios_version'),
    biosReleaseDate: fieldFromFile('/sys/class/dmi/id/bios_date', 'DMI bios_date'),
    motherboardManufacturer: fieldFromFile('/sys/class/dmi/id/board_vendor', 'DMI board_vendor'),
    motherboardModel: fieldFromFile('/sys/class/dmi/id/board_name', 'DMI board_name'),
    serialNumber: fieldFromFile('/sys/class/dmi/id/product_serial', 'DMI product_serial'),
    systemUuid: fieldFromFile('/sys/class/dmi/id/product_uuid', 'DMI product_uuid'),
    currentUser: collected(os.userInfo().username, 'os.userInfo()'),
    domainOrWorkgroup:
      domainRes.ok && domainRes.stdout.trim() && domainRes.stdout.trim() !== '(none)'
        ? collected(domainRes.stdout.trim(), 'hostname -d')
        : unavailable('No domain configured (workgroup/standalone Linux host)'),
    uptimeSeconds: collected(Math.floor(uptime), 'os.uptime()'),
    bootTime: collected(bootIso, 'Computed from os.uptime()'),
    installDate: installDateField,
    systemLanguage: collected(process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale, 'LANG / Intl'),
    timeZone: collected(Intl.DateTimeFormat().resolvedOptions().timeZone, 'Intl'),
    currentDateTime: collected(now, 'System clock'),
    isAdmin: uid !== null ? collected(uid === 0, 'process.getuid()') : unavailable('UID check unavailable'),
    uacStatus: unsupported('UAC is a Windows-specific mechanism; Linux uses root/sudo UID privileges', 'Platform capability'),
    isVirtualMachine: vmDetected ? inferred(true, 'Virtualization/container runtime indicators present', 'Linux runtime') : collected(false, 'Linux runtime'),
    hypervisor: hypervisorField,
  };
}

async function collectMacIdentity(): Promise<SystemIdentity> {
  const now = new Date().toISOString();
  const uptime = os.uptime();
  const bootIso = new Date(Date.now() - uptime * 1000).toISOString();
  const swVers = await safeExecFile('sw_vers', [], 5000);
  const hwProf = await safeExecFile('system_profiler', ['SPHardwareDataType', '-json'], 8000);

  let osName = 'macOS';
  let osVersion = os.release();
  let osBuild: DataField<string> = unavailable('Build unavailable');
  if (swVers.ok) {
    const nameMatch = swVers.stdout.match(/ProductName:\s*(.+)/);
    const verMatch = swVers.stdout.match(/ProductVersion:\s*(.+)/);
    const buildMatch = swVers.stdout.match(/BuildVersion:\s*(.+)/);
    if (nameMatch) osName = nameMatch[1].trim();
    if (verMatch) osVersion = verMatch[1].trim();
    if (buildMatch) osBuild = collected(buildMatch[1].trim(), 'sw_vers');
  }

  let model = unavailable<string>('Unavailable');
  let serial = unavailable<string>('Unavailable');
  let uuid = unavailable<string>('Unavailable');
  let bootRom = unavailable<string>('Unavailable');

  if (hwProf.ok) {
    try {
      const json = JSON.parse(hwProf.stdout) as { SPHardwareDataType?: Array<Record<string, string>> };
      const item = json.SPHardwareDataType?.[0];
      if (item) {
        if (item.machine_model) model = collected(item.machine_model, 'system_profiler');
        if (item.serial_number) serial = collected(item.serial_number, 'system_profiler');
        if (item.platform_UUID) uuid = collected(item.platform_UUID, 'system_profiler');
        if (item.boot_rom_version) bootRom = collected(item.boot_rom_version, 'system_profiler');
      }
    } catch {
      // ignore parse error
    }
  }

  const uid = typeof process.getuid === 'function' ? process.getuid() : null;

  return {
    collectedAt: now,
    platform: 'darwin',
    collectorStrategy: 'macOS native (sw_vers, system_profiler, Node.js os)',
    osName: collected(osName, 'sw_vers'),
    osEdition: collected('macOS', 'sw_vers'),
    osVersion: collected(osVersion, 'sw_vers'),
    osBuild,
    architecture: collected(os.arch() === 'arm64' ? 'ARM64' : os.arch(), 'os.arch()'),
    hostname: collected(os.hostname(), 'os.hostname()'),
    manufacturer: collected('Apple Inc.', 'macOS'),
    model,
    biosManufacturer: collected('Apple Inc.', 'macOS EFI/iBoot'),
    biosVersion: bootRom,
    biosReleaseDate: unsupported('Apple firmware release date not exposed via standard CLI', 'macOS'),
    motherboardManufacturer: collected('Apple Inc.', 'macOS'),
    motherboardModel: model,
    serialNumber: serial,
    systemUuid: uuid,
    currentUser: collected(os.userInfo().username, 'os.userInfo()'),
    domainOrWorkgroup: unavailable('Directory domain query not configured'),
    uptimeSeconds: collected(Math.floor(uptime), 'os.uptime()'),
    bootTime: collected(bootIso, 'os.uptime()'),
    installDate: unavailable('Install date not exposed'),
    systemLanguage: collected(Intl.DateTimeFormat().resolvedOptions().locale, 'Intl'),
    timeZone: collected(Intl.DateTimeFormat().resolvedOptions().timeZone, 'Intl'),
    currentDateTime: collected(now, 'System clock'),
    isAdmin: uid !== null ? collected(uid === 0, 'process.getuid()') : unavailable('UID unavailable'),
    uacStatus: unsupported('UAC is Windows-only', 'Platform capability'),
    isVirtualMachine: collected(false, 'macOS'),
    hypervisor: unavailable('Not detected'),
  };
}

export async function collectSystemIdentity(): Promise<SystemIdentity> {
  const platform = process.platform as PlatformKind;
  if (platform === 'win32') return collectWindowsIdentity();
  if (platform === 'linux') return collectLinuxIdentity();
  if (platform === 'darwin') return collectMacIdentity();
  return collectLinuxIdentity();
}
