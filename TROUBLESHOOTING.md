# NETVISION PRO — Troubleshooting Guide

## 1. Nmap Not Detected on Windows
- **Symptom**: Discovery page displays `Nmap Executable Not Detected` and runs using the native fallback engine.
- **Resolution**:
  1. Download the official Windows installer from `https://nmap.org/download.html`.
  2. Install Nmap with **Npcap** checked and **Add Nmap to PATH** enabled.
  3. Click **Retry Nmap Detection** on the Network Discovery page.

## 2. OS Detection (`-O`) or SYN Scan Fails on Windows
- **Symptom**: Nmap returns `requires root/administrator privileges` or OS fingerprint is `Not available`.
- **Resolution**:
  - Standard user mode supports Host Discovery (`-sn`), Fast Port Inventory (`-F`), and Service Version Detection (`-sV`).
  - To enable Nmap OS Fingerprinting (`-O`), launch NETVISION PRO as **Administrator** and confirm Npcap is installed.

## 3. CPU Temperature or Serial Number Shows `Unsupported` / `Access denied`
- **Reason**:
  - On Windows, `MSAcpi_ThermalZoneTemperature` requires OEM ACPI thermal zone firmware exposure and, on some systems, Administrator elevation. Many laptops restrict ACPI thermal zone access to OEM utilities.
  - Inside Linux containers or virtual machines, `/sys/class/dmi/id/*` and `/sys/class/thermal` may be restricted or absent.

## 4. Public IP Shows `Not available`
- **Reason**: Public IPv4/IPv6 detection queries `https://api.ipify.org`. If the host is offline, behind a strict corporate proxy, or Public IP Detection is disabled in **Settings**, NETVISION PRO leaves local LAN configuration intact and marks Public IP as unavailable.

## 5. Native Fallback Discovery Limitations
- Without Nmap, native fallback sweeps up to 256 hosts per scan using ICMP Echo (`ping`), the OS ARP neighbor cache, Reverse DNS, and TCP connect probing on 15 common service ports. OS fingerprinting and MAC vendor OUI lookup require Nmap.

## 6. Database Storage Location
- When running via CLI (`npm run dev` / `npm start`), scan and diagnostic history is stored in `netvision.db` in the project directory.
- When running the packaged Windows desktop application (`NETVISION PRO.exe`), `netvision.db` is stored in `%APPDATA%\NETVISION PRO\netvision.db` so standard user permissions work without requiring write access to `Program Files`.
