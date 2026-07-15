import { createDevice } from './levels.ts';
import type { ConceptLabDefinition, NetworkConnection } from './models.ts';

const link = (id: string, fromPortId: string, toPortId: string, latencyMs = 2): NetworkConnection => ({
  id,
  fromPortId,
  toPortId,
  status: 'up',
  latencyMs,
  capacityMbps: 1000,
  cost: 25,
});

const backupDevices = [
  createDevice('backup-a', 'Computer A', 'computer', 0.12, 0.5, 2, '10.10.0.11'),
  createDevice('primary-switch', 'Primary Switch', 'switch', 0.43, 0.32, 2, ''),
  createDevice('backup-switch', 'Backup Switch', 'switch', 0.43, 0.7, 2, ''),
  createDevice('backup-b', 'Computer B', 'computer', 0.82, 0.5, 2, '10.10.0.12'),
];

const meshDevices = [
  createDevice('mesh-a', 'Node A', 'router', 0.2, 0.22, 3, '10.20.0.1'),
  createDevice('mesh-b', 'Node B', 'router', 0.78, 0.22, 3, '10.20.0.2'),
  createDevice('mesh-c', 'Node C', 'router', 0.2, 0.76, 3, '10.20.0.3'),
  createDevice('mesh-d', 'Node D', 'router', 0.78, 0.76, 3, '10.20.0.4'),
];

const subnetDevices = [
  createDevice('subnet-a', 'Computer A', 'computer', 0.14, 0.28, 1, '192.168.10.10'),
  createDevice('subnet-b', 'Computer B', 'computer', 0.78, 0.28, 1, '192.168.20.12'),
  createDevice('subnet-c', 'Computer C', 'computer', 0.14, 0.74, 1, '192.168.10.10'),
  createDevice('subnet-switch', 'Access Switch', 'switch', 0.48, 0.5, 4, ''),
];

const vlanDevices = [
  createDevice('finance-a', 'Finance A', 'computer', 0.1, 0.2, 1, '10.10.0.11'),
  createDevice('finance-b', 'Finance B', 'computer', 0.1, 0.42, 1, '10.10.0.12'),
  createDevice('engineering-a', 'Engineering A', 'computer', 0.1, 0.65, 1, '10.10.0.21'),
  createDevice('engineering-b', 'Engineering B', 'computer', 0.1, 0.86, 1, '10.10.0.22'),
  createDevice('guest', 'Guest Laptop', 'computer', 0.82, 0.72, 1, '10.10.0.50'),
  createDevice('managed-switch', 'Managed Switch', 'switch', 0.5, 0.5, 6, ''),
];

const routingDevices = [
  createDevice('route-a', 'Subnet A Client', 'computer', 0.12, 0.5, 1, '192.168.10.10'),
  createDevice('edge-router', 'Office Router', 'router', 0.5, 0.5, 2, '192.168.10.1'),
  createDevice('route-b', 'Subnet B Server', 'server', 0.84, 0.5, 1, '192.168.20.20'),
];
routingDevices[0]!.config.defaultGateway = '';
routingDevices[2]!.config.defaultGateway = '192.168.20.254';
routingDevices[1]!.ports[0]!.ipAddress = '192.168.10.1';
routingDevices[1]!.ports[0]!.subnetMask = '255.255.255.0';
routingDevices[1]!.ports[1]!.ipAddress = '192.168.20.1';
routingDevices[1]!.ports[1]!.subnetMask = '255.255.255.0';

export const CONCEPT_LABS: Record<string, ConceptLabDefinition> = {
  'easy-2': {
    id: 'easy-2',
    title: 'The Backup Path',
    concept: 'Redundancy and link failure',
    lesson: 'A second independent path preserves availability when the primary path fails, but every extra cable has a cost.',
    kind: 'redundancy',
    devices: backupDevices,
    connections: [
      link('primary-a', 'backup-a:p1', 'primary-switch:p1', 2),
      link('primary-b', 'primary-switch:p2', 'backup-b:p1', 2),
    ],
    availableDeviceIds: ['backup-switch'],
    objectives: ['Place the backup switch', 'Build an independent second path', 'Deliver a baseline packet', 'Fail the primary link', 'Verify automatic rerouting'],
    hints: ['Use the unused port on each computer.', 'The backup path must not reuse the primary switch.', 'Test before and after failing the primary link.'],
    budget: 100,
    packetPairs: [['backup-a', 'backup-b']],
  },
  'easy-3': {
    id: 'easy-3',
    title: 'Mesh Rescue',
    concept: 'Partial mesh, resilience, and cost',
    lesson: 'A partial mesh can provide alternate routes without paying for every possible cable.',
    kind: 'mesh',
    devices: meshDevices,
    connections: [],
    availableDeviceIds: [],
    objectives: ['Create a partial mesh with at least four links', 'Reach Node D from Node A', 'Fail an active link', 'Verify an alternate path', 'Stay within the cable budget'],
    hints: ['A four-node cycle is a valid partial mesh.', 'Every node needs at least two useful neighbors.', 'More links increase resilience and cost.'],
    budget: 125,
    packetPairs: [['mesh-a', 'mesh-d'], ['mesh-b', 'mesh-c']],
  },
  'easy-4': {
    id: 'easy-4',
    title: 'Who Can Talk?',
    concept: 'IPv4 addresses and subnet masks',
    lesson: 'Hosts communicate directly only when their addresses and masks describe the same network and no duplicate address exists.',
    kind: 'subnet',
    devices: subnetDevices,
    connections: [
      link('subnet-a-link', 'subnet-a:p1', 'subnet-switch:p1'),
      link('subnet-b-link', 'subnet-b:p1', 'subnet-switch:p2'),
      link('subnet-c-link', 'subnet-c:p1', 'subnet-switch:p3'),
    ],
    availableDeviceIds: [],
    objectives: ['Inspect all endpoint addresses', 'Move Computer B into 192.168.10.0/24', 'Remove the duplicate address', 'Ping A → B and A → C'],
    hints: ['Compare the first three octets with a /24 mask.', 'Computer A and Computer C currently claim the same address.', 'Use unique host addresses from 192.168.10.1–254.'],
    budget: 75,
    packetPairs: [['subnet-a', 'subnet-b'], ['subnet-a', 'subnet-c']],
  },
  'easy-5': {
    id: 'easy-5',
    title: 'Divide the Office',
    concept: 'VLAN segmentation',
    lesson: 'A managed switch forwards frames only between access ports in the same VLAN unless a router and policy explicitly connect them.',
    kind: 'vlan',
    devices: vlanDevices,
    connections: [
      link('finance-a-link', 'finance-a:p1', 'managed-switch:p1'),
      link('finance-b-link', 'finance-b:p1', 'managed-switch:p2'),
      link('engineering-a-link', 'engineering-a:p1', 'managed-switch:p3'),
      link('engineering-b-link', 'engineering-b:p1', 'managed-switch:p4'),
      link('guest-link', 'guest:p1', 'managed-switch:p5'),
    ],
    availableDeviceIds: [],
    objectives: ['Assign Finance ports to VLAN 10', 'Assign Engineering ports to VLAN 20', 'Assign Guest to VLAN 30', 'Verify department traffic', 'Prove Guest is isolated'],
    hints: ['Ports 1–2 belong to Finance.', 'Ports 3–4 belong to Engineering.', 'Port 5 is the untrusted Guest access port.'],
    budget: 125,
    packetPairs: [['finance-a', 'finance-b'], ['engineering-a', 'engineering-b'], ['guest', 'finance-a']],
  },
  'easy-6': {
    id: 'easy-6',
    title: 'Crossing Networks',
    concept: 'Routers and default gateways',
    lesson: 'A host sends remote-subnet traffic to a local default gateway. The router then forwards it through the correct interface.',
    kind: 'routing',
    devices: routingDevices,
    connections: [
      link('route-a-link', 'route-a:p1', 'edge-router:p1', 3),
      link('route-b-link', 'edge-router:p2', 'route-b:p1', 3),
    ],
    availableDeviceIds: [],
    objectives: ['Inspect both router interfaces', 'Set Client gateway to 192.168.10.1', 'Set Server gateway to 192.168.20.1', 'Trace A → B', 'Verify the reply path'],
    hints: ['A gateway must be inside the host’s own subnet.', 'Router port 1 is 192.168.10.1.', 'Router port 2 is 192.168.20.1.'],
    budget: 50,
    packetPairs: [['route-a', 'route-b'], ['route-b', 'route-a']],
  },
};

export const conceptLabById = (id: string): ConceptLabDefinition | undefined => CONCEPT_LABS[id];
