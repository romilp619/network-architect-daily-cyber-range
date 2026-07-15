import { createDevice } from './levels.ts';
import type { FirewallRule, NetworkConnection, SecurityLabDefinition } from './models.ts';

const link = (id: string, fromPortId: string, toPortId: string, latencyMs = 3): NetworkConnection => ({
  id, fromPortId, toPortId, status: 'up', latencyMs, capacityMbps: 1000, cost: 25,
});

const rule = (
  id: string,
  order: number,
  source: string,
  destination: string,
  protocol: string,
  port: number | 'any',
  action: FirewallRule['action'],
): FirewallRule => ({ id, order, source, destination, protocol, port, action, enabled: true });

const firewallDevices = [
  createDevice('public-user', 'Public User', 'computer', 0.08, 0.2, 1, '198.51.100.10'),
  createDevice('internet', 'Internet Edge', 'cloud', 0.25, 0.38, 3, '198.51.100.254'),
  createDevice('internet-attacker', 'Attacker', 'attacker', 0.08, 0.72, 1, '198.51.100.66'),
  createDevice('perimeter-fw', 'Perimeter Firewall', 'firewall', 0.5, 0.5, 3, '198.51.100.1'),
  createDevice('web-server', 'Web Server', 'server', 0.78, 0.3, 2, '10.0.10.20'),
  createDevice('database-server', 'Database Server', 'server', 0.82, 0.72, 1, '10.0.20.20'),
];
firewallDevices[0]!.config.defaultGateway = '198.51.100.1';
firewallDevices[2]!.config.defaultGateway = '198.51.100.1';
firewallDevices[4]!.config.defaultGateway = '10.0.10.1';
firewallDevices[4]!.config.enabledServices = [443];
firewallDevices[5]!.config.defaultGateway = '10.0.20.1';
firewallDevices[5]!.config.enabledServices = [5432];
firewallDevices[3]!.ports[0]!.ipAddress = '198.51.100.1';
firewallDevices[3]!.ports[0]!.subnetMask = '255.255.255.0';
firewallDevices[3]!.ports[1]!.ipAddress = '10.0.10.1';
firewallDevices[3]!.ports[1]!.subnetMask = '255.255.255.0';
firewallDevices[3]!.ports[2]!.ipAddress = '10.0.20.1';
firewallDevices[3]!.ports[2]!.subnetMask = '255.255.255.0';

const segmentedDevices = [
  createDevice('zone-user', 'Internet User', 'computer', 0.07, 0.2, 1, '203.0.113.10'),
  createDevice('zone-attacker', 'Internet Attacker', 'attacker', 0.07, 0.76, 1, '203.0.113.66'),
  createDevice('zone-edge', 'Public Zone', 'cloud', 0.25, 0.48, 3, '203.0.113.254'),
  createDevice('zone-firewall', 'Zone Firewall', 'firewall', 0.5, 0.5, 3, '203.0.113.1'),
  createDevice('zone-app', 'Application Server', 'server', 0.75, 0.28, 2, '10.20.10.20'),
  createDevice('zone-db', 'Database Server', 'server', 0.83, 0.72, 1, '10.20.20.20'),
];
segmentedDevices[0]!.config.defaultGateway = '203.0.113.1';
segmentedDevices[1]!.config.defaultGateway = '203.0.113.1';
segmentedDevices[4]!.config.defaultGateway = '10.20.10.1';
segmentedDevices[4]!.config.enabledServices = [443];
segmentedDevices[5]!.config.defaultGateway = '10.20.20.1';
segmentedDevices[5]!.config.enabledServices = [5432];
segmentedDevices[3]!.ports[0]!.ipAddress = '203.0.113.1';
segmentedDevices[3]!.ports[1]!.ipAddress = '10.20.10.1';
segmentedDevices[3]!.ports[2]!.ipAddress = '10.20.20.1';
segmentedDevices[3]!.ports.forEach((port) => { port.subnetMask = '255.255.255.0'; });

const vpnDevices = [
  createDevice('remote-admin', 'Remote Administrator', 'computer', 0.08, 0.5, 1, '198.18.0.10'),
  createDevice('vpn-internet', 'Internet', 'cloud', 0.28, 0.5, 2, '198.18.0.254'),
  createDevice('vpn-gateway', 'VPN Gateway', 'vpn', 0.5, 0.5, 3, '198.18.0.1'),
  createDevice('admin-service', 'Admin Service', 'server', 0.82, 0.28, 1, '10.30.10.20'),
  createDevice('private-database', 'Private Database', 'server', 0.82, 0.72, 1, '10.30.20.20'),
];
vpnDevices[0]!.config.defaultGateway = '198.18.0.1';
vpnDevices[3]!.config.defaultGateway = '10.30.10.1';
vpnDevices[3]!.config.enabledServices = [22];
vpnDevices[4]!.config.defaultGateway = '10.30.20.1';
vpnDevices[4]!.config.enabledServices = [5432];
vpnDevices[2]!.ports[0]!.ipAddress = '198.18.0.1';
vpnDevices[2]!.ports[1]!.ipAddress = '10.30.10.1';
vpnDevices[2]!.ports[2]!.ipAddress = '10.30.20.1';
vpnDevices[2]!.ports.forEach((port) => { port.subnetMask = '255.255.255.0'; });

export const SECURITY_LABS: Record<string, SecurityLabDefinition> = {
  'medium-1': {
    id: 'medium-1', title: 'Firewall Foundations', concept: 'Ordered firewall rules', kind: 'firewall',
    lesson: 'A firewall evaluates rules from top to bottom. Specific business traffic belongs above a final deny rule.',
    devices: firewallDevices,
    connections: [
      link('user-internet', 'public-user:p1', 'internet:p1'),
      link('attacker-internet', 'internet-attacker:p1', 'internet:p2'),
      link('internet-fw', 'internet:p3', 'perimeter-fw:p1'),
      link('fw-web', 'perimeter-fw:p2', 'web-server:p1'),
      link('fw-db', 'perimeter-fw:p3', 'database-server:p1'),
      link('web-db', 'web-server:p2', 'database-server:p1', 2),
    ].slice(0, 5),
    policyDeviceId: 'perimeter-fw',
    policyOptions: [
      { id: 'https', label: 'Allow public HTTPS', detail: 'Public users → Web TCP/443', rule: rule('allow-public-https', 10, '198.51.100.10', '10.0.10.20', 'tcp', 443, 'allow') },
      { id: 'app-db', label: 'Allow web to database', detail: 'Web → DB TCP/5432', rule: rule('allow-web-db', 20, '10.0.10.20', '10.0.20.20', 'tcp', 5432, 'allow') },
      { id: 'deny-db', label: 'Block internet database', detail: 'Attacker → DB any service', rule: rule('block-public-db', 30, '198.51.100.66', '10.0.20.20', 'any', 'any', 'block') },
      { id: 'deny-rest', label: 'Final deny', detail: 'Block anything not explicitly allowed', rule: rule('block-rest', 100, 'any', 'any', 'any', 'any', 'block') },
      { id: 'allow-any', label: 'Allow any (unsafe)', detail: 'Permits all traffic and lowers security', rule: rule('allow-any', 1, 'any', 'any', 'any', 'any', 'allow') },
    ],
    objectives: ['Permit public HTTPS to the web server', 'Block direct database access', 'Permit web-to-database TCP/5432', 'Verify matched ordered rules'],
    hints: ['Place specific allow rules before a final deny.', 'An allow-any rule defeats rules below it.'],
    flowTests: [
      { id: 'public-web', label: 'Public HTTPS', sourceDeviceId: 'public-user', destinationDeviceId: 'web-server', protocol: 'tcp', destinationPort: 443, trafficClass: 'legitimate', expected: 'delivered' },
      { id: 'attacker-db', label: 'Direct database attack', sourceDeviceId: 'internet-attacker', destinationDeviceId: 'database-server', protocol: 'tcp', destinationPort: 5432, trafficClass: 'malicious', expected: 'blocked' },
      { id: 'web-db', label: 'Application database query', sourceDeviceId: 'web-server', destinationDeviceId: 'database-server', protocol: 'tcp', destinationPort: 5432, trafficClass: 'legitimate', expected: 'delivered' },
    ],
  },
  'medium-2': {
    id: 'medium-2', title: 'Protect the Database', concept: 'Security zones and least privilege', kind: 'segmentation',
    lesson: 'Public, application, and database zones reduce attack paths. Only the application service should cross into the data zone.',
    devices: segmentedDevices,
    connections: [
      link('zone-user-edge', 'zone-user:p1', 'zone-edge:p1'),
      link('zone-attacker-edge', 'zone-attacker:p1', 'zone-edge:p2'),
      link('zone-edge-fw', 'zone-edge:p3', 'zone-firewall:p1'),
      link('zone-fw-app', 'zone-firewall:p2', 'zone-app:p1'),
      link('zone-fw-db', 'zone-firewall:p3', 'zone-db:p1'),
    ],
    policyDeviceId: 'zone-firewall',
    policyOptions: [
      { id: 'zone-web', label: 'Public → App HTTPS', detail: 'Expose only the application HTTPS service', rule: rule('public-to-app', 10, '203.0.113.10', '10.20.10.20', 'tcp', 443, 'allow') },
      { id: 'zone-db', label: 'App → DB PostgreSQL', detail: 'Permit the application identity only', rule: rule('app-to-db', 20, '10.20.10.20', '10.20.20.20', 'tcp', 5432, 'allow') },
      { id: 'zone-block-db', label: 'Block public → DB', detail: 'Protect the database zone from direct access', rule: rule('block-public-data', 30, 'any', '10.20.20.20', 'any', 'any', 'block') },
      { id: 'zone-final', label: 'Final deny', detail: 'Close all unspecified zone crossings', rule: rule('zone-default-deny', 100, 'any', 'any', 'any', 'any', 'block') },
      { id: 'zone-any', label: 'Allow any (unsafe)', detail: 'Flattens all three security zones', rule: rule('zone-allow-any', 1, 'any', 'any', 'any', 'any', 'allow') },
    ],
    objectives: ['Expose only application HTTPS', 'Allow the app to query the database', 'Block direct internet-to-database traffic', 'Avoid allow-any policy'],
    hints: ['The database destination should have one trusted source.', 'A final deny documents the zone boundary.'],
    flowTests: [
      { id: 'zone-public-app', label: 'Public application request', sourceDeviceId: 'zone-user', destinationDeviceId: 'zone-app', protocol: 'tcp', destinationPort: 443, trafficClass: 'legitimate', expected: 'delivered' },
      { id: 'zone-attacker-db', label: 'Internet database attempt', sourceDeviceId: 'zone-attacker', destinationDeviceId: 'zone-db', protocol: 'tcp', destinationPort: 5432, trafficClass: 'malicious', expected: 'blocked' },
      { id: 'zone-app-db', label: 'Application query', sourceDeviceId: 'zone-app', destinationDeviceId: 'zone-db', protocol: 'tcp', destinationPort: 5432, trafficClass: 'legitimate', expected: 'delivered' },
    ],
  },
  'medium-3': {
    id: 'medium-3', title: 'VPN Access', concept: 'Authenticated least-privilege tunnel', kind: 'vpn',
    lesson: 'A VPN should authenticate a device, assign tunnel addressing, and permit only the administration service it needs.',
    devices: vpnDevices,
    connections: [
      link('remote-internet', 'remote-admin:p1', 'vpn-internet:p1'),
      link('internet-vpn', 'vpn-internet:p2', 'vpn-gateway:p1'),
      link('vpn-admin', 'vpn-gateway:p2', 'admin-service:p1'),
      link('vpn-database', 'vpn-gateway:p3', 'private-database:p1'),
    ],
    policyDeviceId: 'vpn-gateway',
    policyOptions: [
      { id: 'vpn-enable', label: 'Enable VPN termination', detail: 'Accept encrypted tunnel negotiation', vpnAction: 'enable' },
      { id: 'vpn-auth', label: 'Authenticate administrator', detail: 'Trust the remote admin identity', vpnAction: 'authenticate' },
      { id: 'vpn-address', label: 'Assign tunnel pool', detail: 'Reserve 10.99.0.0/24 for VPN clients', vpnAction: 'address' },
      { id: 'vpn-restrict', label: 'Restrict to admin SSH', detail: 'Permit only TCP/22 through the tunnel', vpnAction: 'restrict' },
    ],
    objectives: ['Enable encrypted VPN termination', 'Authenticate the remote administrator', 'Assign an internal tunnel pool', 'Permit SSH but block database access'],
    hints: ['Encryption without identity is not authorization.', 'A VPN should not grant unrestricted internal access.'],
    flowTests: [
      { id: 'vpn-admin-ssh', label: 'Authenticated SSH', sourceDeviceId: 'remote-admin', destinationDeviceId: 'admin-service', protocol: 'tcp', destinationPort: 22, trafficClass: 'legitimate', expected: 'delivered' },
      { id: 'vpn-admin-db', label: 'Unauthorized database reach', sourceDeviceId: 'remote-admin', destinationDeviceId: 'private-database', protocol: 'tcp', destinationPort: 5432, trafficClass: 'suspicious', expected: 'blocked' },
    ],
  },
};

export const securityLabById = (id: string): SecurityLabDefinition | undefined => SECURITY_LABS[id];
