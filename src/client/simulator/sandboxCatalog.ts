import type { DeviceKind } from './models.ts';

export type SandboxCategory = 'all' | 'endpoints' | 'network' | 'security' | 'servers' | 'infrastructure';

export type SandboxDeviceTemplate = {
  id: string;
  category: SandboxCategory;
  name: string;
  kind: DeviceKind;
  ports: number;
  description: string;
  defaultServices?: number[];
};

export const SANDBOX_CATEGORIES: Array<{ id: SandboxCategory; label: string }> = [
  { id: 'all', label: 'ALL' },
  { id: 'endpoints', label: 'ENDPOINTS' },
  { id: 'network', label: 'NETWORK' },
  { id: 'security', label: 'SECURITY' },
  { id: 'servers', label: 'SERVERS' },
  { id: 'infrastructure', label: 'INFRA' },
];

export const SANDBOX_DEVICES: SandboxDeviceTemplate[] = [
  { id: 'desktop', category: 'endpoints', name: 'Desktop', kind: 'computer', ports: 1, description: 'Wired user endpoint' },
  { id: 'laptop', category: 'endpoints', name: 'Laptop', kind: 'computer', ports: 2, description: 'Portable endpoint' },
  { id: 'mobile', category: 'endpoints', name: 'Mobile Device', kind: 'computer', ports: 1, description: 'Wireless client' },
  { id: 'admin', category: 'endpoints', name: 'Admin Workstation', kind: 'computer', ports: 2, description: 'Privileged endpoint' },
  { id: 'attacker', category: 'endpoints', name: 'Attacker Workstation', kind: 'attacker', ports: 2, description: 'Scenario traffic source' },

  { id: 'switch', category: 'network', name: 'Basic Switch', kind: 'switch', ports: 6, description: 'Layer 2 forwarding' },
  { id: 'managed-switch', category: 'network', name: 'Managed Switch', kind: 'switch', ports: 8, description: 'VLAN-aware switching' },
  { id: 'router', category: 'network', name: 'Router', kind: 'router', ports: 4, description: 'Layer 3 routing' },
  { id: 'firewall', category: 'network', name: 'Firewall', kind: 'firewall', ports: 4, description: 'Ordered traffic policy' },
  { id: 'access-point', category: 'network', name: 'Wireless AP', kind: 'accessPoint', ports: 3, description: 'Wireless access bridge' },
  { id: 'load-balancer', category: 'network', name: 'Load Balancer', kind: 'router', ports: 4, description: 'Service distribution' },

  { id: 'ids', category: 'security', name: 'IDS Sensor', kind: 'monitor', ports: 2, description: 'Detect suspicious traffic' },
  { id: 'ips', category: 'security', name: 'IPS', kind: 'firewall', ports: 2, description: 'Inspect and block traffic' },
  { id: 'vpn', category: 'security', name: 'VPN Gateway', kind: 'vpn', ports: 3, description: 'Terminate encrypted access' },
  { id: 'monitor', category: 'security', name: 'Network Monitor', kind: 'monitor', ports: 3, description: 'Flow and packet telemetry' },
  { id: 'log-server', category: 'security', name: 'Log Server', kind: 'server', ports: 2, description: 'Central event collection', defaultServices: [514] },

  { id: 'web-server', category: 'servers', name: 'Web Server', kind: 'server', ports: 2, description: 'HTTPS service', defaultServices: [443] },
  { id: 'app-server', category: 'servers', name: 'Application Server', kind: 'server', ports: 2, description: 'Application service', defaultServices: [443, 8080] },
  { id: 'database', category: 'servers', name: 'Database Server', kind: 'server', ports: 2, description: 'Database service', defaultServices: [5432] },
  { id: 'dns-server', category: 'servers', name: 'DNS Server', kind: 'server', ports: 2, description: 'Name resolution', defaultServices: [53] },
  { id: 'dhcp-server', category: 'servers', name: 'DHCP Server', kind: 'server', ports: 2, description: 'Address assignment', defaultServices: [67] },
  { id: 'file-server', category: 'servers', name: 'File Server', kind: 'server', ports: 2, description: 'Managed file access', defaultServices: [445] },
  { id: 'auth-server', category: 'servers', name: 'Authentication Server', kind: 'server', ports: 2, description: 'Identity service', defaultServices: [636] },

  { id: 'internet', category: 'infrastructure', name: 'Internet', kind: 'cloud', ports: 6, description: 'Untrusted external network' },
  { id: 'cloud', category: 'infrastructure', name: 'Cloud Network', kind: 'cloud', ports: 6, description: 'Routed cloud boundary' },
  { id: 'public-zone', category: 'infrastructure', name: 'Public Zone', kind: 'cloud', ports: 6, description: 'Internet-facing segment' },
  { id: 'private-zone', category: 'infrastructure', name: 'Private Zone', kind: 'cloud', ports: 6, description: 'Protected segment' },
  { id: 'dmz', category: 'infrastructure', name: 'DMZ', kind: 'cloud', ports: 6, description: 'Controlled public-service zone' },
];

export const sandboxDevicesFor = (category: SandboxCategory): SandboxDeviceTemplate[] =>
  category === 'all' ? SANDBOX_DEVICES : SANDBOX_DEVICES.filter((device) => device.category === category);
