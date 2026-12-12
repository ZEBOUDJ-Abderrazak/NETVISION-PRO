import type { SystemIdentity } from '../types/netvision';
import { formatUptime } from '../services/api';
import { PageHeader } from '../components/PageHeader';
import { PropertyRow } from '../components/FieldDisplay';

export function MyComputerPage({
  system,
  loading,
  onRefresh,
}: {
  system: SystemIdentity | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="My Computer"
        subtitle={system ? `Strategy: ${system.collectorStrategy}` : 'Detecting hardware & firmware identity...'}
        collectedAt={system?.collectedAt}
        onRefresh={onRefresh}
        loading={loading}
      />

      {system && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
              Chassis, Motherboard &amp; Firmware
            </h2>
            <div className="mt-2">
              <PropertyRow label="Hostname" field={system.hostname} />
              <PropertyRow label="Manufacturer" field={system.manufacturer} mono={false} />
              <PropertyRow label="Computer Model" field={system.model} mono={false} />
              <PropertyRow label="BIOS Manufacturer" field={system.biosManufacturer} mono={false} />
              <PropertyRow label="BIOS Version" field={system.biosVersion} />
              <PropertyRow label="BIOS Release Date" field={system.biosReleaseDate} />
              <PropertyRow label="Motherboard Manufacturer" field={system.motherboardManufacturer} mono={false} />
              <PropertyRow label="Motherboard Model" field={system.motherboardModel} mono={false} />
              <PropertyRow label="Serial Number" field={system.serialNumber} />
              <PropertyRow label="System UUID" field={system.systemUuid} />
            </div>
          </section>

          <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
              Identity, Session &amp; Virtualization
            </h2>
            <div className="mt-2">
              <PropertyRow label="Current Logged-In User" field={system.currentUser} />
              <PropertyRow label="Domain / Workgroup" field={system.domainOrWorkgroup} />
              <PropertyRow label="Administrator Privileges" field={system.isAdmin} />
              <PropertyRow label="UAC Status" field={system.uacStatus} mono={false} />
              <PropertyRow label="Virtual Machine Detected" field={system.isVirtualMachine} />
              <PropertyRow label="Hypervisor Information" field={system.hypervisor} mono={false} />
              <PropertyRow label="System Language" field={system.systemLanguage} />
              <PropertyRow label="Time Zone" field={system.timeZone} />
              <PropertyRow label="System Uptime" field={system.uptimeSeconds} formatter={formatUptime} />
              <PropertyRow label="Boot Time" field={system.bootTime} />
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export function OperatingSystemPage({
  system,
  loading,
  onRefresh,
}: {
  system: SystemIdentity | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Operating System"
        subtitle={system ? `Detected runtime: ${system.platform} · ${system.collectorStrategy}` : 'Identifying OS...'}
        collectedAt={system?.collectedAt}
        onRefresh={onRefresh}
        loading={loading}
      />

      {system && (
        <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
            Operating System &amp; Kernel Specifications
          </h2>
          <div className="mt-2">
            <PropertyRow label="Operating System Name" field={system.osName} mono={false} />
            <PropertyRow label="Edition" field={system.osEdition} mono={false} />
            <PropertyRow label="Version" field={system.osVersion} />
            <PropertyRow label="Build Number" field={system.osBuild} />
            <PropertyRow label="Architecture" field={system.architecture} />
            <PropertyRow label="Installation Date" field={system.installDate} />
            <PropertyRow label="Last Boot Time" field={system.bootTime} />
            <PropertyRow label="Uptime" field={system.uptimeSeconds} formatter={formatUptime} />
            <PropertyRow label="Current Date &amp; Time" field={system.currentDateTime} />
            <PropertyRow label="Time Zone" field={system.timeZone} />
            <PropertyRow label="System Language" field={system.systemLanguage} />
            <PropertyRow label="Privilege Elevation" field={system.isAdmin} />
            <PropertyRow label="UAC Policy" field={system.uacStatus} mono={false} />
          </div>
        </section>
      )}
    </div>
  );
}
