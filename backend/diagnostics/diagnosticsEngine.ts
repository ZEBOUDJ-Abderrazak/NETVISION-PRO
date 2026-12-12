import net from 'node:net';
import dns from 'node:dns/promises';
import { randomUUID } from 'node:crypto';
import type { DiagnosticTestResult } from '../../src/types/netvision.ts';
import { isValidHostnameOrIp, safeExecFile } from '../utils/exec.ts';

export async function runPingDiagnostic(target: string, label?: string): Promise<DiagnosticTestResult> {
  const cleanTarget = target.trim();
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const testName = label || `Ping (${cleanTarget})`;

  if (!isValidHostnameOrIp(cleanTarget)) {
    const completedAt = new Date().toISOString();
    return {
      id: randomUUID(),
      testName,
      testType: 'ping',
      target: cleanTarget,
      startedAt,
      completedAt,
      durationMs: Date.now() - t0,
      passed: false,
      responseTimeMs: null,
      packetLossPercent: 100,
      details: 'Invalid hostname or IP address',
      rawOutput: '',
      errorDetails: 'Target failed strict IP/hostname validation.',
      conclusion: 'Test aborted: invalid target format.',
    };
  }

  const isWin = process.platform === 'win32';
  const args = isWin ? ['-n', '4', '-w', '1500', cleanTarget] : ['-c', '4', '-W', '2', cleanTarget];
  const res = await safeExecFile('ping', args, 12000);
  const completedAt = new Date().toISOString();
  const durationMs = Date.now() - t0;
  const output = `${res.stdout}\n${res.stderr}`.trim();

  // Parse packet loss across locales (English: 0% loss, French: perte 0%, German: 0% Verlust, Spanish: 0% perdidos)
  let loss: number | null = null;
  const winLoss = output.match(/\((\d+)\s*%\s*(?:loss|verlust|perdidos)\)/i) || output.match(/\((?:perte|verloren)\s*(\d+)\s*%\)/i);
  const nixLoss = output.match(/(\d+(?:\.\d+)?)\s*%\s*packet loss/i);
  if (winLoss) loss = Number(winLoss[1]);
  else if (nixLoss) loss = Number(nixLoss[1]);

  // Parse avg RTT across locales (English: Average = 0ms, French: Moyenne = 0ms, German: Mittelwert = 0ms, Spanish: Media = 0ms)
  let avgMs: number | null = null;
  const winAvg = output.match(/(?:Average|Moyenne|Mittelwert|Media)\s*=\s*(\d+(?:[.,]\d+)?)\s*ms/i);
  const nixAvg = output.match(/=\s*[0-9.]+\/([0-9.]+)\//);
  const replyMatches = [...output.matchAll(/(?:time|temps|zeit|tiempo)\s*([=<])\s*([0-9.,]+)\s*ms/gi)];
  if (winAvg) {
    avgMs = Number(winAvg[1].replace(',', '.'));
  } else if (nixAvg) {
    avgMs = Number(nixAvg[1]);
  } else if (replyMatches.length > 0) {
    const vals = replyMatches.map((m) => {
      const v = Number(m[2].replace(',', '.'));
      return m[1] === '<' && v <= 1 ? 0.5 : v;
    });
    avgMs = Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2));
  }

  const passed = res.ok && (loss === null || loss < 100);

  return {
    id: randomUUID(),
    testName,
    testType: 'ping',
    target: cleanTarget,
    startedAt,
    completedAt,
    durationMs,
    passed,
    responseTimeMs: avgMs,
    packetLossPercent: loss,
    details: passed
      ? `Host ${cleanTarget} responded${avgMs !== null ? ` with ${avgMs} ms avg RTT` : ''}${loss !== null ? ` (${loss}% packet loss)` : ''}.`
      : `Host ${cleanTarget} did not respond to ICMP echo probes.`,
    rawOutput: output || res.error || 'No output',
    errorDetails: passed ? undefined : res.stderr?.trim() || res.error || '100% packet loss or ICMP blocked',
    conclusion: passed
      ? `Reachable via ICMP (${loss ?? 0}% loss).`
      : 'Unreachable via ICMP (host down, unreachable, or firewall dropping ICMP Echo).',
  };
}

export async function runDnsDiagnostic(hostname: string): Promise<DiagnosticTestResult> {
  const cleanHost = hostname.trim();
  const startedAt = new Date().toISOString();
  const t0 = performance.now();

  if (!isValidHostnameOrIp(cleanHost)) {
    return {
      id: randomUUID(),
      testName: `DNS Resolution (${cleanHost})`,
      testType: 'dns',
      target: cleanHost,
      startedAt,
      completedAt: new Date().toISOString(),
      durationMs: 0,
      passed: false,
      responseTimeMs: null,
      packetLossPercent: null,
      details: 'Invalid hostname format',
      rawOutput: '',
      errorDetails: 'Hostname failed validation.',
      conclusion: 'DNS test failed due to invalid hostname.',
    };
  }

  try {
    const records = await dns.resolve4(cleanHost);
    const rtt = Number((performance.now() - t0).toFixed(2));
    return {
      id: randomUUID(),
      testName: `DNS Resolution (${cleanHost})`,
      testType: 'dns',
      target: cleanHost,
      startedAt,
      completedAt: new Date().toISOString(),
      durationMs: Math.round(rtt),
      passed: records.length > 0,
      responseTimeMs: rtt,
      packetLossPercent: null,
      details: `Resolved ${records.length} IPv4 A record(s): ${records.join(', ')}`,
      rawOutput: records.join('\n'),
      conclusion: `DNS resolution succeeded in ${rtt} ms.`,
    };
  } catch (err) {
    const rtt = Number((performance.now() - t0).toFixed(2));
    const msg = (err as Error).message;
    return {
      id: randomUUID(),
      testName: `DNS Resolution (${cleanHost})`,
      testType: 'dns',
      target: cleanHost,
      startedAt,
      completedAt: new Date().toISOString(),
      durationMs: Math.round(rtt),
      passed: false,
      responseTimeMs: rtt,
      packetLossPercent: null,
      details: `Failed to resolve ${cleanHost}`,
      rawOutput: msg,
      errorDetails: msg,
      conclusion: 'DNS resolution failed — check configured DNS servers or internet connectivity.',
    };
  }
}

export async function runInternetDiagnostic(): Promise<DiagnosticTestResult> {
  const startedAt = new Date().toISOString();
  const t0 = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  const url = 'https://api.ipify.org?format=json';

  try {
    const dnsStart = performance.now();
    await dns.resolve4('api.ipify.org');
    const dnsMs = Number((performance.now() - dnsStart).toFixed(1));
    const res = await fetch(url, { signal: controller.signal });
    const totalMs = Number((performance.now() - t0).toFixed(1));
    if (!res.ok) {
      return {
        id: randomUUID(),
        testName: 'Internet Connectivity Check',
        testType: 'internet',
        target: url,
        startedAt,
        completedAt: new Date().toISOString(),
        durationMs: Math.round(totalMs),
        passed: false,
        responseTimeMs: totalMs,
        packetLossPercent: null,
        details: `Endpoint returned HTTP ${res.status}`,
        rawOutput: `HTTP ${res.status}`,
        errorDetails: `Unexpected HTTP status ${res.status}`,
        conclusion: 'External HTTPS connectivity degraded or blocked.',
      };
    }
    const json = (await res.json()) as { ip?: string };
    return {
      id: randomUUID(),
      testName: 'Internet Connectivity Check',
      testType: 'internet',
      target: url,
      startedAt,
      completedAt: new Date().toISOString(),
      durationMs: Math.round(totalMs),
      passed: true,
      responseTimeMs: totalMs,
      packetLossPercent: 0,
      details: `DNS resolved in ${dnsMs} ms; HTTPS handshake & fetch succeeded (Public IPv4: ${json.ip || 'returned'}).`,
      rawOutput: JSON.stringify(json),
      conclusion: `Internet connectivity verified (${totalMs} ms total round trip).`,
    };
  } catch (err) {
    const totalMs = Number((performance.now() - t0).toFixed(1));
    const msg = (err as Error).message;
    return {
      id: randomUUID(),
      testName: 'Internet Connectivity Check',
      testType: 'internet',
      target: url,
      startedAt,
      completedAt: new Date().toISOString(),
      durationMs: Math.round(totalMs),
      passed: false,
      responseTimeMs: null,
      packetLossPercent: 100,
      details: 'Failed to reach external internet endpoint',
      rawOutput: msg,
      errorDetails: msg,
      conclusion: 'No internet connectivity detected or outbound HTTPS/DNS is blocked.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function runTracerouteDiagnostic(target: string): Promise<DiagnosticTestResult> {
  const cleanTarget = target.trim();
  const startedAt = new Date().toISOString();
  const t0 = Date.now();

  if (!isValidHostnameOrIp(cleanTarget)) {
    return {
      id: randomUUID(),
      testName: `Route Trace (${cleanTarget})`,
      testType: 'traceroute',
      target: cleanTarget,
      startedAt,
      completedAt: new Date().toISOString(),
      durationMs: 0,
      passed: false,
      responseTimeMs: null,
      packetLossPercent: null,
      details: 'Invalid target hostname or IP',
      rawOutput: '',
      errorDetails: 'Invalid target',
      conclusion: 'Route trace aborted due to invalid target.',
    };
  }

  const isWin = process.platform === 'win32';
  const cmd = isWin ? 'tracert' : 'traceroute';
  const args = isWin ? ['-d', '-h', '15', '-w', '1000', cleanTarget] : ['-n', '-m', '15', '-w', '2', cleanTarget];
  const res = await safeExecFile(cmd, args, 25000);
  const completedAt = new Date().toISOString();
  const durationMs = Date.now() - t0;
  const output = `${res.stdout}\n${res.stderr}`.trim();

  if (!res.ok && (!res.stdout || res.stdout.trim().length === 0)) {
    return {
      id: randomUUID(),
      testName: `Route Trace (${cleanTarget})`,
      testType: 'traceroute',
      target: cleanTarget,
      startedAt,
      completedAt,
      durationMs,
      passed: false,
      responseTimeMs: null,
      packetLossPercent: null,
      details: `${cmd} failed or is not installed on this OS.`,
      rawOutput: output || res.error || '',
      errorDetails: res.error || `${cmd} unavailable`,
      conclusion: `Route tracing failed: ${res.error || 'command unavailable'}.`,
    };
  }

  const hopCount = output.split('\n').filter((l) => /^\s*\d+\s+/.test(l)).length;
  return {
    id: randomUUID(),
    testName: `Route Trace (${cleanTarget})`,
    testType: 'traceroute',
    target: cleanTarget,
    startedAt,
    completedAt,
    durationMs,
    passed: true,
    responseTimeMs: durationMs,
    packetLossPercent: null,
    details: `Traced ${hopCount} hop(s) toward ${cleanTarget}.`,
    rawOutput: output,
    conclusion: `Completed route trace (${hopCount} hops recorded in ${durationMs} ms).`,
  };
}

export async function runTcpPortDiagnostic(host: string, port: number): Promise<DiagnosticTestResult> {
  const cleanHost = host.trim();
  const startedAt = new Date().toISOString();
  const t0 = performance.now();

  if (!isValidHostnameOrIp(cleanHost) || !Number.isInteger(port) || port < 1 || port > 65535) {
    return {
      id: randomUUID(),
      testName: `TCP Connect (${cleanHost}:${port})`,
      testType: 'tcp_port',
      target: cleanHost,
      port,
      startedAt,
      completedAt: new Date().toISOString(),
      durationMs: 0,
      passed: false,
      responseTimeMs: null,
      packetLossPercent: null,
      details: 'Invalid host or TCP port (1–65535)',
      rawOutput: '',
      errorDetails: 'Validation failed',
      conclusion: 'TCP connection test aborted due to invalid parameters.',
    };
  }

  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (passed: boolean, errMsg?: string) => {
      if (settled) return;
      settled = true;
      const elapsed = Number((performance.now() - t0).toFixed(2));
      socket.destroy();
      resolve({
        id: randomUUID(),
        testName: `TCP Connect (${cleanHost}:${port})`,
        testType: 'tcp_port',
        target: cleanHost,
        port,
        startedAt,
        completedAt: new Date().toISOString(),
        durationMs: Math.round(elapsed),
        passed,
        responseTimeMs: passed ? elapsed : null,
        packetLossPercent: passed ? 0 : 100,
        details: passed
          ? `TCP handshake succeeded on ${cleanHost}:${port} in ${elapsed} ms.`
          : `TCP handshake failed on ${cleanHost}:${port}.`,
        rawOutput: passed ? `CONNECTED ${cleanHost}:${port} (${elapsed} ms)` : `FAILED ${cleanHost}:${port}: ${errMsg}`,
        errorDetails: passed ? undefined : errMsg,
        conclusion: passed
          ? `Port ${port}/tcp is open and accepting connections.`
          : `Port ${port}/tcp is closed, filtered, or unreachable (${errMsg}).`,
      });
    };
    socket.setTimeout(3500);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false, 'Connection timed out after 3500 ms'));
    socket.once('error', (err) => finish(false, err.message));
    socket.connect(port, cleanHost);
  });
}
