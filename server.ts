import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { collectSystemIdentity } from './backend/system/osCollector.ts';
import { collectHardwareInventory } from './backend/hardware/hardwareCollector.ts';
import { collectNetworkConfiguration } from './backend/network/networkCollector.ts';
import { detectNmapStatus, runNetworkDiscovery } from './backend/nmap/nmapEngine.ts';
import {
  runDnsDiagnostic,
  runInternetDiagnostic,
  runPingDiagnostic,
  runTcpPortDiagnostic,
  runTracerouteDiagnostic,
} from './backend/diagnostics/diagnosticsEngine.ts';
import { collectSystemMonitorSnapshot } from './backend/monitoring/monitorEngine.ts';
import {
  clearHistory,
  getAllKnownDevices,
  getDiagnosticHistory,
  getLatestScan,
  getScanHistory,
  getSettings,
  initDatabase,
  saveDiagnosticRun,
  saveDiscoveryScan,
  updateSettings,
} from './backend/database/db.ts';
import {
  generateCsvExport,
  generateJsonExport,
  generatePdfReportBuffer,
  type CsvExportKind,
  type FullReportBundle,
} from './backend/exports/exportEngine.ts';
import { runAutomatedTestSuite } from './backend/tests/suiteRunner.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PORT = Number(process.env.PORT) || 3000;

export async function createServer(options?: {
  port?: number;
  host?: string;
  staticDir?: string;
}): Promise<{ port: number; close: () => Promise<void> }> {
  await initDatabase();

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'NETVISION PRO', timestamp: new Date().toISOString() });
  });

  app.get('/api/system', async (_req, res) => {
    try {
      const data = await collectSystemIdentity();
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/hardware', async (_req, res) => {
    try {
      const data = await collectHardwareInventory();
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/network', async (req, res) => {
    try {
      const settings = getSettings();
      const includePublic = req.query.public !== 'false' && settings.includePublicIp !== 'false';
      const data = await collectNetworkConfiguration(includePublic);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/nmap/status', async (_req, res) => {
    try {
      const status = await detectNmapStatus();
      res.json(status);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/discovery/scan', async (req, res) => {
    try {
      const { target, excludedIps, profile, authorizeExternal, authorizeAggressive } = req.body || {};
      if (!target || typeof target !== 'string') {
        res.status(400).json({ error: 'Target IP, CIDR, or range is required.' });
        return;
      }
      const validProfiles = ['basic_discovery', 'standard_inventory', 'service_identification', 'advanced_diagnostics'];
      if (!validProfiles.includes(profile)) {
        res.status(400).json({ error: 'Invalid scan profile.' });
        return;
      }
      const rawScan = await runNetworkDiscovery({
        target,
        excludedIps: Array.isArray(excludedIps) ? excludedIps : [],
        profile,
        authorizeExternal: Boolean(authorizeExternal),
        authorizeAggressive: Boolean(authorizeAggressive),
      });
      const saved = saveDiscoveryScan(rawScan);
      res.json(saved);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/discovery/history', (_req, res) => {
    res.json({
      scans: getScanHistory(50),
      knownDevices: getAllKnownDevices(),
      latestScan: getLatestScan(),
    });
  });

  app.post('/api/diagnostics/run', async (req, res) => {
    try {
      const { testType, target, port, label } = req.body || {};
      let result;
      if (testType === 'ping') {
        result = await runPingDiagnostic(String(target || ''), label ? String(label) : undefined);
      } else if (testType === 'dns') {
        result = await runDnsDiagnostic(String(target || 'cloudflare.com'));
      } else if (testType === 'internet') {
        result = await runInternetDiagnostic();
      } else if (testType === 'traceroute') {
        result = await runTracerouteDiagnostic(String(target || ''));
      } else if (testType === 'tcp_port') {
        result = await runTcpPortDiagnostic(String(target || ''), Number(port));
      } else {
        res.status(400).json({ error: 'Unsupported diagnostic testType.' });
        return;
      }
      saveDiagnosticRun(result);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/diagnostics/history', (_req, res) => {
    res.json(getDiagnosticHistory(100));
  });

  app.get('/api/monitoring/snapshot', async (_req, res) => {
    try {
      const snap = await collectSystemMonitorSnapshot();
      res.json(snap);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/settings', (_req, res) => {
    res.json(getSettings());
  });

  app.post('/api/settings', (req, res) => {
    const updated = updateSettings(req.body || {});
    res.json(updated);
  });

  app.post('/api/history/clear', (_req, res) => {
    clearHistory();
    res.json({ ok: true });
  });

  async function buildBundle(): Promise<FullReportBundle> {
    const [system, hardware, network, nmapStatus] = await Promise.all([
      collectSystemIdentity(),
      collectHardwareInventory(),
      collectNetworkConfiguration(true),
      detectNmapStatus(),
    ]);
    return {
      generatedAt: new Date().toISOString(),
      system,
      hardware,
      network,
      nmapStatus,
      latestScan: getLatestScan(),
      diagnostics: getDiagnosticHistory(100),
    };
  }

  app.get('/api/export/json', async (_req, res) => {
    try {
      const bundle = await buildBundle();
      const file = generateJsonExport(bundle);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
      res.send(file.content);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/export/csv/:kind', async (req, res) => {
    try {
      const kind = req.params.kind as CsvExportKind;
      const validKinds: CsvExportKind[] = [
        'computer_inventory',
        'hardware_inventory',
        'network_adapters',
        'ip_configuration',
        'dns_information',
        'routing_table',
        'arp_table',
        'discovered_devices',
        'open_ports',
        'services',
        'diagnostic_results',
      ];
      if (!validKinds.includes(kind)) {
        res.status(400).json({ error: 'Invalid CSV export category' });
        return;
      }
      const bundle = await buildBundle();
      const file = generateCsvExport(kind, bundle);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
      res.send(file.content);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/export/pdf', async (_req, res) => {
    try {
      const bundle = await buildBundle();
      const pdfBuf = generatePdfReportBuffer(bundle);
      const ts = bundle.generatedAt.replace(/[:.]/g, '-');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="netvision_report_${ts}.pdf"`);
      res.send(pdfBuf);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/tests/run', async (_req, res) => {
    try {
      const report = await runAutomatedTestSuite();
      res.json(report);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  if (process.env.NODE_ENV !== 'production' && !options?.staticDir) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = options?.staticDir || path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const listenPort = options?.port ?? DEFAULT_PORT;
  const listenHost = options?.host ?? '0.0.0.0';

  return new Promise((resolve) => {
    const server = app.listen(listenPort, listenHost, () => {
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : listenPort;
      console.log(`NETVISION PRO server running on http://${listenHost === '0.0.0.0' ? 'localhost' : listenHost}:${actualPort}`);
      resolve({
        port: actualPort,
        close: () =>
          new Promise<void>((resClose) => {
            server.close(() => resClose());
            server.closeAllConnections?.();
          }),
      });
    });
  });
}

if (process.env.NETVISION_NO_AUTO_START !== '1') {
  createServer();
}
