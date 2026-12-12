import { useRef, useState } from 'react';
import { Download, ZoomIn, ZoomOut, RotateCcw, Info } from 'lucide-react';
import type { DiscoveredDevice, NetworkConfiguration } from '../types/netvision';
import { PageHeader } from '../components/PageHeader';
import { DeviceDetailPanel } from './DiscoveryPages';

export function TopologyPage({
  network,
  devices,
  scanning,
  onRefresh,
  onScanSingleDevice,
}: {
  network: NetworkConfiguration | null;
  devices: DiscoveredDevice[];
  scanning: boolean;
  onRefresh: () => void;
  onScanSingleDevice: (ip: string) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragOrigin, setDragOrigin] = useState({ x: 0, y: 0 });
  const [selected, setSelected] = useState<DiscoveredDevice | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const gatewayIp = network?.primaryGateway.value || 'Gateway Unknown';
  const subnet = network?.primarySubnetCidr.value || network?.primaryLocalIp.value || 'Local Subnet';
  const internetUp = network?.connectivity.internetReachable.value === true;

  const handleMouseDown = (e: React.MouseEvent) => {
    setDragging(true);
    setDragOrigin({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragging) return;
    setPan({ x: e.clientX - dragOrigin.x, y: e.clientY - dragOrigin.y });
  };

  const handleMouseUp = () => setDragging(false);

  const handleExportImage = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svgRef.current);
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `netvision_topology_${new Date().toISOString().replace(/[:.]/g, '-')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cols = Math.max(1, Math.min(5, devices.length || 1));
  const width = 960;
  const rows = Math.ceil(Math.max(1, devices.length) / cols);
  const height = 400 + rows * 95;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Network Topology Visualization"
        subtitle={`Logical hierarchy for ${subnet} (${devices.length} discovered device(s))`}
        onRefresh={onRefresh}
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer"
              title="Reset View"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleExportImage}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Topology SVG</span>
            </button>
          </div>
        }
      />

      <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
        <Info className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
        <span>
          <strong>Inferred Logical Visualization:</strong> Relationships shown below are inferred from L3 routing, gateway, and subnet discovery data rather than verified physical switch-port LLDP/CDP cabling. Click any discovered node to inspect its details.
        </span>
      </div>

      <div
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden select-none cursor-grab active:cursor-grabbing"
        style={{ height: '580px' }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full"
        >
          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            {/* Internet Node */}
            <line x1={width / 2} y1={74} x2={width / 2} y2={130} stroke="#334155" strokeWidth="2" strokeDasharray={internetUp ? undefined : '4 4'} />
            <rect x={width / 2 - 110} y={24} width={220} height={50} rx={8} fill="#0F172A" stroke={internetUp ? '#38BDF8' : '#64748B'} strokeWidth="1.5" />
            <text x={width / 2} y={47} textAnchor="middle" fill="#F8FAFC" fontSize="13" fontWeight="600">
              INTERNET
            </text>
            <text x={width / 2} y={64} textAnchor="middle" fill={internetUp ? '#38BDF8' : '#94A3B8'} fontSize="10" fontFamily="monospace">
              {network?.publicNetwork.ipv4.value ? `Public ${network.publicNetwork.ipv4.value}` : internetUp ? 'Reachable' : 'Unavailable / Offline'}
            </text>

            {/* Router / Gateway Node */}
            <line x1={width / 2} y1={186} x2={width / 2} y2={240} stroke="#334155" strokeWidth="2" />
            <rect x={width / 2 - 125} y={130} width={250} height={56} rx={8} fill="#0F172A" stroke="#0EA5E9" strokeWidth="1.5" />
            <text x={width / 2} y={154} textAnchor="middle" fill="#F8FAFC" fontSize="12.5" fontWeight="600">
              ROUTER / DEFAULT GATEWAY
            </text>
            <text x={width / 2} y={172} textAnchor="middle" fill="#94A3B8" fontSize="11" fontFamily="monospace">
              {gatewayIp}
            </text>

            {/* Local Network Subnet Bar */}
            <rect x={width / 2 - 160} y={240} width={320} height={44} rx={8} fill="#1E293B" stroke="#475569" strokeWidth="1.2" />
            <text x={width / 2} y={260} textAnchor="middle" fill="#E2E8F0" fontSize="12" fontWeight="600">
              LOCAL NETWORK SUBNET
            </text>
            <text x={width / 2} y={275} textAnchor="middle" fill="#38BDF8" fontSize="11" fontFamily="monospace">
              {subnet} · {network?.activeAdapterName.value || 'Adapter'}
            </text>

            {/* Discovered Devices */}
            {devices.length > 0 ? (
              devices.map((dev, i) => {
                const col = i % cols;
                const row = Math.floor(i / cols);
                const cellW = (width - 80) / cols;
                const cx = 40 + col * cellW + cellW / 2;
                const cy = 355 + row * 95;
                const isLocalHost = dev.ipAddress === network?.primaryLocalIp.value;

                return (
                  <g
                    key={dev.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelected(dev);
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <line x1={width / 2} y1={284} x2={cx} y2={cy - 28} stroke="#1E293B" strokeWidth="1.2" />
                    <rect
                      x={cx - 82}
                      y={cy - 28}
                      width={164}
                      height={62}
                      rx={8}
                      fill="#0F172A"
                      stroke={isLocalHost ? '#10B981' : dev.status === 'online' ? '#38BDF8' : '#475569'}
                      strokeWidth={isLocalHost ? '2' : '1.2'}
                    />
                    <text x={cx} y={cy - 6} textAnchor="middle" fill="#F8FAFC" fontSize="11.5" fontFamily="monospace" fontWeight="600">
                      {dev.ipAddress}
                    </text>
                    <text x={cx} y={cy + 10} textAnchor="middle" fill="#94A3B8" fontSize="10">
                      {dev.deviceType}{isLocalHost ? ' (This PC)' : ''}
                    </text>
                    <text x={cx} y={cy + 24} textAnchor="middle" fill="#64748B" fontSize="9.5">
                      {(dev.hostname.value || dev.vendor.value || `${dev.openPorts.length} open ports`).slice(0, 24)}
                    </text>
                  </g>
                );
              })
            ) : (
              <text x={width / 2} y={365} textAnchor="middle" fill="#94A3B8" fontSize="12">
                No discovered peer devices yet — run a scan in Network Discovery to populate topology nodes.
              </text>
            )}
          </g>
        </svg>
      </div>

      {selected && (
        <DeviceDetailPanel
          device={selected}
          scanning={scanning}
          onClose={() => setSelected(null)}
          onRescan={() => onScanSingleDevice(selected.ipAddress)}
        />
      )}
    </div>
  );
}
