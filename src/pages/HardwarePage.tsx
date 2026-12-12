import { useState } from 'react';
import type { HardwareInventory } from '../types/netvision';
import { formatBytes } from '../services/api';
import { PageHeader } from '../components/PageHeader';
import { FieldValue, PropertyRow } from '../components/FieldDisplay';

export function HardwarePage({
  hardware,
  loading,
  onRefresh,
}: {
  hardware: HardwareInventory | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  const [peripheralFilter, setPeripheralFilter] = useState<string>('all');

  const categories = ['all', 'network', 'wifi', 'bluetooth', 'sound', 'usb', 'display'];
  const filteredPeripherals =
    hardware?.peripherals.filter((p) => peripheralFilter === 'all' || p.category === peripheralFilter) || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hardware Inventory"
        subtitle={hardware ? `Collector: ${hardware.collectorStrategy}` : 'Enumerating system hardware...'}
        collectedAt={hardware?.collectedAt}
        onRefresh={onRefresh}
        loading={loading}
      />

      {hardware && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Processor */}
            <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
                Processor (CPU)
              </h2>
              <div className="mt-2">
                <PropertyRow label="Manufacturer" field={hardware.cpu.manufacturer} mono={false} />
                <PropertyRow label="Model" field={hardware.cpu.model} mono={false} />
                <PropertyRow label="Architecture" field={hardware.cpu.architecture} />
                <PropertyRow label="Physical Cores" field={hardware.cpu.physicalCores} />
                <PropertyRow label="Logical Processors" field={hardware.cpu.logicalProcessors} />
                <PropertyRow label="Current Clock Speed" field={hardware.cpu.currentClockMhz} formatter={(v) => `${v} MHz`} />
                <PropertyRow label="Maximum Clock Speed" field={hardware.cpu.maxClockMhz} formatter={(v) => `${v} MHz`} />
                <PropertyRow label="CPU Utilization" field={hardware.cpu.utilizationPercent} formatter={(v) => `${v}%`} />
                <PropertyRow label="CPU Temperature" field={hardware.cpu.temperatureCelsius} formatter={(v) => `${v} °C`} />
                <PropertyRow label="Virtualization Supported" field={hardware.cpu.virtualizationSupported} />
                <PropertyRow label="Virtualization Enabled" field={hardware.cpu.virtualizationEnabled} />
              </div>
            </section>

            {/* Memory */}
            <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
                System Memory (RAM)
              </h2>
              <div className="mt-2">
                <PropertyRow label="Installed RAM" field={hardware.memory.totalBytes} formatter={formatBytes} />
                <PropertyRow label="Available RAM" field={hardware.memory.availableBytes} formatter={formatBytes} />
                <PropertyRow label="Used RAM" field={hardware.memory.usedBytes} formatter={formatBytes} />
                <PropertyRow label="Memory Utilization" field={hardware.memory.utilizationPercent} formatter={(v) => `${v}%`} />
                <PropertyRow label="Total Memory Slots" field={hardware.memory.totalSlots} />
                <PropertyRow label="Used Slots" field={hardware.memory.usedSlots} />
                <PropertyRow label="Available Slots" field={hardware.memory.availableSlots} />
              </div>

              <h3 className="mt-5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                Installed DIMM Modules
              </h3>
              {hardware.memory.modules.length > 0 ? (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-1.5 pr-2">Slot</th>
                        <th className="py-1.5 pr-2">Capacity</th>
                        <th className="py-1.5 pr-2">Speed</th>
                        <th className="py-1.5 pr-2">Type</th>
                        <th className="py-1.5">Manufacturer</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                      {hardware.memory.modules.map((m, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 pr-2 font-mono">{m.slot.value || '—'}</td>
                          <td className="py-1.5 pr-2 font-mono tabular-nums">{formatBytes(m.capacityBytes.value)}</td>
                          <td className="py-1.5 pr-2 font-mono tabular-nums">{m.speedMhz.value ? `${m.speedMhz.value} MHz` : '—'}</td>
                          <td className="py-1.5 pr-2">{m.memoryType.value || '—'}</td>
                          <td className="py-1.5">{m.manufacturer.value || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  {hardware.memory.usedSlots.reason || 'Individual DIMM modules not exposed in this environment.'}
                </p>
              )}
            </section>
          </div>

          {/* Storage */}
          <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
              Storage — Physical Disks &amp; Mounted Volumes
            </h2>

            <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div>
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Physical Disks ({hardware.storage.physicalDisks.length})
                </h3>
                {hardware.storage.physicalDisks.length > 0 ? (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {hardware.storage.physicalDisks.map((dk, i) => (
                      <div key={i} className="py-3 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
                          <span>{dk.model.value || dk.deviceId.value}</span>
                          <span className="font-mono tabular-nums text-xs">
                            {formatBytes(dk.capacityBytes.value)} · {dk.mediaType.value || 'Unknown'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3">
                          <span>ID: {dk.deviceId.value}</span>
                          <span>Interface: {dk.interfaceType.value || 'Unknown'}</span>
                          <span>SMART: {dk.smartHealth.value || dk.smartHealth.reason || 'Unavailable'}</span>
                          <span>Serial: {dk.serialNumber.value || dk.serialNumber.reason || 'Unavailable'}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No physical block disks exposed directly (typical inside sandboxed/containerized storage).
                  </p>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Logical Volumes &amp; Partitions ({hardware.storage.volumes.length})
                </h3>
                {hardware.storage.volumes.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-1.5 pr-2">Mount / Drive</th>
                          <th className="py-1.5 pr-2">FS</th>
                          <th className="py-1.5 pr-2 text-right">Total</th>
                          <th className="py-1.5 pr-2 text-right">Used</th>
                          <th className="py-1.5 text-right">Free</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                        {hardware.storage.volumes.map((v, idx) => (
                          <tr key={idx}>
                            <td className="py-2 pr-2 font-mono">{v.mount.value}</td>
                            <td className="py-2 pr-2 font-mono">{v.filesystem.value || '—'}</td>
                            <td className="py-2 pr-2 font-mono tabular-nums text-right">{formatBytes(v.totalBytes.value)}</td>
                            <td className="py-2 pr-2 font-mono tabular-nums text-right">{formatBytes(v.usedBytes.value)}</td>
                            <td className="py-2 font-mono tabular-nums text-right">{formatBytes(v.freeBytes.value)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">No logical volumes collected.</p>
                )}
              </div>
            </div>
          </section>

          {/* Graphics & Peripherals */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-5 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-200 dark:border-slate-800">
                Graphics Adapters ({hardware.graphics.length})
              </h2>
              {hardware.graphics.length > 0 ? (
                <div className="mt-2 divide-y divide-slate-200 dark:divide-slate-800">
                  {hardware.graphics.map((g, i) => (
                    <div key={i} className="py-3 space-y-1.5">
                      <FieldValue field={g.model} mono={false} />
                      <div className="text-xs text-slate-500 dark:text-slate-400 space-y-0.5">
                        <div>Manufacturer: {g.manufacturer.value || 'Unavailable'}</div>
                        <div>VRAM: {formatBytes(g.dedicatedMemoryBytes.value)}</div>
                        <div>Type: {g.isIntegrated.value ? 'Integrated (Inferred)' : 'Dedicated / Discrete'}</div>
                        <div>Driver: {g.driverVersion.value || 'Unavailable'} {g.driverDate.value ? `(${g.driverDate.value})` : ''}</div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  No graphics adapter exposed by the current hardware interface.
                </p>
              )}
            </section>

            <section className="lg:col-span-7 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Connected Hardware &amp; Peripherals ({filteredPeripherals.length})
                </h2>
                <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800/70 p-1 rounded-lg">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setPeripheralFilter(cat)}
                      className={`px-2.5 py-1 text-xs rounded-md capitalize transition-colors cursor-pointer whitespace-nowrap ${
                        peripheralFilter === cat
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {filteredPeripherals.length > 0 ? (
                <div className="mt-3 max-h-80 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {filteredPeripherals.map((p, i) => (
                    <div key={i} className="py-2 flex items-center justify-between gap-4 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {p.name.value}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 truncate">
                          {p.category.toUpperCase()} · {p.manufacturer.value || 'Vendor unavailable'} · {p.deviceId.value || ''}
                        </div>
                      </div>
                      <span className="font-mono text-slate-600 dark:text-slate-300 shrink-0">
                        {p.status.value || 'Present'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                  No devices reported in this category on the current host.
                </p>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
