import type { DeviceKind, DeviceStatus, NetworkDevice } from './models.ts';

export type DeviceArchetype =
  | 'desktop'
  | 'laptop'
  | 'mobile'
  | 'admin'
  | 'attacker'
  | 'switch'
  | 'managed-switch'
  | 'router'
  | 'wireless-ap'
  | 'load-balancer'
  | 'firewall'
  | 'vpn'
  | 'ids'
  | 'ips'
  | 'monitor'
  | 'web-server'
  | 'app-server'
  | 'database'
  | 'dns-server'
  | 'dhcp-server'
  | 'auth-server'
  | 'server'
  | 'internet'
  | 'cloud'
  | 'zone';

export type DevicePresentation = {
  archetype: DeviceArchetype;
  shortLabel: string;
  description: string;
  width: number;
  height: number;
};

export type PortOffset = { x: number; y: number };

const includesAny = (value: string, needles: string[]): boolean => needles.some((needle) => value.includes(needle));

export const deviceArchetype = (device: Pick<NetworkDevice, 'id' | 'name' | 'kind'>): DeviceArchetype => {
  const value = `${device.id} ${device.name}`.toLowerCase();
  if (includesAny(value, ['attacker', 'malicious'])) return 'attacker';
  if (includesAny(value, ['managed switch', 'vlan switch'])) return 'managed-switch';
  if (includesAny(value, ['load balancer'])) return 'load-balancer';
  if (includesAny(value, ['wireless', 'access point'])) return 'wireless-ap';
  if (includesAny(value, ['firewall'])) return 'firewall';
  if (includesAny(value, ['vpn'])) return 'vpn';
  if (includesAny(value, ['ids', 'intrusion detection'])) return 'ids';
  if (includesAny(value, ['ips', 'intrusion prevention'])) return 'ips';
  if (includesAny(value, ['monitor', 'siem'])) return 'monitor';
  if (includesAny(value, ['database', ' db '])) return 'database';
  if (includesAny(value, ['dns'])) return 'dns-server';
  if (includesAny(value, ['dhcp'])) return 'dhcp-server';
  if (includesAny(value, ['authentication', 'auth server'])) return 'auth-server';
  if (includesAny(value, ['web server', 'web-server'])) return 'web-server';
  if (includesAny(value, ['application server', 'app server'])) return 'app-server';
  if (includesAny(value, ['admin workstation'])) return 'admin';
  if (includesAny(value, ['mobile'])) return 'mobile';
  if (includesAny(value, ['laptop'])) return 'laptop';
  if (includesAny(value, ['internet'])) return 'internet';
  if (includesAny(value, ['cloud zone', 'dmz', 'public zone', 'private zone'])) return 'zone';
  if (device.kind === 'cloud') return 'cloud';
  if (device.kind === 'switch') return 'switch';
  if (device.kind === 'router') return 'router';
  if (device.kind === 'firewall') return 'firewall';
  if (device.kind === 'vpn') return 'vpn';
  if (device.kind === 'monitor') return 'monitor';
  if (device.kind === 'accessPoint') return 'wireless-ap';
  if (device.kind === 'server') return 'server';
  return 'desktop';
};

const descriptions: Record<DeviceArchetype, [string, string, number, number]> = {
  desktop: ['PC', 'Wired endpoint', 72, 54],
  laptop: ['LAPTOP', 'Portable endpoint', 76, 50],
  mobile: ['MOBILE', 'Wireless endpoint', 42, 66],
  admin: ['ADMIN', 'Privileged workstation', 76, 54],
  attacker: ['THREAT', 'Malicious traffic source', 68, 62],
  switch: ['SWITCH', 'Layer 2 forwarding', 112, 52],
  'managed-switch': ['L2+', 'VLAN-aware switching', 112, 52],
  router: ['RTR', 'Layer 3 routing', 84, 58],
  'wireless-ap': ['AP', 'Wireless access bridge', 78, 60],
  'load-balancer': ['LB', 'Service distribution', 94, 56],
  firewall: ['FW', 'Ordered traffic filtering', 84, 66],
  vpn: ['VPN', 'Encrypted tunnel gateway', 82, 66],
  ids: ['IDS', 'Detect suspicious traffic', 80, 64],
  ips: ['IPS', 'Detect and prevent traffic', 80, 64],
  monitor: ['NMS', 'Network telemetry', 84, 62],
  'web-server': ['WEB', 'HTTPS service', 66, 72],
  'app-server': ['APP', 'Application service', 66, 72],
  database: ['DB', 'Database service', 66, 72],
  'dns-server': ['DNS', 'Name resolution', 66, 72],
  'dhcp-server': ['DHCP', 'Address assignment', 66, 72],
  'auth-server': ['AUTH', 'Identity service', 66, 72],
  server: ['SRV', 'Network service', 66, 72],
  internet: ['WAN', 'Untrusted external network', 86, 58],
  cloud: ['CLOUD', 'Cloud network boundary', 90, 58],
  zone: ['ZONE', 'Logical trust boundary', 150, 96],
};

export const devicePresentation = (device: Pick<NetworkDevice, 'id' | 'name' | 'kind'>): DevicePresentation => {
  const archetype = deviceArchetype(device);
  const [shortLabel, description, width, height] = descriptions[archetype];
  return { archetype, shortLabel, description, width, height };
};

export const statusLabel = (status: DeviceStatus): string => status === 'degraded' ? 'WARNING' : status.toUpperCase();

export const portOffsets = (
  device: Pick<NetworkDevice, 'id' | 'name' | 'kind' | 'ports'>,
): PortOffset[] => {
  const profile = devicePresentation(device);
  const count = device.ports.length;
  if (count <= 0) return [];
  if (count === 1) return [{ x: profile.width / 2 + 8, y: 0 }];

  if (['switch', 'managed-switch'].includes(profile.archetype)) {
    const columns = Math.ceil(count / 2);
    return Array.from({ length: count }, (_, index) => {
      const row = index < columns ? -1 : 1;
      const column = index % columns;
      const spacing = Math.min(22, (profile.width - 18) / Math.max(1, columns - 1));
      return { x: (column - (columns - 1) / 2) * spacing, y: row * (profile.height / 2 + 8) };
    });
  }

  if (profile.archetype === 'firewall' && count >= 3) {
    const roles = [{ x: -profile.width / 2 - 8, y: 0 }, { x: profile.width / 2 + 8, y: 0 }, { x: 0, y: profile.height / 2 + 8 }, { x: 0, y: -profile.height / 2 - 8 }];
    return Array.from({ length: count }, (_, index) => roles[index] ?? { x: 0, y: profile.height / 2 + 8 });
  }

  if (['router', 'vpn', 'load-balancer'].includes(profile.archetype)) {
    return Array.from({ length: count }, (_, index) => {
      const left = index % 2 === 0;
      const row = Math.floor(index / 2);
      const rows = Math.ceil(count / 2);
      return { x: (left ? -1 : 1) * (profile.width / 2 + 8), y: (row - (rows - 1) / 2) * 22 };
    });
  }

  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + (Math.PI * 2 * index) / count;
    return { x: Math.cos(angle) * (profile.width / 2 + 8), y: Math.sin(angle) * (profile.height / 2 + 8) };
  });
};

export const deviceKindForArchetype = (archetype: DeviceArchetype): DeviceKind => {
  if (['desktop', 'laptop', 'mobile', 'admin'].includes(archetype)) return 'computer';
  if (archetype === 'attacker') return 'attacker';
  if (['switch', 'managed-switch'].includes(archetype)) return 'switch';
  if (['router', 'load-balancer'].includes(archetype)) return 'router';
  if (['firewall', 'ips'].includes(archetype)) return 'firewall';
  if (archetype === 'vpn') return 'vpn';
  if (['ids', 'monitor'].includes(archetype)) return 'monitor';
  if (archetype === 'wireless-ap') return 'accessPoint';
  if (['internet', 'cloud', 'zone'].includes(archetype)) return 'cloud';
  return 'server';
};
