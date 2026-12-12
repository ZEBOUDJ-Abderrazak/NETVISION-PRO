import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import net from 'node:net';
import type { CollectionStatus, DataField } from '../../src/types/netvision.ts';

const execFileAsync = promisify(execFile);

export function field<T>(
  value: T | null,
  status: CollectionStatus,
  reason?: string,
  source?: string
): DataField<T> {
  return { value, status, reason, source };
}

export function collected<T>(value: T, source?: string): DataField<T> {
  return { value, status: 'collected', source };
}

export function inferred<T>(value: T, reason: string, source?: string): DataField<T> {
  return { value, status: 'inferred', reason, source };
}

export function unavailable<T = never>(reason: string, source?: string): DataField<T> {
  return { value: null, status: 'unavailable', reason, source };
}

export function unsupported<T = never>(reason: string, source?: string): DataField<T> {
  return { value: null, status: 'unsupported', reason, source };
}

export function accessDenied<T = never>(reason: string, source?: string): DataField<T> {
  return { value: null, status: 'access_denied', reason, source };
}

export function failedField<T = never>(reason: string, source?: string): DataField<T> {
  return { value: null, status: 'failed', reason, source };
}

export interface ExecResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  error?: string;
}

export async function safeExecFile(
  file: string,
  args: string[],
  timeoutMs = 15000
): Promise<ExecResult> {
  try {
    const { stdout, stderr } = await execFileAsync(file, args, {
      timeout: timeoutMs,
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
    });
    return {
      ok: true,
      stdout: stdout?.toString() ?? '',
      stderr: stderr?.toString() ?? '',
    };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; message?: string; code?: string | number };
    return {
      ok: false,
      stdout: e.stdout?.toString() ?? '',
      stderr: e.stderr?.toString() ?? '',
      error: e.message || String(err),
    };
  }
}

export async function runPowerShellJson<T = unknown>(
  script: string,
  timeoutMs = 20000
): Promise<{ ok: boolean; data: T | null; error?: string }> {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const candidates = ['powershell.exe', 'pwsh'];
  let lastError = 'PowerShell executable not found';

  for (const exe of candidates) {
    const res = await safeExecFile(
      exe,
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      timeoutMs
    );
    if (res.ok && res.stdout.trim().length > 0) {
      try {
        const parsed = JSON.parse(res.stdout.trim()) as T;
        return { ok: true, data: parsed };
      } catch (parseErr) {
        lastError = `Failed to parse PowerShell JSON output: ${(parseErr as Error).message}`;
      }
    } else if (res.error) {
      lastError = res.stderr?.trim() || res.error;
    }
  }
  return { ok: false, data: null, error: lastError };
}

/**
 * Validates IPv4 address strictly (4 octets 0..255).
 */
export function isValidIpv4(ip: string): boolean {
  if (net.isIPv4(ip) === false) return false;
  const parts = ip.split('.');
  return parts.length === 4 && parts.every((p) => /^\d+$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

/**
 * Validates IPv4 CIDR (e.g. 192.168.1.0/24, prefix 8..32).
 */
export function isValidIpv4Cidr(cidr: string): boolean {
  const match = cidr.trim().match(/^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/);
  if (!match) return false;
  const ip = match[1];
  const prefix = Number(match[2]);
  return isValidIpv4(ip) && prefix >= 8 && prefix <= 32;
}

/**
 * Validates IPv4 range like 192.168.1.10-192.168.1.50 or 192.168.1.10-50
 */
export function isValidIpv4Range(range: string): boolean {
  const trimmed = range.trim();
  const shortMatch = trimmed.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3})\.(\d{1,3})-(\d{1,3})$/);
  if (shortMatch) {
    const base = shortMatch[1];
    const start = Number(shortMatch[2]);
    const end = Number(shortMatch[3]);
    return isValidIpv4(`${base}.${start}`) && end >= start && end <= 255;
  }
  const fullMatch = trimmed.match(/^(\d{1,3}(?:\.\d{1,3}){3})-(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (fullMatch) {
    return isValidIpv4(fullMatch[1]) && isValidIpv4(fullMatch[2]) && ipToInt(fullMatch[2]) >= ipToInt(fullMatch[1]);
  }
  return false;
}

export function isValidTargetSpec(target: string): boolean {
  const t = target.trim();
  return isValidIpv4(t) || isValidIpv4Cidr(t) || isValidIpv4Range(t) || net.isIPv6(t);
}

export function isValidHostnameOrIp(target: string): boolean {
  const t = target.trim();
  if (!t || t.length > 253) return false;
  if (net.isIP(t) !== 0) return true;
  return /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(t);
}

export function ipToInt(ip: string): number {
  return ip.split('.').reduce((acc, octet) => ((acc << 8) + Number(octet)) >>> 0, 0);
}

export function intToIp(num: number): string {
  return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255].join('.');
}

export function netmaskToPrefixLength(netmask: string): number {
  if (!isValidIpv4(netmask)) return 24;
  const n = ipToInt(netmask);
  let bits = 0;
  for (let i = 31; i >= 0; i--) {
    if ((n & (1 << i)) !== 0) bits++;
    else break;
  }
  return bits;
}

export function calculateIpv4SubnetCidr(ip: string, netmask: string): string | null {
  if (!isValidIpv4(ip) || !isValidIpv4(netmask)) return null;
  const prefix = netmaskToPrefixLength(netmask);
  const maskInt = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
  const networkInt = (ipToInt(ip) & maskInt) >>> 0;
  return `${intToIp(networkInt)}/${prefix}`;
}

export function expandIpv4Targets(target: string, excludedIps: string[] = [], maxHosts = 512): {
  ips: string[];
  truncated: boolean;
  totalInRange: number;
} {
  const excluded = new Set(excludedIps.map((x) => x.trim()).filter(isValidIpv4));
  const t = target.trim();
  const ips: string[] = [];
  let totalInRange = 0;
  let truncated = false;

  if (isValidIpv4(t)) {
    totalInRange = 1;
    if (!excluded.has(t)) ips.push(t);
    return { ips, truncated: false, totalInRange };
  }

  if (isValidIpv4Cidr(t)) {
    const [baseIp, prefixStr] = t.split('/');
    const prefix = Number(prefixStr);
    const maskInt = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
    const netInt = (ipToInt(baseIp) & maskInt) >>> 0;
    const bcastInt = (netInt | (~maskInt >>> 0)) >>> 0;
    const start = prefix >= 31 ? netInt : netInt + 1;
    const end = prefix >= 31 ? bcastInt : bcastInt - 1;
    totalInRange = Math.max(0, end - start + 1);
    for (let cur = start; cur <= end; cur++) {
      if (ips.length >= maxHosts) {
        truncated = true;
        break;
      }
      const candidate = intToIp(cur >>> 0);
      if (!excluded.has(candidate)) ips.push(candidate);
    }
    return { ips, truncated, totalInRange };
  }

  const shortMatch = t.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3})\.(\d{1,3})-(\d{1,3})$/);
  if (shortMatch) {
    const base = shortMatch[1];
    const start = Number(shortMatch[2]);
    const end = Number(shortMatch[3]);
    totalInRange = end - start + 1;
    for (let i = start; i <= end; i++) {
      if (ips.length >= maxHosts) {
        truncated = true;
        break;
      }
      const candidate = `${base}.${i}`;
      if (!excluded.has(candidate)) ips.push(candidate);
    }
    return { ips, truncated, totalInRange };
  }

  const fullMatch = t.match(/^(\d{1,3}(?:\.\d{1,3}){3})-(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (fullMatch) {
    const start = ipToInt(fullMatch[1]);
    const end = ipToInt(fullMatch[2]);
    totalInRange = end - start + 1;
    for (let cur = start; cur <= end; cur++) {
      if (ips.length >= maxHosts) {
        truncated = true;
        break;
      }
      const candidate = intToIp(cur >>> 0);
      if (!excluded.has(candidate)) ips.push(candidate);
    }
    return { ips, truncated, totalInRange };
  }

  return { ips: [], truncated: false, totalInRange: 0 };
}

export function isPrivateOrLinkLocalIp(ip: string): boolean {
  if (!isValidIpv4(ip)) return false;
  const parts = ip.split('.').map(Number);
  if (parts[0] === 10) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  if (parts[0] === 192 && parts[1] === 168) return true;
  if (parts[0] === 127) return true;
  if (parts[0] === 169 && parts[1] === 254) return true;
  return false;
}
