import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Cable,
  Cpu,
  FileBarChart2,
  GitFork,
  History,
  Laptop,
  LayoutDashboard,
  Menu,
  Moon,
  Network,
  Radar,
  Server,
  Settings,
  ShieldCheck,
  Stethoscope,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import type {
  DiagnosticTestResult,
  DiscoveredDevice,
  DiscoveryScanRecord,
  HardwareInventory,
  NetworkConfiguration,
  NmapStatus,
  ScanProfileId,
  SystemIdentity,
} from './types/netvision';
import { api } from './services/api';
import { OverviewPage } from './pages/OverviewPage';
import { MyComputerPage, OperatingSystemPage } from './pages/ComputerAndOsPages';
import { HardwarePage } from './pages/HardwarePage';
import { NetworkAdaptersPage, NetworkConfigPage } from './pages/NetworkPages';
import {
  DeviceDetailPanel,
  DiscoveredDevicesPage,
  NetworkDiscoveryPage,
  PortsServicesPage,
  ScanHistoryPage,
} from './pages/DiscoveryPages';
import { TopologyPage } from './pages/TopologyPage';
import { DiagnosticsPage } from './pages/DiagnosticsPage';
import { MonitoringPage } from './pages/MonitoringPage';
import { ReportsExportsPage, SettingsPage } from './pages/ReportsAndSettingsPages';

type NavId =
  | 'overview'
  | 'computer'
  | 'os'
  | 'hardware'
  | 'netconfig'
  | 'adapters'
  | 'discovery'
  | 'devices'
  | 'topology'
  | 'ports'
  | 'diagnostics'
  | 'monitoring'
  | 'reports'
  | 'history'
  | 'settings';

const NAV_ITEMS: Array<{ id: NavId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'computer', label: 'My Computer', icon: Laptop },
  { id: 'os', label: 'Operating System', icon: Terminal },
  { id: 'hardware', label: 'Hardware Inventory', icon: Cpu },
  { id: 'netconfig', label: 'Network Configuration', icon: Network },
  { id: 'adapters', label: 'Network Adapters', icon: Cable },
  { id: 'discovery', label: 'Network Discovery', icon: Radar },
  { id: 'devices', label: 'Discovered Devices', icon: Server },
  { id: 'topology', label: 'Network Topology', icon: GitFork },
  { id: 'ports', label: 'Port & Service Inventory', icon: ShieldCheck },
  { id: 'diagnostics', label: 'Diagnostics', icon: Stethoscope },
  { id: 'monitoring', label: 'System Monitoring', icon: Activity },
  { id: 'reports', label: 'Reports & Exports', icon: FileBarChart2 },
  { id: 'history', label: 'Scan History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [activeNav, setActiveNav] = useState<NavId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [includePublicIp, setIncludePublicIp] = useState(true);
  const [monitorIntervalMs, setMonitorIntervalMs] = useState(3000);

  const [system, setSystem] = useState<SystemIdentity | null>(null);
  const [hardware, setHardware] = useState<HardwareInventory | null>(null);
  const [network, setNetwork] = useState<NetworkConfiguration | null>(null);
  const [nmapStatus, setNmapStatus] = useState<NmapStatus | null>(null);
  const [scans, setScans] = useState<DiscoveryScanRecord[]>([]);
  const [knownDevices, setKnownDevices] = useState<DiscoveredDevice[]>([]);
  const [latestScan, setLatestScan] = useState<DiscoveryScanRecord | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticTestResult[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<DiscoveredDevice | null>(null);

  const [loadingCore, setLoadingCore] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [diagRunning, setDiagRunning] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const loadAll = useCallback(async (pubIp = includePublicIp) => {
    setLoadingCore(true);
    setGlobalError(null);
    try {
      const [sysData, hwData, netData, nmapData, histData, diagData, settingsData] = await Promise.all([
        api.getSystem(),
        api.getHardware(),
        api.getNetwork(pubIp),
        api.getNmapStatus(),
        api.getDiscoveryHistory(),
        api.getDiagnosticHistory(),
        api.getSettings(),
      ]);
      setSystem(sysData);
      setHardware(hwData);
      setNetwork(netData);
      setNmapStatus(nmapData);
      setScans(histData.scans);
      setKnownDevices(histData.knownDevices);
      setLatestScan(histData.latestScan);
      setDiagnostics(diagData);
      if (settingsData.theme === 'light' || settingsData.theme === 'dark') {
        setTheme(settingsData.theme);
      }
      if (settingsData.includePublicIp !== undefined) {
        setIncludePublicIp(settingsData.includePublicIp !== 'false');
      }
      if (settingsData.monitorIntervalMs) {
        setMonitorIntervalMs(Number(settingsData.monitorIntervalMs) || 3000);
      }
    } catch (err) {
      setGlobalError((err as Error).message);
    } finally {
      setLoadingCore(false);
    }
  }, [includePublicIp]);

  useEffect(() => {
    loadAll();
  }, []);

  const refreshSystem = async () => {
    setLoadingCore(true);
    try {
      setSystem(await api.getSystem());
    } finally {
      setLoadingCore(false);
    }
  };

  const refreshHardware = async () => {
    setLoadingCore(true);
    try {
      setHardware(await api.getHardware());
    } finally {
      setLoadingCore(false);
    }
  };

  const refreshNetwork = async () => {
    setLoadingCore(true);
    try {
      setNetwork(await api.getNetwork(includePublicIp));
    } finally {
      setLoadingCore(false);
    }
  };

  const refreshNmap = async () => {
    setNmapStatus(await api.getNmapStatus());
  };

  const handleRunScan = async (req: {
    target: string;
    excludedIps: string[];
    profile: ScanProfileId;
    authorizeExternal: boolean;
    authorizeAggressive: boolean;
  }) => {
    setScanning(true);
    setScanError(null);
    try {
      const result = await api.runDiscovery(req);
      setLatestScan(result);
      const hist = await api.getDiscoveryHistory();
      setScans(hist.scans);
      setKnownDevices(hist.knownDevices);
      if (result.status === 'failed' && result.error) {
        setScanError(result.error);
      }
    } catch (err) {
      setScanError((err as Error).message);
    } finally {
      setScanning(false);
    }
  };

  const handleQuickSubnetScan = async () => {
    const target = network?.primarySubnetCidr.value || network?.primaryLocalIp.value;
    if (!target) return;
    await handleRunScan({
      target,
      excludedIps: [],
      profile: 'basic_discovery',
      authorizeExternal: false,
      authorizeAggressive: false,
    });
  };

  const handleScanSingleDevice = async (ip: string) => {
    await handleRunScan({
      target: ip,
      excludedIps: [],
      profile: 'service_identification',
      authorizeExternal: true,
      authorizeAggressive: false,
    });
  };

  const handleRunDiagnostic = async (payload: {
    testType: 'ping' | 'dns' | 'internet' | 'traceroute' | 'tcp_port';
    target?: string;
    port?: number;
    label?: string;
  }) => {
    setDiagRunning(true);
    try {
      await api.runDiagnostic(payload);
      setDiagnostics(await api.getDiagnosticHistory());
    } finally {
      setDiagRunning(false);
    }
  };

  const activeDevices = knownDevices.length > 0 ? knownDevices : latestScan?.devices || [];
  const currentTitle = NAV_ITEMS.find((n) => n.id === activeNav)?.label || 'Overview';

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white dark:bg-[#0F172A] border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform lg:translate-x-0 lg:static ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            NETVISION PRO
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-lg transition-colors text-left cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-sky-600/10 text-sky-600 dark:text-sky-400'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="truncate font-mono">{system?.hostname.value || 'Detecting host...'}</div>
          <div className="truncate">{system?.osName.value || 'Detecting OS...'}</div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              <span>NETVISION PRO</span>
              <span className="mx-2">/</span>
              <span className="font-medium text-slate-900 dark:text-slate-100">{currentTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const next = theme === 'dark' ? 'light' : 'dark';
                setTheme(next);
                api.saveSettings({ theme: next });
              }}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              title="Toggle theme"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <a
              href="/api/export/pdf"
              className="px-3.5 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white whitespace-nowrap shrink-0"
            >
              Export PDF Report
            </a>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1400px] w-full mx-auto">
          {globalError && (
            <div className="mb-6 p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-400">
              Collection error: {globalError}
            </div>
          )}

          {activeNav === 'overview' && (
            <OverviewPage
              system={system}
              hardware={hardware}
              network={network}
              nmapStatus={nmapStatus}
              latestScan={latestScan}
              loading={loadingCore}
              scanning={scanning}
              onRefreshAll={() => loadAll()}
              onQuickSubnetScan={handleQuickSubnetScan}
              onNavigate={(id) => setActiveNav(id as NavId)}
            />
          )}

          {activeNav === 'computer' && (
            <MyComputerPage system={system} loading={loadingCore} onRefresh={refreshSystem} />
          )}

          {activeNav === 'os' && (
            <OperatingSystemPage system={system} loading={loadingCore} onRefresh={refreshSystem} />
          )}

          {activeNav === 'hardware' && (
            <HardwarePage hardware={hardware} loading={loadingCore} onRefresh={refreshHardware} />
          )}

          {activeNav === 'netconfig' && (
            <NetworkConfigPage network={network} loading={loadingCore} onRefresh={refreshNetwork} />
          )}

          {activeNav === 'adapters' && (
            <NetworkAdaptersPage network={network} loading={loadingCore} onRefresh={refreshNetwork} />
          )}

          {activeNav === 'discovery' && (
            <NetworkDiscoveryPage
              nmapStatus={nmapStatus}
              network={network}
              latestScan={latestScan}
              scanning={scanning}
              scanError={scanError}
              onRetryNmap={refreshNmap}
              onRunScan={handleRunScan}
              onSelectDevice={(dev) => setSelectedDevice(dev)}
            />
          )}

          {activeNav === 'devices' && (
            <DiscoveredDevicesPage
              devices={activeDevices}
              selectedDevice={selectedDevice}
              onSelectDevice={setSelectedDevice}
              onScanSingleDevice={handleScanSingleDevice}
              onRefresh={() => loadAll()}
              scanning={scanning}
            />
          )}

          {activeNav === 'topology' && (
            <TopologyPage
              network={network}
              devices={activeDevices}
              scanning={scanning}
              onRefresh={refreshNetwork}
              onScanSingleDevice={handleScanSingleDevice}
            />
          )}

          {activeNav === 'ports' && <PortsServicesPage devices={activeDevices} />}

          {activeNav === 'diagnostics' && (
            <DiagnosticsPage
              network={network}
              devices={activeDevices}
              history={diagnostics}
              running={diagRunning}
              onRunTest={handleRunDiagnostic}
            />
          )}

          {activeNav === 'monitoring' && <MonitoringPage defaultIntervalMs={monitorIntervalMs} />}

          {activeNav === 'reports' && <ReportsExportsPage />}

          {activeNav === 'history' && (
            <ScanHistoryPage
              scans={scans}
              onSelectScan={(s) => {
                setLatestScan(s);
                setActiveNav('discovery');
              }}
            />
          )}

          {activeNav === 'settings' && (
            <SettingsPage
              theme={theme}
              onToggleTheme={(next) => {
                setTheme(next);
                api.saveSettings({ theme: next });
              }}
              includePublicIp={includePublicIp}
              onTogglePublicIp={(next) => {
                setIncludePublicIp(next);
                api.saveSettings({ includePublicIp: String(next) });
              }}
              monitorIntervalMs={monitorIntervalMs}
              onChangeInterval={(ms) => {
                setMonitorIntervalMs(ms);
                api.saveSettings({ monitorIntervalMs: String(ms) });
              }}
              onClearHistory={async () => {
                await api.clearHistory();
                setScans([]);
                setKnownDevices([]);
                setLatestScan(null);
                setDiagnostics([]);
              }}
            />
          )}

          {selectedDevice && activeNav !== 'devices' && (
            <DeviceDetailPanel
              device={selectedDevice}
              scanning={scanning}
              onClose={() => setSelectedDevice(null)}
              onRescan={() => handleScanSingleDevice(selectedDevice.ipAddress)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
