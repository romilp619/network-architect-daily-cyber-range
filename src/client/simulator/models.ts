export type DeviceKind =
  | 'computer'
  | 'server'
  | 'switch'
  | 'router'
  | 'firewall'
  | 'vpn'
  | 'cloud'
  | 'monitor'
  | 'accessPoint'
  | 'attacker';

export type DeviceStatus = 'online' | 'offline' | 'degraded';
export type ConnectionStatus = 'up' | 'down';
export type PacketDisposition = 'delivered' | 'dropped' | 'blocked';
export type TrafficClass = 'legitimate' | 'malicious' | 'suspicious';
export type FirewallAction = 'allow' | 'block' | 'rate-limit';

export type DeviceCapabilities = {
  forwarding: boolean;
  routing: boolean;
  switching: boolean;
  filtering: boolean;
  monitoring: boolean;
  vpnTermination: boolean;
  wirelessAccess: boolean;
  endpoint: boolean;
};

export type NetworkPort = {
  id: string;
  deviceId: string;
  name: string;
  enabled: boolean;
  vlan: number;
  ipAddress?: string;
  subnetMask?: string;
};

export type RouteEntry = {
  network: string;
  prefix: number;
  nextHopDeviceId: string;
  metric: number;
};

export type FirewallRule = {
  id: string;
  order: number;
  source: string;
  destination: string;
  protocol: string;
  port: number | 'any';
  action: FirewallAction;
  enabled: boolean;
};

export type DeviceConfig = {
  ipAddress: string;
  subnetMask: string;
  defaultGateway: string;
  accessVlan: number;
  routes: RouteEntry[];
  firewallRules: FirewallRule[];
  defaultFirewallAction: FirewallAction;
  monitoringEnabled: boolean;
  enabledServices?: number[];
  vpnEnabled?: boolean;
  vpnAuthenticatedDeviceIds?: string[];
  vpnAddressPool?: string;
  vpnAllowedDestinationPorts?: number[];
};

export type NetworkDevice = {
  id: string;
  name: string;
  kind: DeviceKind;
  status: DeviceStatus;
  x: number;
  y: number;
  ports: NetworkPort[];
  capabilities: DeviceCapabilities;
  config: DeviceConfig;
};

export type NetworkConnection = {
  id: string;
  fromPortId: string;
  toPortId: string;
  status: ConnectionStatus;
  latencyMs: number;
  capacityMbps: number;
  cost: number;
};

export type NetworkPacket = {
  id: string;
  sourceDeviceId: string;
  destinationDeviceId: string;
  sourceIp: string;
  destinationIp: string;
  protocol: string;
  destinationPort: number;
  vlan: number;
  trafficClass: TrafficClass;
  label: string;
};

export type SimulationEventKind =
  | 'created'
  | 'forwarded'
  | 'switched'
  | 'routed'
  | 'allowed'
  | 'blocked'
  | 'dropped'
  | 'delivered'
  | 'alert';

export type SimulationEvent = {
  kind: SimulationEventKind;
  deviceId: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
};

export type SimulationAlert = {
  id: string;
  deviceId: string;
  title: string;
  detail: string;
  severity: 'warning' | 'critical';
};

export type SimulationResult = {
  packet: NetworkPacket;
  disposition: PacketDisposition;
  path: string[];
  connectionPath: string[];
  totalLatencyMs: number;
  reason: string;
  events: SimulationEvent[];
  alerts: SimulationAlert[];
};

export type NetworkState = {
  devices: NetworkDevice[];
  connections: NetworkConnection[];
};

export type DiagnosticResult = {
  command: 'ping' | 'traceroute' | 'inspect';
  success: boolean;
  lines: string[];
  failedAtDeviceId: string;
};

export type ScoreDimensions = {
  security: number;
  availability: number;
  performance: number;
  cost: number;
  detectionAccuracy: number;
  responseTime: number;
  resilience: number;
  unnecessaryChanges: number;
  falsePositiveImpact: number;
  total: number;
};

export type ScoreInput = {
  legitimateDelivered: boolean;
  maliciousBlocked: boolean;
  detectedCorrectly: boolean;
  redundantPathAvailable: boolean;
  totalLatencyMs: number;
  cableCost: number;
  responseSeconds: number;
  unnecessaryChanges: number;
  falsePositives: number;
};

export type FailureDefinition = {
  id: string;
  title: string;
  deviceId: string;
  message: string;
};

export type LevelObjective = {
  id: string;
  label: string;
  completed: boolean;
};

export type SimulatorLevelDefinition = {
  id: string;
  title: string;
  subtitle: string;
  lesson: string;
  devices: NetworkDevice[];
  rackDeviceIds: string[];
  requiredConnections: Array<[string, string]>;
  testPacket: NetworkPacket;
  failure: FailureDefinition;
  objectives: LevelObjective[];
  hints: string[];
};

export type ConceptLabKind = 'redundancy' | 'mesh' | 'subnet' | 'vlan' | 'routing';

export type ConceptLabDefinition = {
  id: string;
  title: string;
  concept: string;
  lesson: string;
  kind: ConceptLabKind;
  devices: NetworkDevice[];
  connections: NetworkConnection[];
  availableDeviceIds: string[];
  objectives: string[];
  hints: string[];
  budget: number;
  packetPairs: Array<[string, string]>;
};

export type SecurityLabKind = 'firewall' | 'segmentation' | 'vpn';

export type SecurityFlowTest = {
  id: string;
  label: string;
  sourceDeviceId: string;
  destinationDeviceId: string;
  protocol: string;
  destinationPort: number;
  trafficClass: TrafficClass;
  expected: PacketDisposition;
};

export type SecurityPolicyOption = {
  id: string;
  label: string;
  detail: string;
  rule?: FirewallRule;
  vpnAction?: 'enable' | 'authenticate' | 'address' | 'restrict';
};

export type SecurityLabDefinition = {
  id: string;
  title: string;
  concept: string;
  lesson: string;
  kind: SecurityLabKind;
  devices: NetworkDevice[];
  connections: NetworkConnection[];
  policyDeviceId: string;
  policyOptions: SecurityPolicyOption[];
  objectives: string[];
  hints: string[];
  flowTests: SecurityFlowTest[];
};
