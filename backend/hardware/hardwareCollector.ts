import os from 'node:os';
import fs from 'node:fs';
import type {
  GpuInfo,
  HardwareInventory,
  LogicalVolume,
  PeripheralDevice,
  PhysicalDisk,
  RamModule,
} from '../../src/types/netvision.ts';
import {
  accessDenied,
  collected,
  inferred,
  runPowerShellJson,
  safeExecFile,
  unavailable,
  unsupported,
} from '../utils/exec.ts';

function sampleCpuUsageMs(delayMs = 200): Promise<number> {
  const snap = () => {
    const cpus = os.cpus();
    let idle = 0;
    let total = 0;
    for (const c of cpus) {
      idle += c.times.idle;
      total += c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq;
    }
    return { idle, total };
  };
  const start = snap();
  return new Promise((resolve) => {
    setTimeout(() => {
      const end = snap();
      const totalDiff = end.total - start.total;
      const idleDiff = end.idle - start.idle;
      if (totalDiff <= 0) return resolve(0);
      resolve(Number((((totalDiff - idleDiff) / totalDiff) * 100).toFixed(1)));
    }, delayMs);
  });
}

async function collectWindowsHardware(): Promise<HardwareInventory> {
  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$memArray = Get-CimInstance Win32_PhysicalMemoryArray | Select-Object -First 1
$memMods = @(Get-CimInstance Win32_PhysicalMemory)
$os = Get-CimInstance Win32_OperatingSystem
$disks = @(Get-CimInstance Win32_DiskDrive)
$msftDisks = @(Get-CimInstance -Namespace root\\Microsoft\\Windows\\Storage -ClassName MSFT_PhysicalDisk)
$vols = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3")
$gpus = @(Get-CimInstance Win32_VideoController)
$gpuReg = @(Get-ItemProperty -Path 'HKLM:\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*' -ErrorAction SilentlyContinue)
$nics = @(Get-CimInstance Win32_NetworkAdapter | Where-Object { $_.NetConnectionID -or $_.PhysicalAdapter })
$sound = @(Get-CimInstance Win32_SoundDevice)
$monitors = @(Get-CimInstance Win32_DesktopMonitor)
$pnpUsb = @(Get-PnpDevice -Class USB -PresentOnly | Select-Object -First 30 FriendlyName, Manufacturer, InstanceId, Status)
$pnpBt = @(Get-PnpDevice -Class Bluetooth -PresentOnly | Select-Object -First 20 FriendlyName, Manufacturer, InstanceId, Status)
$tempErr = $null
try {
  $temp = Get-CimInstance -Namespace root\\wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction Stop | Select-Object -First 1
} catch {
  $temp = $null
  $tempErr = $_.Exception.Message
}
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
$isAdmin = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

[PSCustomObject]@{
  cpu = @{
    manufacturer = $cpu.Manufacturer
    name = $cpu.Name
    arch = $cpu.Architecture
    cores = $cpu.NumberOfCores
    logical = $cpu.NumberOfLogicalProcessors
    currentClock = $cpu.CurrentClockSpeed
    maxClock = $cpu.MaxClockSpeed
    load = $cpu.LoadPercentage
    virtFirmware = $cpu.VirtualizationFirmwareEnabled
    vmMonitor = $cpu.VMMonitorModeExtensions
  }
  tempKelvin10 = $temp.CurrentTemperature
  tempErr = $tempErr
  isAdmin = $isAdmin
  memSlots = $memArray.MemoryDevices
  memTotalBytes = if ($os.TotalVisibleMemorySize) { [int64]$os.TotalVisibleMemorySize * 1024 } else { $null }
  memFreeBytes = if ($os.FreePhysicalMemory) { [int64]$os.FreePhysicalMemory * 1024 } else { $null }
  memMods = @($memMods | ForEach-Object {
    @{
      slot = $_.DeviceLocator
      capacity = [int64]$_.Capacity
      speed = $_.ConfiguredClockSpeed
      fallbackSpeed = $_.Speed
      manufacturer = $_.Manufacturer
      smbiosType = $_.SMBIOSMemoryType
      partNumber = $_.PartNumber
    }
  })
  disks = @($disks | ForEach-Object {
    $d = $_
    $m = $msftDisks | Where-Object { $_.SerialNumber -and $d.SerialNumber -and $_.SerialNumber.Trim() -eq $d.SerialNumber.Trim() } | Select-Object -First 1
    @{
      deviceId = $d.DeviceID
      manufacturer = $d.Manufacturer
      model = $d.Model
      serial = $d.SerialNumber
      size = [int64]$d.Size
      interfaceType = $d.InterfaceType
      mediaType = if ($m) { $m.MediaType } else { $null }
      busType = if ($m) { $m.BusType } else { $null }
      healthStatus = if ($m) { $m.HealthStatus } else { $d.Status }
    }
  })
  volumes = @($vols | ForEach-Object {
    @{
      mount = $_.DeviceID
      label = $_.VolumeName
      fs = $_.FileSystem
      size = [int64]$_.Size
      free = [int64]$_.FreeSpace
    }
  })
  gpus = @($gpus | ForEach-Object {
    $g = $_
    $regMatch = $gpuReg | Where-Object { $_.DriverDesc -eq $g.Name -or $_.'HardwareInformation.AdapterString' -eq $g.Name } | Select-Object -First 1
    $qwMem = if ($regMatch -and $regMatch.'HardwareInformation.qwMemorySize') { [int64]$regMatch.'HardwareInformation.qwMemorySize' } else { $null }
    @{
      manufacturer = $g.AdapterCompatibility
      name = $g.Name
      vram = if ($qwMem -and $qwMem -gt 0) { $qwMem } else { [int64]$g.AdapterRAM }
      driverVersion = $g.DriverVersion
      driverDate = if ($g.DriverDate) { $g.DriverDate.ToString('yyyy-MM-dd') } else { $null }
    }
  })
  nics = @($nics | ForEach-Object {
    @{
      name = $_.Name
      manufacturer = $_.Manufacturer
      id = $_.PNPDeviceID
      status = $_.NetEnabled
      adapterType = $_.AdapterType
    }
  })
  sound = @($sound | ForEach-Object { @{ name = $_.Name; manufacturer = $_.Manufacturer; id = $_.DeviceID; status = $_.Status } })
  monitors = @($monitors | ForEach-Object { @{ name = $_.Name; manufacturer = $_.MonitorManufacturer; id = $_.DeviceID; status = $_.Status } })
  usb = $pnpUsb
  bt = $pnpBt
} | ConvertTo-Json -Depth 5
`;

  const now = new Date().toISOString();
  const ps = await runPowerShellJson<Record<string, unknown>>(psScript, 25000);
  const cpus = os.cpus();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const cpuPct = await sampleCpuUsageMs(150);

  if (!ps.ok || !ps.data) {
    return {
      collectedAt: now,
      collectorStrategy: 'Windows Node.js fallback (CIM query failed)',
      cpu: {
        manufacturer: unavailable('CIM failed', 'Win32_Processor'),
        model: collected(cpus[0]?.model || 'Unknown', 'os.cpus()'),
        architecture: collected(os.arch(), 'os.arch()'),
        physicalCores: unavailable('Physical core count unavailable without CIM'),
        logicalProcessors: collected(cpus.length, 'os.cpus()'),
        currentClockMhz: collected(cpus[0]?.speed || 0, 'os.cpus()'),
        maxClockMhz: unavailable('Max clock unavailable without CIM'),
        utilizationPercent: collected(cpuPct, 'os.cpus()'),
        temperatureCelsius: unsupported('ACPI thermal probe unavailable'),
        virtualizationSupported: unavailable('CIM failed'),
        virtualizationEnabled: unavailable('CIM failed'),
      },
      memory: {
        totalBytes: collected(totalMem, 'os.totalmem()'),
        availableBytes: collected(freeMem, 'os.freemem()'),
        usedBytes: collected(totalMem - freeMem, 'Computed'),
        utilizationPercent: collected(Number((((totalMem - freeMem) / totalMem) * 100).toFixed(1)), 'Computed'),
        totalSlots: unavailable('CIM failed'),
        usedSlots: unavailable('CIM failed'),
        availableSlots: unavailable('CIM failed'),
        modules: [],
      },
      storage: { physicalDisks: [], volumes: [] },
      graphics: [],
      peripherals: [],
    };
  }

  const d = ps.data as Record<string, any>;
  const c = d.cpu || {};
  const smbiosMemTypeMap: Record<number, string> = {
    20: 'DDR',
    21: 'DDR2',
    24: 'DDR3',
    26: 'DDR4',
    34: 'DDR5',
  };

  const modules: RamModule[] = Array.isArray(d.memMods)
    ? d.memMods.map((m: any) => ({
        slot: m.slot ? collected(String(m.slot), 'Win32_PhysicalMemory') : unavailable('Slot unavailable'),
        capacityBytes: m.capacity ? collected(Number(m.capacity), 'Win32_PhysicalMemory') : unavailable('Capacity unavailable'),
        speedMhz: m.speed || m.fallbackSpeed ? collected(Number(m.speed || m.fallbackSpeed), 'Win32_PhysicalMemory') : unavailable('Speed unavailable'),
        manufacturer: m.manufacturer ? collected(String(m.manufacturer).trim(), 'Win32_PhysicalMemory') : unavailable('Manufacturer unavailable'),
        memoryType:
          smbiosMemTypeMap[Number(m.smbiosType)]
            ? collected(smbiosMemTypeMap[Number(m.smbiosType)], 'SMBIOSMemoryType')
            : unavailable('Memory type code unrecognized'),
        partNumber: m.partNumber ? collected(String(m.partNumber).trim(), 'Win32_PhysicalMemory') : unavailable('Part number unavailable'),
      }))
    : [];

  const totalSlotsNum = typeof d.memSlots === 'number' ? d.memSlots : null;
  const usedSlotsNum = modules.length;

  const memTotal = typeof d.memTotalBytes === 'number' && d.memTotalBytes > 0 ? d.memTotalBytes : totalMem;
  const memFree = typeof d.memFreeBytes === 'number' && d.memFreeBytes >= 0 ? d.memFreeBytes : freeMem;
  const memUsed = Math.max(0, memTotal - memFree);

  const physicalDisks: PhysicalDisk[] = Array.isArray(d.disks)
    ? d.disks.map((dk: any) => {
        let media: 'HDD' | 'SSD' | 'NVMe' | 'Unknown' = 'Unknown';
        const modelStr = String(dk.model || '').toUpperCase();
        const ifStr = String(dk.interfaceType || '').toUpperCase();
        if (Number(dk.busType) === 17 || modelStr.includes('NVME') || ifStr.includes('NVME')) media = 'NVMe';
        else if (Number(dk.mediaType) === 4 || modelStr.includes('SSD')) media = 'SSD';
        else if (Number(dk.mediaType) === 3 || modelStr.includes('HDD')) media = 'HDD';

        const healthMap: Record<number, string> = { 0: 'Healthy', 1: 'Warning', 2: 'Unhealthy' };
        const health =
          typeof dk.healthStatus === 'number'
            ? healthMap[dk.healthStatus] || `Status ${dk.healthStatus}`
            : dk.healthStatus
              ? String(dk.healthStatus)
              : null;

        return {
          deviceId: dk.deviceId ? collected(String(dk.deviceId), 'Win32_DiskDrive') : unavailable('Unavailable'),
          manufacturer: dk.manufacturer ? collected(String(dk.manufacturer), 'Win32_DiskDrive') : unavailable('Unavailable'),
          model: dk.model ? collected(String(dk.model).trim(), 'Win32_DiskDrive') : unavailable('Unavailable'),
          serialNumber: dk.serial ? collected(String(dk.serial).trim(), 'Win32_DiskDrive') : accessDenied('Serial not exposed'),
          capacityBytes: dk.size ? collected(Number(dk.size), 'Win32_DiskDrive') : unavailable('Unavailable'),
          mediaType: media !== 'Unknown' ? collected(media, 'MSFT_PhysicalDisk / Model') : unavailable('Media type unknown'),
          interfaceType: dk.interfaceType ? collected(String(dk.interfaceType), 'Win32_DiskDrive') : unavailable('Unavailable'),
          smartHealth: health ? collected(health, 'MSFT_PhysicalDisk / Win32_DiskDrive') : unsupported('SMART health unavailable'),
          utilizationPercent: unavailable('Per-disk active time requires live performance counter sampling'),
        };
      })
    : [];

  const volumes: LogicalVolume[] = Array.isArray(d.volumes)
    ? d.volumes.map((v: any) => {
        const total = Number(v.size || 0);
        const free = Number(v.free || 0);
        return {
          mount: collected(String(v.mount || ''), 'Win32_LogicalDisk'),
          label: v.label ? collected(String(v.label), 'Win32_LogicalDisk') : unavailable('No volume label'),
          filesystem: v.fs ? collected(String(v.fs), 'Win32_LogicalDisk') : unavailable('Unknown'),
          totalBytes: collected(total, 'Win32_LogicalDisk'),
          freeBytes: collected(free, 'Win32_LogicalDisk'),
          usedBytes: collected(Math.max(0, total - free), 'Computed'),
        };
      })
    : [];

  const graphics: GpuInfo[] = Array.isArray(d.gpus)
    ? d.gpus.map((g: any) => {
        const name = String(g.name || '');
        const isIntegrated = /intel|uhd|iris|radeon\(tm\) graphics|vega/i.test(name) && !/rtx|gtx|rx \d/i.test(name);
        return {
          manufacturer: g.manufacturer ? collected(String(g.manufacturer), 'Win32_VideoController') : unavailable('Unavailable'),
          model: name ? collected(name, 'Win32_VideoController') : unavailable('Unavailable'),
          dedicatedMemoryBytes: g.vram ? collected(Number(g.vram), 'Win32_VideoController') : unavailable('Shared/unknown VRAM'),
          isIntegrated: inferred(isIntegrated, 'Inferred from GPU adapter name', 'Win32_VideoController'),
          driverVersion: g.driverVersion ? collected(String(g.driverVersion), 'Win32_VideoController') : unavailable('Unavailable'),
          driverDate: g.driverDate ? collected(String(g.driverDate), 'Win32_VideoController') : unavailable('Unavailable'),
        };
      })
    : [];

  const peripherals: PeripheralDevice[] = [];
  if (Array.isArray(d.nics)) {
    for (const n of d.nics) {
      const isWifi = /wi-?fi|wireless|802\.11|wlan/i.test(String(n.name || ''));
      peripherals.push({
        category: isWifi ? 'wifi' : 'network',
        name: collected(String(n.name || 'Network Adapter'), 'Win32_NetworkAdapter'),
        manufacturer: n.manufacturer ? collected(String(n.manufacturer), 'Win32_NetworkAdapter') : unavailable('Unavailable'),
        deviceId: n.id ? collected(String(n.id), 'Win32_NetworkAdapter') : unavailable('Unavailable'),
        status: collected(n.status === true ? 'Connected' : 'Disconnected / Standby', 'Win32_NetworkAdapter'),
      });
    }
  }
  if (Array.isArray(d.bt)) {
    for (const b of d.bt) {
      peripherals.push({
        category: 'bluetooth',
        name: collected(String(b.FriendlyName || 'Bluetooth Device'), 'Get-PnpDevice'),
        manufacturer: b.Manufacturer ? collected(String(b.Manufacturer), 'Get-PnpDevice') : unavailable('Unavailable'),
        deviceId: b.InstanceId ? collected(String(b.InstanceId), 'Get-PnpDevice') : unavailable('Unavailable'),
        status: b.Status ? collected(String(b.Status), 'Get-PnpDevice') : unavailable('Unavailable'),
      });
    }
  }
  if (Array.isArray(d.sound)) {
    for (const s of d.sound) {
      peripherals.push({
        category: 'sound',
        name: collected(String(s.name || 'Audio Device'), 'Win32_SoundDevice'),
        manufacturer: s.manufacturer ? collected(String(s.manufacturer), 'Win32_SoundDevice') : unavailable('Unavailable'),
        deviceId: s.id ? collected(String(s.id), 'Win32_SoundDevice') : unavailable('Unavailable'),
        status: s.status ? collected(String(s.status), 'Win32_SoundDevice') : unavailable('Unavailable'),
      });
    }
  }
  if (Array.isArray(d.usb)) {
    for (const u of d.usb) {
      peripherals.push({
        category: 'usb',
        name: collected(String(u.FriendlyName || 'USB Controller/Device'), 'Get-PnpDevice'),
        manufacturer: u.Manufacturer ? collected(String(u.Manufacturer), 'Get-PnpDevice') : unavailable('Unavailable'),
        deviceId: u.InstanceId ? collected(String(u.InstanceId), 'Get-PnpDevice') : unavailable('Unavailable'),
        status: u.Status ? collected(String(u.Status), 'Get-PnpDevice') : unavailable('Unavailable'),
      });
    }
  }
  if (Array.isArray(d.monitors)) {
    for (const m of d.monitors) {
      peripherals.push({
        category: 'display',
        name: collected(String(m.name || 'Monitor'), 'Win32_DesktopMonitor'),
        manufacturer: m.manufacturer ? collected(String(m.manufacturer), 'Win32_DesktopMonitor') : unavailable('Unavailable'),
        deviceId: m.id ? collected(String(m.id), 'Win32_DesktopMonitor') : unavailable('Unavailable'),
        status: m.status ? collected(String(m.status), 'Win32_DesktopMonitor') : unavailable('Unavailable'),
      });
    }
  }

  let tempField = unsupported<number>('ACPI thermal zone probe not supported on this hardware/firmware');
  if (typeof d.tempKelvin10 === 'number' && d.tempKelvin10 > 0) {
    const celsius = Number(((d.tempKelvin10 / 10) - 273.15).toFixed(1));
    tempField = collected(celsius, 'MSAcpi_ThermalZoneTemperature');
  } else if (typeof d.tempErr === 'string' && /access|denied|refus/i.test(d.tempErr) && !d.isAdmin) {
    tempField = accessDenied<number>('MSAcpi_ThermalZoneTemperature requires Administrator elevation on Windows');
  }

  return {
    collectedAt: now,
    collectorStrategy: 'Windows CIM/WMI via PowerShell Get-CimInstance + PnP',
    cpu: {
      manufacturer: c.manufacturer ? collected(String(c.manufacturer), 'Win32_Processor') : unavailable('Unavailable'),
      model: c.name ? collected(String(c.name).trim(), 'Win32_Processor') : collected(cpus[0]?.model || 'Unknown', 'os.cpus()'),
      architecture: collected(os.arch(), 'os.arch()'),
      physicalCores: typeof c.cores === 'number' ? collected(c.cores, 'Win32_Processor') : unavailable('Unavailable'),
      logicalProcessors: typeof c.logical === 'number' ? collected(c.logical, 'Win32_Processor') : collected(cpus.length, 'os.cpus()'),
      currentClockMhz: typeof c.currentClock === 'number' ? collected(c.currentClock, 'Win32_Processor') : collected(cpus[0]?.speed || 0, 'os.cpus()'),
      maxClockMhz: typeof c.maxClock === 'number' ? collected(c.maxClock, 'Win32_Processor') : unavailable('Unavailable'),
      utilizationPercent: typeof c.load === 'number' ? collected(c.load, 'Win32_Processor') : collected(cpuPct, 'os.cpus()'),
      temperatureCelsius: tempField,
      virtualizationSupported:
        typeof c.vmMonitor === 'boolean' ? collected(c.vmMonitor, 'Win32_Processor.VMMonitorModeExtensions') : unavailable('Unavailable'),
      virtualizationEnabled:
        typeof c.virtFirmware === 'boolean' ? collected(c.virtFirmware, 'Win32_Processor.VirtualizationFirmwareEnabled') : unavailable('Unavailable'),
    },
    memory: {
      totalBytes: collected(memTotal, 'Win32_OperatingSystem'),
      availableBytes: collected(memFree, 'Win32_OperatingSystem'),
      usedBytes: collected(memUsed, 'Computed'),
      utilizationPercent: collected(Number(((memUsed / Math.max(1, memTotal)) * 100).toFixed(1)), 'Computed'),
      totalSlots: totalSlotsNum !== null ? collected(totalSlotsNum, 'Win32_PhysicalMemoryArray') : unavailable('Slot count unavailable'),
      usedSlots: collected(usedSlotsNum, 'Win32_PhysicalMemory'),
      availableSlots:
        totalSlotsNum !== null ? collected(Math.max(0, totalSlotsNum - usedSlotsNum), 'Computed') : unavailable('Slot count unavailable'),
      modules,
    },
    storage: { physicalDisks, volumes },
    graphics,
    peripherals,
  };
}

async function collectLinuxHardware(): Promise<HardwareInventory> {
  const now = new Date().toISOString();
  const cpus = os.cpus();
  const cpuPct = await sampleCpuUsageMs(150);

  let cpuInfoText = '';
  try {
    cpuInfoText = fs.readFileSync('/proc/cpuinfo', 'utf8');
  } catch {
    // ignore
  }

  let memInfoText = '';
  try {
    memInfoText = fs.readFileSync('/proc/meminfo', 'utf8');
  } catch {
    // ignore
  }

  const vendorMatch = cpuInfoText.match(/vendor_id\s*:\s*(.+)/);
  const modelMatch = cpuInfoText.match(/model name\s*:\s*(.+)/);
  const mhzMatches = [...cpuInfoText.matchAll(/cpu MHz\s*:\s*([0-9.]+)/g)].map((m) => Number(m[1]));
  const flagsMatch = cpuInfoText.match(/flags\s*:\s*(.+)/);
  const flags = flagsMatch ? flagsMatch[1] : '';
  const virtSupported = /\b(vmx|svm)\b/.test(flags);

  const lscpuRes = await safeExecFile('lscpu', ['-J'], 5000);
  let physicalCores: number | null = null;
  let maxMhz: number | null = null;
  if (lscpuRes.ok) {
    try {
      const parsed = JSON.parse(lscpuRes.stdout) as { lscpu?: Array<{ field: string; data: string }> };
      const entries = parsed.lscpu || [];
      const coresPerSocket = entries.find((e) => /Core\(s\) per socket/i.test(e.field))?.data;
      const sockets = entries.find((e) => /Socket\(s\)/i.test(e.field))?.data;
      const maxStr = entries.find((e) => /CPU max MHz/i.test(e.field))?.data;
      if (coresPerSocket && sockets) {
        const c = Number(coresPerSocket) * Number(sockets);
        if (!Number.isNaN(c) && c > 0) physicalCores = c;
      }
      if (maxStr && !Number.isNaN(Number(maxStr))) maxMhz = Math.round(Number(maxStr));
    } catch {
      // ignore
    }
  }

  // Fallback physical core count from core id in /proc/cpuinfo
  if (physicalCores === null && cpuInfoText) {
    const coreIds = new Set([...cpuInfoText.matchAll(/core id\s*:\s*(\d+)/g)].map((m) => m[1]));
    if (coreIds.size > 0) physicalCores = coreIds.size;
  }

  // CPU temp from /sys/class/thermal/thermal_zone*/temp
  let tempCelsius: number | null = null;
  try {
    const zones = fs.readdirSync('/sys/class/thermal').filter((z) => z.startsWith('thermal_zone'));
    for (const z of zones) {
      const raw = fs.readFileSync(`/sys/class/thermal/${z}/temp`, 'utf8').trim();
      const val = Number(raw);
      if (!Number.isNaN(val) && val > 0) {
        tempCelsius = Number((val > 1000 ? val / 1000 : val).toFixed(1));
        break;
      }
    }
  } catch {
    // thermal sysfs absent in container
  }

  const totalMemMatch = memInfoText.match(/MemTotal:\s*(\d+)\s*kB/);
  const availMemMatch = memInfoText.match(/MemAvailable:\s*(\d+)\s*kB/);
  const totalBytes = totalMemMatch ? Number(totalMemMatch[1]) * 1024 : os.totalmem();
  const availBytes = availMemMatch ? Number(availMemMatch[1]) * 1024 : os.freemem();
  const usedBytes = Math.max(0, totalBytes - availBytes);

  // Storage: df -B1 -P -T for mounted filesystems (still parse stdout if a virtual submount returns ENOSYS)
  const volumes: LogicalVolume[] = [];
  const dfRes = await safeExecFile('df', ['-B1', '-P', '-T'], 5000);
  if (dfRes.stdout.trim()) {
    const lines = dfRes.stdout.trim().split('\n').slice(1);
    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 7) {
        const fsType = parts[1];
        if (['tmpfs', 'devtmpfs', 'proc', 'sysfs', 'cgroup', 'cgroup2', 'overlay'].includes(fsType)) {
          if (parts[6] !== '/') continue;
        }
        const total = Number(parts[2]);
        const used = Number(parts[3]);
        const avail = Number(parts[4]);
        const mount = parts[6];
        if (!Number.isNaN(total) && total > 0) {
          volumes.push({
            mount: collected(mount, 'df -B1'),
            label: collected(parts[0], 'df -B1'),
            filesystem: collected(fsType, 'df -B1'),
            totalBytes: collected(total, 'df -B1'),
            freeBytes: collected(avail, 'df -B1'),
            usedBytes: collected(used, 'df -B1'),
          });
        }
      }
    }
  }
  if (volumes.length === 0) {
    try {
      const st = fs.statfsSync('/');
      const total = st.bsize * st.blocks;
      const free = st.bsize * st.bavail;
      if (total > 0) {
        volumes.push({
          mount: collected('/', 'fs.statfsSync'),
          label: collected('root', 'fs.statfsSync'),
          filesystem: unavailable('Filesystem type not exposed by statfsSync'),
          totalBytes: collected(total, 'fs.statfsSync'),
          freeBytes: collected(free, 'fs.statfsSync'),
          usedBytes: collected(Math.max(0, total - free), 'fs.statfsSync'),
        });
      }
    } catch {
      // ignore
    }
  }

  // Physical disks via lsblk -J
  const physicalDisks: PhysicalDisk[] = [];
  const lsblkRes = await safeExecFile('lsblk', ['-b', '-J', '-o', 'NAME,MODEL,VENDOR,SERIAL,SIZE,ROTA,TRAN,TYPE'], 5000);
  if (lsblkRes.ok) {
    try {
      const parsed = JSON.parse(lsblkRes.stdout) as { blockdevices?: Array<Record<string, any>> };
      for (const dev of parsed.blockdevices || []) {
        if (dev.type !== 'disk') continue;
        const tran = String(dev.tran || '').toLowerCase();
        const isNvme = tran === 'nvme' || String(dev.name || '').startsWith('nvme');
        const media: 'HDD' | 'SSD' | 'NVMe' | 'Unknown' = isNvme
          ? 'NVMe'
          : dev.rota === false || dev.rota === 0
            ? 'SSD'
            : dev.rota === true || dev.rota === 1
              ? 'HDD'
              : 'Unknown';
        physicalDisks.push({
          deviceId: collected(`/dev/${dev.name}`, 'lsblk'),
          manufacturer: dev.vendor ? collected(String(dev.vendor).trim(), 'lsblk') : unavailable('Vendor not exposed by block device'),
          model: dev.model ? collected(String(dev.model).trim(), 'lsblk') : unavailable('Model not exposed'),
          serialNumber: dev.serial ? collected(String(dev.serial).trim(), 'lsblk') : accessDenied('Serial requires elevated smartctl/udev access'),
          capacityBytes: dev.size ? collected(Number(dev.size), 'lsblk') : unavailable('Size unavailable'),
          mediaType: media !== 'Unknown' ? collected(media, 'lsblk ROTA/TRAN') : unavailable('Unknown media type'),
          interfaceType: dev.tran ? collected(String(dev.tran).toUpperCase(), 'lsblk') : unavailable('Interface unknown'),
          smartHealth: unsupported('smartctl not available or requires root privileges'),
          utilizationPercent: unavailable('Disk active utilization requires iostat sampling'),
        });
      }
    } catch {
      // ignore
    }
  }

  // Peripherals from Node networkInterfaces + lspci/lsusb if installed
  const peripherals: PeripheralDevice[] = [];
  const ifaces = os.networkInterfaces();
  for (const [name, addrs] of Object.entries(ifaces)) {
    const mac = addrs?.find((a) => a.mac && a.mac !== '00:00:00:00:00:00')?.mac;
    const isWifi = /^wl/i.test(name);
    peripherals.push({
      category: isWifi ? 'wifi' : 'network',
      name: collected(name, 'os.networkInterfaces()'),
      manufacturer: unavailable('Linux sysfs vendor unavailable for virtual/sandbox interface'),
      deviceId: mac ? collected(mac, 'os.networkInterfaces()') : collected(name, 'os.networkInterfaces()'),
      status: collected('Present', 'os.networkInterfaces()'),
    });
  }

  const graphics: GpuInfo[] = [];
  const lspciRes = await safeExecFile('lspci', [], 3000);
  if (lspciRes.ok) {
    for (const line of lspciRes.stdout.split('\n')) {
      if (/VGA|3D|Display/i.test(line)) {
        graphics.push({
          manufacturer: inferred(line.split(':')[2]?.trim().split(' ')[0] || 'Unknown', 'Parsed from lspci', 'lspci'),
          model: collected(line.split(':').slice(2).join(':').trim(), 'lspci'),
          dedicatedMemoryBytes: unavailable('VRAM requires DRM sysfs or vendor driver query'),
          isIntegrated: inferred(/intel|integrated/i.test(line), 'Inferred from PCI device string', 'lspci'),
          driverVersion: unavailable('Driver version not exposed in lspci summary'),
          driverDate: unavailable('Driver date unavailable on Linux'),
        });
      }
    }
  }

  return {
    collectedAt: now,
    collectorStrategy: 'Linux native (/proc/cpuinfo, /proc/meminfo, lscpu, lsblk, df, os)',
    cpu: {
      manufacturer: vendorMatch ? collected(vendorMatch[1].trim(), '/proc/cpuinfo') : unavailable('CPU manufacturer unavailable'),
      model: modelMatch ? collected(modelMatch[1].trim(), '/proc/cpuinfo') : collected(cpus[0]?.model || 'Unknown', 'os.cpus()'),
      architecture: collected(os.arch(), 'os.arch()'),
      physicalCores: physicalCores !== null ? collected(physicalCores, 'lscpu / /proc/cpuinfo') : unavailable('Physical cores not exposed'),
      logicalProcessors: collected(cpus.length, 'os.cpus()'),
      currentClockMhz:
        mhzMatches.length > 0
          ? collected(Math.round(mhzMatches[0]), '/proc/cpuinfo')
          : collected(cpus[0]?.speed || 0, 'os.cpus()'),
      maxClockMhz: maxMhz !== null ? collected(maxMhz, 'lscpu') : unavailable('Max clock unavailable without cpufreq sysfs'),
      utilizationPercent: collected(cpuPct, 'os.cpus()'),
      temperatureCelsius:
        tempCelsius !== null
          ? collected(tempCelsius, '/sys/class/thermal')
          : unsupported('Thermal sensors (/sys/class/thermal) not exposed in this environment'),
      virtualizationSupported: flags
        ? collected(virtSupported, '/proc/cpuinfo flags')
        : unavailable('CPU flags unavailable'),
      virtualizationEnabled: flags
        ? inferred(virtSupported, 'Inferred from CPU vmx/svm flags; BIOS lock state requires msr/kvm check', '/proc/cpuinfo')
        : unavailable('Virtualization status unavailable'),
    },
    memory: {
      totalBytes: collected(totalBytes, '/proc/meminfo'),
      availableBytes: collected(availBytes, '/proc/meminfo'),
      usedBytes: collected(usedBytes, 'Computed'),
      utilizationPercent: collected(Number(((usedBytes / Math.max(1, totalBytes)) * 100).toFixed(1)), 'Computed'),
      totalSlots: accessDenied('DIMM slot enumeration via DMI requires root privileges (dmidecode)'),
      usedSlots: accessDenied('DIMM module enumeration requires root privileges (dmidecode)'),
      availableSlots: accessDenied('DIMM slot enumeration requires root privileges (dmidecode)'),
      modules: [],
    },
    storage: { physicalDisks, volumes },
    graphics,
    peripherals,
  };
}

async function collectMacHardware(): Promise<HardwareInventory> {
  const now = new Date().toISOString();
  const cpus = os.cpus();
  const cpuPct = await sampleCpuUsageMs(150);
  const totalBytes = os.totalmem();
  const availBytes = os.freemem();
  const usedBytes = Math.max(0, totalBytes - availBytes);

  const profRes = await safeExecFile('system_profiler', ['SPHardwareDataType', 'SPDisplaysDataType', 'SPStorageDataType', '-json'], 10000);
  let chipOrCpu = cpus[0]?.model || 'Apple/macOS CPU';
  let physCores: number | null = null;
  const graphics: GpuInfo[] = [];
  const physicalDisks: PhysicalDisk[] = [];
  const volumes: LogicalVolume[] = [];

  if (profRes.ok) {
    try {
      const parsed = JSON.parse(profRes.stdout) as Record<string, Array<Record<string, any>>>;
      const hw = parsed.SPHardwareDataType?.[0];
      if (hw) {
        chipOrCpu = String(hw.chip_type || hw.cpu_type || chipOrCpu);
        if (typeof hw.number_processors === 'number') physCores = hw.number_processors;
      }
      for (const gpu of parsed.SPDisplaysDataType || []) {
        graphics.push({
          manufacturer: gpu.sppci_vendor ? collected(String(gpu.sppci_vendor), 'system_profiler') : unavailable('Unavailable'),
          model: gpu.sppci_model ? collected(String(gpu.sppci_model), 'system_profiler') : unavailable('Unavailable'),
          dedicatedMemoryBytes: unavailable('Shared/Unified memory on macOS'),
          isIntegrated: inferred(true, 'Unified or integrated display architecture', 'system_profiler'),
          driverVersion: unavailable('Managed by macOS'),
          driverDate: unavailable('Managed by macOS'),
        });
      }
      for (const st of parsed.SPStorageDataType || []) {
        if (st._name && st.size_in_bytes) {
          const total = Number(st.size_in_bytes);
          const free = Number(st.free_space_in_bytes || 0);
          volumes.push({
            mount: collected(String(st.mount_point || st._name), 'system_profiler'),
            label: collected(String(st._name), 'system_profiler'),
            filesystem: st.file_system ? collected(String(st.file_system), 'system_profiler') : unavailable('Unknown'),
            totalBytes: collected(total, 'system_profiler'),
            freeBytes: collected(free, 'system_profiler'),
            usedBytes: collected(Math.max(0, total - free), 'Computed'),
          });
        }
      }
    } catch {
      // ignore parse errors
    }
  }

  return {
    collectedAt: now,
    collectorStrategy: 'macOS native (system_profiler, Node.js os)',
    cpu: {
      manufacturer: collected(os.arch() === 'arm64' ? 'Apple' : 'Intel', 'os.arch()'),
      model: collected(chipOrCpu, 'system_profiler / os.cpus()'),
      architecture: collected(os.arch(), 'os.arch()'),
      physicalCores: physCores !== null ? collected(physCores, 'system_profiler') : unavailable('Physical core count unavailable'),
      logicalProcessors: collected(cpus.length, 'os.cpus()'),
      currentClockMhz: collected(cpus[0]?.speed || 0, 'os.cpus()'),
      maxClockMhz: unavailable('Max clock unavailable via standard macOS CLI'),
      utilizationPercent: collected(cpuPct, 'os.cpus()'),
      temperatureCelsius: unsupported('Thermal sensors require SMC/IOReport privileges on macOS'),
      virtualizationSupported: collected(true, 'macOS Hypervisor.framework'),
      virtualizationEnabled: collected(true, 'macOS Hypervisor.framework'),
    },
    memory: {
      totalBytes: collected(totalBytes, 'os.totalmem()'),
      availableBytes: collected(availBytes, 'os.freemem()'),
      usedBytes: collected(usedBytes, 'Computed'),
      utilizationPercent: collected(Number(((usedBytes / Math.max(1, totalBytes)) * 100).toFixed(1)), 'Computed'),
      totalSlots: unsupported('DIMM slots unavailable or soldered on Apple Silicon'),
      usedSlots: unsupported('DIMM slots unavailable'),
      availableSlots: unsupported('DIMM slots unavailable'),
      modules: [],
    },
    storage: { physicalDisks, volumes },
    graphics,
    peripherals: [],
  };
}

export async function collectHardwareInventory(): Promise<HardwareInventory> {
  if (process.platform === 'win32') return collectWindowsHardware();
  if (process.platform === 'darwin') return collectMacHardware();
  return collectLinuxHardware();
}
