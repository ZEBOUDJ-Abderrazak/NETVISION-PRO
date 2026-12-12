# NETVISION PRO — Intelligent PC Diagnostics & Network Discovery Suite

NETVISION PRO is a full-stack Windows desktop application for PC diagnostics, hardware inventory, complete network configuration (`ipconfig /all` equivalent), Nmap discovery, connectivity diagnostics, real-time monitoring, and technical reporting.

## Architecture

- **Desktop Runtime (`electron/main.cjs`)**: Native Electron desktop application (`electron` + `electron-builder`) with embedded Express backend on `127.0.0.1` and persistent local SQLite database.
- **Frontend (`src/`)**: React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons.
- **Backend (`backend/`, `server.ts`)**: Express + Node.js (`18.19+` or `22+`), SQLite persistence (`node:sqlite` on Node 22.5+ with automatic `sql.js` fallback on Node 18–21, stored in `netvision.db`), plus `jsPDF` + `jspdf-autotable` for PDF report generation.
- **OS-Aware Collectors**:
  - **Windows (`win32`)**: PowerShell `Get-CimInstance` (CIM/WMI), `Get-NetAdapter`, `Get-NetIPConfiguration`, `Get-DnsClientServerAddress`, `Get-NetRoute`, `Get-NetNeighbor`, `Get-NetConnectionProfile`, locale-independent `netsh wlan show interfaces`, `MSFT_PhysicalDisk`, `Get-PnpDevice`.
  - **Linux (`linux`)**: `/etc/os-release`, `/proc/cpuinfo`, `/proc/meminfo`, `/proc/net/dev`, `/proc/net/arp`, `/proc/net/route`, `/sys/class/dmi/id/*`, `lscpu`, `lsblk`, `ip`, `ss`, `df`, `os.networkInterfaces()`.
  - **macOS (`darwin`)**: `sw_vers`, `system_profiler`, `os.networkInterfaces()`.

## Honest Data & Transparency Guarantee

Every property returned by collectors uses a structured `DataField<T>` with explicit status:
- `collected` — Retrieved directly from OS/hardware/network interfaces.
- `inferred` — Derived from supporting evidence (with explanation shown).
- `unavailable` / `access_denied` / `unsupported` / `failed` / `not_scanned` — Reported honestly with the exact reason.

No mock devices, fake IP addresses, simulated Nmap outputs, or fabricated charts are ever generated.

## Dependencies

- Node.js **18.19+** or **22 LTS** (`https://nodejs.org/`)
- Optional: **Nmap** (`https://nmap.org/download.html`, with Npcap on Windows for raw/ARP/OS probes). When Nmap is absent, NETVISION PRO uses its native ICMP + ARP + Reverse DNS + TCP connect fallback engine.

## Windows Laptop Installation & Launch

1. Install **Node.js 18.19+** or **22 LTS** from `https://nodejs.org/`.
2. (Optional, recommended for full network discovery) Install **Nmap** from `https://nmap.org/download.html` with **Npcap** enabled.
3. Run `install-windows.bat` to install dependencies, build frontend & backend bundles, and run the 24-check verification suite.
4. Run `start-windows.bat` to launch the **NETVISION PRO** Electron desktop application, or run `npm run dist:win` to generate the Windows NSIS installer and portable `.exe` inside `release/`.

## CLI Commands

```bash
npm install        # Install dependencies
npm run dev        # Start full-stack dev server on http://localhost:3000
npm run build      # Build production React bundle into dist/
npm run build:all  # Build frontend (dist/) and bundled backend (dist-server/server.cjs)
npm run desktop    # Build and launch NETVISION PRO Electron desktop application
npm run dist:win   # Package Windows NSIS installer & portable executable into release/
npm run lint       # Run TypeScript type check (tsc --noEmit)
npm test           # Run 24-check automated real-system verification suite
```
