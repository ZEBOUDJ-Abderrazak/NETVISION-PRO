export type CollectionStatus =
  | 'collected'
  | 'inferred'
  | 'unavailable'
  | 'access_denied'
  | 'unsupported'
  | 'failed'
  | 'not_scanned';

export interface DataField<T = string | number | boolean | null> {
  value: T | null;
  status: CollectionStatus;
  reason?: string;
  source?: string;
}

export type PlatformKind = 'win32' | 'linux' | 'darwin' | 'other';

export interface SystemIdentity {
  collectedAt: string;
  platform: PlatformKind;
  collectorStrategy: string;
  osName: DataField<string>;
  osEdition: DataField<string>;
  osVersion: DataField<string>;
  osBuild: DataField<string>;
  architecture: DataField<string>;
  hostname: DataField<string>;
  manufacturer: DataField<string>;
  model: DataField<string>;
  biosManufacturer: DataField<string>;
  biosVersion: DataField<string>;
  biosReleaseDate: DataField<string>;
  motherboardManufacturer: DataField<string>;
  motherboardModel: DataField<string>;
  serialNumber: DataField<string>;
  systemUuid: DataField<string>;
  currentUser: DataField<string>;
  domainOrWorkgroup: DataField<string>;
  uptimeSeconds: DataField<number>;
  bootTime: DataField<string>;
  installDate: DataField<string>;
  systemLanguage: DataField<string>;
  timeZone: DataField<string>;
  currentDateTime: DataField<string>;
  isAdmin: DataField<boolean>;
  uacStatus: DataField<string>;
  isVirtualMachine: DataField<boolean>;
  hypervisor: DataField<string>;
}

export interface RamModule {
  slot: DataField<string>;
  capacityBytes: DataField<number>;
  speedMhz: DataField<number>;
  manufacturer: DataField<string>;
  memoryType: DataField<string>;
  partNumber: DataField<string>;
}

export interface PhysicalDisk {
  deviceId: DataField<string>;
  manufacturer: DataField<string>;
  model: DataField<string>;
  serialNumber: DataField<string>;
  capacityBytes: DataField<number>;
  mediaType: DataField<'HDD' | 'SSD' | 'NVMe' | 'Unknown'>;
  interfaceType: DataField<string>;
  smartHealth: DataField<string>;
  utilizationPercent: DataField<number>;
}

export interface LogicalVolume {
  mount: DataField<string>;
  label: DataField<string>;
  filesystem: DataField<string>;
  totalBytes: DataField<number>;
  freeBytes: DataField<number>;
  usedBytes: DataField<number>;
}

export interface GpuInfo {
  manufacturer: DataField<string>;
  model: DataField<string>;
  dedicatedMemoryBytes: DataField<number>;
  isIntegrated: DataField<boolean>;
  driverVersion: DataField<string>;
  driverDate: DataField<string>;
}

export interface PeripheralDevice {
  category: 'network' | 'wifi' | 'bluetooth' | 'sound' | 'usb' | 'display' | 'other';
  name: DataField<string>;
  manufacturer: DataField<string>;
  deviceId: DataField<string>;
  status: DataField<string>;
}

export interface HardwareInventory {
  collectedAt: string;
  collectorStrategy: string;
  cpu: {
    manufacturer: DataField<string>;
    model: DataField<string>;
    architecture: DataField<string>;
    physicalCores: DataField<number>;
    logicalProcessors: DataField<number>;
    currentClockMhz: DataField<number>;
    maxClockMhz: DataField<number>;
    utilizationPercent: DataField<number>;
    temperatureCelsius: DataField<number>;
    virtualizationSupported: DataField<boolean>;
    virtualizationEnabled: DataField<boolean>;
  };
  memory: {
    totalBytes: DataField<number>;
    availableBytes: DataField<number>;
    usedBytes: DataField<number>;
    utilizationPercent: DataField<number>;
    totalSlots: DataField<number>;
    usedSlots: DataField<number>;
    availableSlots: DataField<number>;
    modules: RamModule[];
  };
  storage: {
    physicalDisks: PhysicalDisk[];
    volumes: LogicalVolume[];
  };
  graphics: GpuInfo[];
  peripherals: PeripheralDevice[];
}

export interface NetworkAdapterInfo {
  name: string;
  description: DataField<string>;
  manufacturer: DataField<string>;
  interfaceIndex: DataField<number>;
  macAddress: DataField<string>;
  adapterType: DataField<string>;
  isVirtual: DataField<boolean>;
  connectionStatus: DataField<string>;
  linkSpeedMbps: DataField<number>;
  driverVersion: DataField<string>;
  driverDate: DataField<string>;
  interfaceGuid: DataField<string>;
  isActivePrimary: boolean;
  ipv4: {
    addresses: Array<{ address: string; netmask: string; prefixLength: number }>;
    defaultGateway: DataField<string>;
    dhcpEnabled: DataField<boolean>;
    dhcpServer: DataField<string>;
    leaseObtained: DataField<string>;
    leaseExpires: DataField<string>;
  };
  ipv6: {
    globalAddresses: Array<{ address: string; prefixLength: number }>;
    linkLocalAddresses: Array<{ address: string; prefixLength: number }>;
    gateway: DataField<string>;
    dnsServers: string[];
  };
  dns: {
    primary: DataField<string>;
    secondary: DataField<string>;
    allServers: string[];
    suffix: DataField<string>;
    searchDomains: string[];
    source: DataField<string>;
  };
  wifi: {
    isWifi: boolean;
    ssid: DataField<string>;
    connectionState: DataField<string>;
    signalStrengthPercent: DataField<number>;
    frequencyMhz: DataField<number>;
    channel: DataField<number>;
    securityType: DataField<string>;
  };
  networkCategory: DataField<string>;
}

export interface RouteEntry {
  destination: string;
  netmaskOrPrefix: string;
  gateway: string;
  interfaceName: string;
  metric: number | null;
  persistent: boolean | null;
}

export interface ArpNeighborEntry {
  ipAddress: string;
  macAddress: string;
  interfaceName: string;
  state: string;
  type: string;
}

export interface NetworkConfiguration {
  collectedAt: string;
  collectorStrategy: string;
  activeAdapterName: DataField<string>;
  primaryLocalIp: DataField<string>;
  primarySubnetCidr: DataField<string>;
  primaryGateway: DataField<string>;
  primaryDnsServers: string[];
  adapters: NetworkAdapterInfo[];
  routes: RouteEntry[];
  routesStatus: DataField<number>;
  arpTable: ArpNeighborEntry[];
  arpStatus: DataField<number>;
  networkProfiles: Array<{
    name: string;
    category: string;
    interfaceAlias: string;
    ipv4Connectivity: string;
    ipv6Connectivity: string;
  }>;
  vpnConnections: Array<{ name: string; status: string; serverAddress?: string }>;
  proxyConfig: {
    enabled: DataField<boolean>;
    server: DataField<string>;
    bypassList: DataField<string>;
  };
  connectivity: {
    localNetworkReachable: DataField<boolean>;
    gatewayReachable: DataField<boolean>;
    gatewayLatencyMs: DataField<number>;
    internetReachable: DataField<boolean>;
    publicDnsResolved: DataField<boolean>;
  };
  publicNetwork: {
    ipv4: DataField<string>;
    ipv6: DataField<string>;
    source: string;
  };
}

export interface NmapStatus {
  checkedAt: string;
  installed: boolean;
  executablePath: string | null;
  version: string | null;
  accessible: boolean;
  hasRawSocketPrivileges: DataField<boolean>;
  permissionNotes: string;
  downloadUrl: string;
  installInstructions: string[];
  fallbackAvailable: boolean;
  error?: string;
}

export type ScanProfileId =
  | 'basic_discovery'
  | 'standard_inventory'
  | 'service_identification'
  | 'advanced_diagnostics';

export interface OpenPortInfo {
  port: number;
  protocol: 'tcp' | 'udp';
  state: string;
  service: string;
  product?: string;
  version?: string;
  extraInfo?: string;
}

export type DeviceClassification =
  | 'Computer'
  | 'Laptop'
  | 'Server'
  | 'Printer'
  | 'Router'
  | 'Switch'
  | 'Access Point'
  | 'Mobile device'
  | 'Camera'
  | 'NAS'
  | 'Virtual machine'
  | 'Unknown device';

export interface DiscoveredDevice {
  id: string;
  ipAddress: string;
  macAddress: DataField<string>;
  vendor: DataField<string>;
  hostname: DataField<string>;
  reverseDns: DataField<string>;
  status: 'online' | 'offline';
  detectionMethod: string;
  firstDiscoveredAt: string;
  lastDiscoveredAt: string;
  responseTimeMs: DataField<number>;
  osGuess: DataField<string>;
  osConfidence: number | null;
  deviceType: DeviceClassification;
  classificationConfidence: 'high' | 'medium' | 'low' | 'none';
  classificationEvidence: string;
  openPorts: OpenPortInfo[];
  scanSource: 'nmap' | 'native_fallback';
}

export interface DiscoveryScanRecord {
  id: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  target: string;
  excludedIps: string[];
  profile: ScanProfileId;
  methodology: string;
  engineUsed: 'nmap' | 'native_fallback';
  status: 'completed' | 'failed';
  error?: string;
  limitations: string[];
  devicesFound: number;
  devicesOnline: number;
  devicesOffline: number;
  devicesWithMac: number;
  devicesWithOpenPorts: number;
  devices: DiscoveredDevice[];
}

export interface DiagnosticTestResult {
  id: string;
  testName: string;
  testType: 'ping' | 'dns' | 'internet' | 'traceroute' | 'tcp_port';
  target: string;
  port?: number;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  passed: boolean;
  responseTimeMs: number | null;
  packetLossPercent: number | null;
  details: string;
  rawOutput: string;
  errorDetails?: string;
  conclusion: string;
}

export interface SystemMonitorSnapshot {
  timestamp: string;
  cpuPercent: number | null;
  memoryPercent: number | null;
  memoryUsedBytes: number | null;
  memoryTotalBytes: number | null;
  diskPercent: number | null;
  netRxBytesPerSec: number | null;
  netTxBytesPerSec: number | null;
  uptimeSeconds: number;
  adapterStatuses: Array<{ name: string; status: string; rxBytes: number; txBytes: number }>;
  processes: Array<{
    pid: number;
    name: string;
    cpuPercent: number | null;
    memoryBytes: number | null;
    user: string;
  }>;
  activeConnections: Array<{
    protocol: string;
    localAddress: string;
    remoteAddress: string;
    state: string;
    pid: number | null;
  }>;
}

export interface AutomatedTestResultItem {
  name: string;
  category: string;
  status: 'passed' | 'failed' | 'skipped';
  durationMs: number;
  message?: string;
}

export interface AutomatedTestSuiteReport {
  runAt: string;
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  results: AutomatedTestResultItem[];
}
