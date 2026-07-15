# Network Architect: Daily Cyber Range

Build, break, diagnose, and defend interactive networks directly inside Reddit.

[Play the Reddit demo](https://www.reddit.com/r/r0m1l_dev/?playtest=r0m1l)

## Overview

Network Architect is a browser-based cybersecurity and networking game built on Reddit Devvit Web. Instead of answering multiple-choice questions, players construct real network paths, configure devices, send packets, trigger failures, inspect evidence, and restore service.

The simulation is educational rather than exploit-focused. It models believable networking behavior without exposing real attack payloads or dangerous commands.

## Gameplay

Each lab follows a practical loop:

1. Build a topology by placing devices and connecting numbered ports.
2. Configure addressing, VLANs, routes, and security controls.
3. Test the design with ICMP, TCP, or UDP traffic.
4. Observe animated packet paths, drops, latency, and alerts.
5. Diagnose failures with ping, traceroute, logs, and packet inspection.
6. Repair the network and verify that service is restored.

## Features

- Interactive campaign labs covering topology, redundancy, mesh routing, IPv4, VLANs, and gateways
- Drag-and-drop devices with movable placement and visible cable anchors
- Deterministic packet routing with delivered, dropped, blocked, and rerouted outcomes
- Switch, router, firewall, VPN, DNS, DHCP, server, endpoint, and cloud device types
- Device configuration panels for IP addresses, subnet masks, gateways, VLANs, routes, and services
- Troubleshooting tools including ping, traceroute, packet timeline, inspector, alerts, and event history
- Failure simulation for devices and links, including redundant-path recovery
- Free-build sandbox for designing and testing custom networks
- Multi-dimensional scoring for security, availability, resilience, cost, and response quality

## Built With

- Reddit Devvit Web
- TypeScript
- React
- Phaser
- Vite
- HTML and CSS
- Node.js 22+

## Project Structure

```text
src/client/   WebView UI, Phaser scenes, game state, and simulation
src/server/   Devvit server routes and Reddit integration
test/         Routing, firewall, scoring, progression, and regression tests
public/       Static WebView assets
tools/        Development and verification utilities
```

## Run Locally

Requirements: Node.js 22.2 or newer, npm, and an authenticated Devvit CLI session.

```bash
npm install
npm run type-check
npm run lint
npm test
npm run build
npm run dev
```

`npm run dev` starts a Devvit playtest and prints the Reddit preview URL.

## Design Goals

- Teach cybersecurity concepts through consequences, not lectures
- Keep every visible control connected to the simulation
- Reward secure solutions that preserve legitimate availability
- Stay readable and responsive inside Reddit's desktop and mobile surfaces
- Use original code-rendered graphics and avoid copyrighted course assets

## Roadmap

- Expand the campaign with wireless, DNS/DHCP, monitoring, cloud, and incident-response labs
- Add daily seeded challenges and community score goals
- Improve mobile editing and touch-first cable controls
- Add more sandbox failures, traffic generators, and defensive scenarios

## License

See [LICENSE](LICENSE).
