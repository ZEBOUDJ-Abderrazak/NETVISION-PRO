# NETVISION PRO — Intelligent PC Diagnostics & Network Discovery Suite

NETVISION PRO is a full-stack PC diagnostic, hardware inventory, network configuration (`ipconfig /all` equivalent), Nmap discovery, connectivity diagnostics, real-time monitoring, and technical reporting platform.

## Architecture

- **Frontend (`src/`)**: React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons.
- **Backend (`backend/`, `server.ts`)**: Express + Node.js 22+ TypeScript runtime (`tsx`), built-in `node:sqlite` (`netvision.db`) for persistent scan history, device tracking, and diagnostic logs, plus `jsPDF` + `jspdf-autotable` for PDF report generation.
- **OS-Aware Collectors**:
  - **Windows (`win32`)**: PowerShell `Get-CimInstance` (CIM/WMI), `Get-NetAdapter`, `Get-NetIPConfiguration`, `Get-DnsClientServerAddress`, `Get-NetRoute`, `Get-NetNeighbor`, `Get-NetConnectionProfile`, `netsh wlan show interfaces`, `MSFT_PhysicalDisk`, `Get-PnpDevice`.
  - **Linux (`linux`)**: `/etc/os-release`, `/proc/cpuinfo`, `/proc/meminfo`, `/proc/net/dev`, `/proc/net/arp`, `/proc/net/route`, `/sys/class/dmi/id/*`, `lscpu`, `lsblk`, `ip`, `ss`, `df`, `os.networkInterfaces()`.
  - **macOS (`darwin`)**: `sw_vers`, `system_profiler`, `os.networkInterfaces()`.

## Honest Data & Transparency Guarantee

Every property returned by collectors uses a structured `DataField<T>` with explicit status:
- `collected` — Retrieved directly from OS/hardware/network interfaces.
- `inferred` — Derived from supporting evidence (with explanation shown).
- `unavailable` / `access_denied` / `unsupported` / `failed` / `not_scanned` — Reported honestly with the exact reason.

No mock devices, fake IP addresses, simulated Nmap outputs, or fabricated charts are ever generated.

## Dependencies

- Node.js **22.14+** (required for built-in `node:sqlite`)
- Optional: **Nmap** (`https://nmap.org/download.html`, with Npcap on Windows for raw/ARP/OS probes). When Nmap is absent, NETVISION PRO uses its native ICMP + ARP + Reverse DNS + TCP connect fallback engine.

## Windows Laptop Installation & Launch

1. Install **Node.js 22 LTS** or newer from `https://nodejs.org/`.
2. (Optional, recommended for full network discovery) Install **Nmap** from `https://nmap.org/download.html` with **Npcap** enabled.
3. Extract or clone this repository on your Windows laptop.
4. Run `install-windows.bat` to install packages and build the production bundle.
5. Run `start-windows.bat` (or `.\Start-NetVisionPro.ps1`) to start the local backend and open NETVISION PRO in desktop app mode.

## CLI Commands

```bash
npm install        # Install dependencies
npm run dev        # Start full-stack dev server on http://localhost:3000
npm run build      # Build production React bundle into dist/
npm run start      # Start server in production mode
npm run lint       # Run TypeScript type check (tsc --noEmit)
npm test           # Run 24-check automated unit & integration test suite
```
