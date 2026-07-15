import type {
  DeviceCapabilities,
  DeviceConfig,
  DeviceKind,
  NetworkDevice,
  NetworkPacket,
  SimulatorLevelDefinition,
} from './models.ts';

const capabilities = (kind: DeviceKind): DeviceCapabilities => ({
  forwarding: ['switch', 'router', 'firewall', 'vpn', 'cloud', 'monitor', 'accessPoint'].includes(kind),
  routing: ['router', 'firewall', 'vpn', 'cloud'].includes(kind),
  switching: kind === 'switch' || kind === 'accessPoint',
  filtering: kind === 'firewall',
  monitoring: kind === 'monitor',
  vpnTermination: kind === 'vpn',
  wirelessAccess: kind === 'accessPoint',
  endpoint: ['computer', 'server', 'attacker'].includes(kind),
});

const defaultConfig = (ipAddress: string, accessVlan = 10): DeviceConfig => ({
  ipAddress,
  subnetMask: '255.255.255.0',
  defaultGateway: '',
  accessVlan,
  routes: [],
  firewallRules: [],
  defaultFirewallAction: 'allow',
  monitoringEnabled: true,
});

export const createDevice = (
  id: string,
  name: string,
  kind: DeviceKind,
  x: number,
  y: number,
  portCount: number,
  ipAddress: string,
): NetworkDevice => ({
  id,
  name,
  kind,
  status: 'online',
  x,
  y,
  capabilities: capabilities(kind),
  config: defaultConfig(ipAddress),
  ports: Array.from({ length: portCount }, (_, index) => ({
    id: `${id}:p${index + 1}`,
    deviceId: id,
    name: `Port ${index + 1}`,
    enabled: true,
    vlan: 10,
  })),
});

const starPacket: NetworkPacket = {
  id: 'star-message',
  sourceDeviceId: 'computer-a',
  destinationDeviceId: 'computer-b',
  sourceIp: '10.0.10.11',
  destinationIp: '10.0.10.12',
  protocol: 'icmp',
  destinationPort: 0,
  vlan: 10,
  trafficClass: 'legitimate',
  label: 'A → B',
};

export const STAR_TOPOLOGY_LEVEL: SimulatorLevelDefinition = {
  id: 'central-connection',
  title: 'The Central Connection',
  subtitle: 'Star Topology · Guided Learning',
  lesson: 'A switch is the center of a star. It simplifies communication, but one unprotected switch is a single point of failure.',
  devices: [
    createDevice('computer-a', 'Computer A', 'computer', 0.16, 0.24, 1, '10.0.10.11'),
    createDevice('computer-b', 'Computer B', 'computer', 0.84, 0.24, 1, '10.0.10.12'),
    createDevice('computer-c', 'Computer C', 'computer', 0.16, 0.76, 1, '10.0.10.13'),
    createDevice('computer-d', 'Computer D', 'computer', 0.84, 0.76, 1, '10.0.10.14'),
    createDevice('central-switch', 'Core Switch', 'switch', 0.5, 0.5, 4, ''),
  ],
  rackDeviceIds: ['central-switch'],
  requiredConnections: [
    ['computer-a:p1', 'central-switch:p1'],
    ['computer-b:p1', 'central-switch:p2'],
    ['computer-c:p1', 'central-switch:p3'],
    ['computer-d:p1', 'central-switch:p4'],
  ],
  testPacket: starPacket,
  failure: {
    id: 'switch-power-loss',
    title: 'Central switch power loss',
    deviceId: 'central-switch',
    message: 'The core switch overheated and stopped forwarding every connected host.',
  },
  objectives: [
    { id: 'place', label: 'Place the switch', completed: false },
    { id: 'cable', label: 'Connect all four computers', completed: false },
    { id: 'test', label: 'Deliver A → B', completed: false },
    { id: 'diagnose', label: 'Diagnose the outage', completed: false },
    { id: 'recover', label: 'Restore connectivity', completed: false },
  ],
  hints: [
    'Drag the switch from the rack into the highlighted center zone.',
    'Drag from a blue computer port to one numbered switch port.',
    'A failed first hop affects every host in a star topology.',
  ],
};

export const MESH_TOPOLOGY_LEVEL: SimulatorLevelDefinition = {
  id: 'no-single-way-out',
  title: 'No Single Way Out',
  subtitle: 'Mesh Topology · Resilience Lab',
  lesson: 'A mesh adds alternate paths. Link cost increases, but traffic can reroute around a failed connection.',
  devices: [
    createDevice('mesh-a', 'Node A', 'router', 0.2, 0.25, 3, '10.20.0.1'),
    createDevice('mesh-b', 'Node B', 'router', 0.8, 0.25, 3, '10.20.0.2'),
    createDevice('mesh-c', 'Node C', 'router', 0.2, 0.75, 3, '10.20.0.3'),
    createDevice('mesh-d', 'Node D', 'router', 0.8, 0.75, 3, '10.20.0.4'),
  ],
  rackDeviceIds: [],
  requiredConnections: [['mesh-a:p1', 'mesh-b:p1'], ['mesh-a:p2', 'mesh-c:p1'], ['mesh-c:p2', 'mesh-d:p1'], ['mesh-d:p2', 'mesh-b:p2']],
  testPacket: {
    ...starPacket, id: 'mesh-message', sourceDeviceId: 'mesh-a', destinationDeviceId: 'mesh-d',
    sourceIp: '10.20.0.1', destinationIp: '10.20.0.4', label: 'A → D',
  },
  failure: { id: 'mesh-link-loss', title: 'Primary link failure', deviceId: '', message: 'The shortest link failed while traffic was active.' },
  objectives: [
    { id: 'mesh', label: 'Build an alternate path', completed: false },
    { id: 'baseline', label: 'Record the shortest path', completed: false },
    { id: 'reroute', label: 'Survive one failed link', completed: false },
  ],
  hints: ['Every node does not need every possible cable.', 'Two independent paths are enough to demonstrate rerouting.'],
};

export const CLOUD_CONNECTIVITY_LEVEL: SimulatorLevelDefinition = {
  id: 'cloud-connectivity',
  title: 'Cloud Boundary Under Fire',
  subtitle: 'Virtualization + Cloud · Incident Lab',
  lesson: 'Private routing, least-privilege firewall rules, VPN identity, and observable traffic protect cloud workloads without blocking users.',
  devices: [
    createDevice('admin', 'Admin Workstation', 'computer', 0.08, 0.35, 1, '10.30.10.20'),
    createDevice('attacker', 'Attacker', 'attacker', 0.08, 0.72, 1, '198.51.100.50'),
    createDevice('vpn', 'VPN Gateway', 'vpn', 0.25, 0.35, 3, '10.30.10.1'),
    createDevice('cloud-router', 'Cloud Router', 'router', 0.4, 0.5, 4, '10.40.0.1'),
    createDevice('cloud-firewall', 'Cloud Firewall', 'firewall', 0.55, 0.5, 4, '10.40.0.2'),
    createDevice('monitor', 'Network Monitor', 'monitor', 0.7, 0.25, 2, '10.40.0.30'),
    createDevice('app', 'Application Server', 'server', 0.82, 0.42, 2, '10.40.10.10'),
    createDevice('database', 'Database Server', 'server', 0.82, 0.7, 2, '10.40.20.10'),
  ],
  rackDeviceIds: ['vpn', 'cloud-router', 'cloud-firewall', 'monitor'],
  requiredConnections: [
    ['admin:p1', 'vpn:p1'], ['vpn:p2', 'cloud-router:p1'], ['cloud-router:p2', 'cloud-firewall:p1'],
    ['cloud-firewall:p2', 'app:p1'], ['app:p2', 'database:p1'], ['cloud-firewall:p3', 'monitor:p1'],
  ],
  testPacket: {
    id: 'cloud-user', sourceDeviceId: 'admin', destinationDeviceId: 'app', sourceIp: '10.30.10.20',
    destinationIp: '10.40.10.10', protocol: 'tcp', destinationPort: 443, vlan: 10,
    trafficClass: 'legitimate', label: 'HTTPS USER',
  },
  failure: { id: 'cloud-ddos', title: 'DDoS traffic surge', deviceId: 'app', message: 'Distributed traffic is exhausting the application service.' },
  objectives: [
    { id: 'zones', label: 'Build trusted and untrusted paths', completed: false },
    { id: 'vpn', label: 'Configure authenticated VPN access', completed: false },
    { id: 'database', label: 'Expose database only to the app', completed: false },
    { id: 'monitor', label: 'Generate useful alerts', completed: false },
    { id: 'ddos', label: 'Rate-limit attack without blocking users', completed: false },
  ],
  hints: ['The database should never receive a direct internet path.', 'Apply DDoS controls before traffic reaches the application.'],
};

export const SIMULATOR_LEVELS = [STAR_TOPOLOGY_LEVEL, MESH_TOPOLOGY_LEVEL, CLOUD_CONNECTIVITY_LEVEL] as const;
