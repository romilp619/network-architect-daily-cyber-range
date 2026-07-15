import type {
  DiagnosticResult,
  FirewallRule,
  NetworkConnection,
  NetworkDevice,
  NetworkPacket,
  NetworkPort,
  NetworkState,
  ScoreDimensions,
  ScoreInput,
  SimulationAlert,
  SimulationEvent,
  SimulationResult,
} from './models.ts';

type Neighbor = {
  deviceId: string;
  connectionId: string;
  latencyMs: number;
};

type QueueEntry = {
  deviceId: string;
  distance: number;
};

const clampScore = (value: number): number => Math.max(0, Math.min(100, Math.round(value)));

const ipToNumber = (ip: string): number | undefined => {
  const octets = ip.split('.').map((value) => Number.parseInt(value, 10));
  if (octets.length !== 4 || octets.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) return undefined;
  return (((octets[0] ?? 0) << 24) | ((octets[1] ?? 0) << 16) | ((octets[2] ?? 0) << 8) | (octets[3] ?? 0)) >>> 0;
};

export const isValidIpv4 = (ip: string): boolean => ipToNumber(ip) !== undefined;

export const isValidSubnetMask = (mask: string): boolean => {
  const value = ipToNumber(mask);
  if (value === undefined || value === 0) return false;
  const inverse = (~value) >>> 0;
  return (inverse & (inverse + 1)) === 0;
};

export const sameSubnet = (leftIp: string, rightIp: string, mask: string): boolean => {
  const left = ipToNumber(leftIp);
  const right = ipToNumber(rightIp);
  const maskValue = ipToNumber(mask);
  if (left === undefined || right === undefined || maskValue === undefined || !isValidSubnetMask(mask)) return false;
  return (left & maskValue) === (right & maskValue);
};

const prefixMatches = (ip: string, network: string, prefix: number): boolean => {
  const ipNumber = ipToNumber(ip);
  const networkNumber = ipToNumber(network);
  if (ipNumber === undefined || networkNumber === undefined || prefix < 0 || prefix > 32) return false;
  if (prefix === 0) return true;
  const mask = (0xffffffff << (32 - prefix)) >>> 0;
  return (ipNumber & mask) === (networkNumber & mask);
};

const ruleMatches = (rule: FirewallRule, packet: NetworkPacket): boolean => {
  if (!rule.enabled) return false;
  const sourceMatches = rule.source === 'any' || rule.source === packet.sourceIp;
  const destinationMatches = rule.destination === 'any' || rule.destination === packet.destinationIp;
  const protocolMatches = rule.protocol === 'any' || rule.protocol.toLowerCase() === packet.protocol.toLowerCase();
  const portMatches = rule.port === 'any' || rule.port === packet.destinationPort;
  return sourceMatches && destinationMatches && protocolMatches && portMatches;
};

export const calculateScore = (input: ScoreInput): ScoreDimensions => {
  const availability = input.legitimateDelivered ? 100 : 18;
  const security = input.maliciousBlocked ? 100 : 25;
  const performance = clampScore(100 - Math.max(0, input.totalLatencyMs - 5) * 1.5);
  const cost = clampScore(100 - Math.max(0, input.cableCost - 4) * 8);
  const detectionAccuracy = input.detectedCorrectly ? 100 : 35;
  const responseTime = clampScore(100 - Math.max(0, input.responseSeconds - 8) * 2);
  const resilience = input.redundantPathAvailable ? 100 : 45;
  const unnecessaryChanges = clampScore(100 - input.unnecessaryChanges * 15);
  const falsePositiveImpact = clampScore(100 - input.falsePositives * 28 - (input.legitimateDelivered ? 0 : 45));
  const total = clampScore(
    security * 0.2
      + availability * 0.2
      + performance * 0.1
      + cost * 0.08
      + detectionAccuracy * 0.12
      + responseTime * 0.08
      + resilience * 0.1
      + unnecessaryChanges * 0.05
      + falsePositiveImpact * 0.07,
  );
  return {
    security,
    availability,
    performance,
    cost,
    detectionAccuracy,
    responseTime,
    resilience,
    unnecessaryChanges,
    falsePositiveImpact,
    total,
  };
};

export class NetworkSimulator {
  private state: NetworkState;

  constructor(state: NetworkState) {
    this.state = state;
  }

  getState(): NetworkState {
    return this.state;
  }

  setState(state: NetworkState): void {
    this.state = state;
  }

  addDevice(device: NetworkDevice): boolean {
    if (this.state.devices.some((candidate) => candidate.id === device.id)) return false;
    this.state.devices.push(device);
    return true;
  }

  addConnection(connection: NetworkConnection): { ok: boolean; reason: string } {
    const fromPort = this.findPort(connection.fromPortId);
    const toPort = this.findPort(connection.toPortId);
    if (!fromPort || !toPort) return { ok: false, reason: 'Both cable ends must snap to valid ports.' };
    if (fromPort.deviceId === toPort.deviceId) return { ok: false, reason: 'A cable must connect two different devices.' };
    if (this.connectionForPort(fromPort.id) || this.connectionForPort(toPort.id)) {
      return { ok: false, reason: 'One of those ports is already connected.' };
    }
    this.state.connections.push(connection);
    return { ok: true, reason: 'Link connected.' };
  }

  removeConnection(connectionId: string): boolean {
    const before = this.state.connections.length;
    this.state.connections = this.state.connections.filter((connection) => connection.id !== connectionId);
    return this.state.connections.length !== before;
  }

  setDeviceStatus(deviceId: string, status: NetworkDevice['status']): boolean {
    const device = this.device(deviceId);
    if (!device) return false;
    device.status = status;
    return true;
  }

  setConnectionStatus(connectionId: string, status: NetworkConnection['status']): boolean {
    const connection = this.state.connections.find((candidate) => candidate.id === connectionId);
    if (!connection) return false;
    connection.status = status;
    return true;
  }

  configureAccessVlan(deviceId: string, vlan: number): boolean {
    const device = this.device(deviceId);
    if (!device || !device.capabilities.switching) return false;
    device.config.accessVlan = vlan;
    device.ports.forEach((port) => {
      port.vlan = vlan;
    });
    return true;
  }

  configurePortVlan(portId: string, vlan: number): boolean {
    const port = this.findPort(portId);
    if (!port) return false;
    port.vlan = vlan;
    return true;
  }

  configureDeviceNetwork(deviceId: string, ipAddress: string, subnetMask: string, defaultGateway = ''): boolean {
    const device = this.device(deviceId);
    if (!device || !isValidIpv4(ipAddress) || !isValidSubnetMask(subnetMask)) return false;
    device.config.ipAddress = ipAddress;
    device.config.subnetMask = subnetMask;
    device.config.defaultGateway = defaultGateway;
    return true;
  }

  configurePortNetwork(portId: string, ipAddress: string, subnetMask: string): boolean {
    const port = this.findPort(portId);
    if (!port || !isValidIpv4(ipAddress) || !isValidSubnetMask(subnetMask)) return false;
    port.ipAddress = ipAddress;
    port.subnetMask = subnetMask;
    return true;
  }

  setPortEnabled(portId: string, enabled: boolean): boolean {
    const port = this.findPort(portId);
    if (!port) return false;
    port.enabled = enabled;
    return true;
  }

  setEnabledServices(deviceId: string, ports: number[]): boolean {
    const device = this.device(deviceId);
    if (!device || !device.capabilities.endpoint) return false;
    device.config.enabledServices = [...new Set(ports)].filter((port) => Number.isInteger(port) && port > 0 && port <= 65535);
    return true;
  }

  setFirewallRules(deviceId: string, rules: FirewallRule[], defaultAction: NetworkDevice['config']['defaultFirewallAction']): boolean {
    const device = this.device(deviceId);
    if (!device || !device.capabilities.filtering) return false;
    device.config.firewallRules = [...rules].sort((left, right) => left.order - right.order);
    device.config.defaultFirewallAction = defaultAction;
    return true;
  }

  simulate(packet: NetworkPacket): SimulationResult {
    const source = this.device(packet.sourceDeviceId);
    const destination = this.device(packet.destinationDeviceId);
    const events: SimulationEvent[] = [{
      kind: 'created', deviceId: packet.sourceDeviceId, message: `${packet.label} created at ${source?.name ?? packet.sourceDeviceId}.`, severity: 'info',
    }];
    if (!source || !destination) return this.failureResult(packet, [], [], events, 'Source or destination device does not exist.');
    if (source.status !== 'online') return this.failureResult(packet, [source.id], [], events, `${source.name} is ${source.status}.`);
    if (destination.status !== 'online') return this.failureResult(packet, [source.id, destination.id], [], events, `${destination.name} is ${destination.status}.`);
    if (!isValidIpv4(source.config.ipAddress) || !isValidIpv4(destination.config.ipAddress)) {
      return this.failureResult(packet, [source.id], [], events, 'Source or destination has an invalid IPv4 address.');
    }
    const duplicate = this.state.devices.find((device) => (
      device.id !== source.id
      && device.status === 'online'
      && device.config.ipAddress !== ''
      && device.config.ipAddress === source.config.ipAddress
    ));
    if (duplicate) {
      return this.failureResult(packet, [source.id], [], events, `Duplicate IP address detected on ${source.name} and ${duplicate.name}.`);
    }

    const route = this.shortestPath(source.id, destination.id);
    if (!route) {
      const failedNeighbor = this.failedFirstHop(source.id);
      const reason = failedNeighbor
        ? `First hop ${failedNeighbor.name} is offline, so no active path exists.`
        : 'No active physical path connects the source and destination.';
      return this.failureResult(packet, failedNeighbor ? [source.id, failedNeighbor.id] : [source.id], [], events, reason);
    }

    const sameNetwork = sameSubnet(source.config.ipAddress, destination.config.ipAddress, source.config.subnetMask);
    if (!sameNetwork) {
      if (!source.config.defaultGateway || !isValidIpv4(source.config.defaultGateway)) {
        return this.failureResult(packet, [source.id], [], events, `${source.name} has no valid default gateway for a remote subnet.`);
      }
      const gatewayDevice = this.state.devices.find((device) => device.status === 'online' && device.capabilities.routing && (
        device.config.ipAddress === source.config.defaultGateway
        || device.ports.some((port) => port.ipAddress === source.config.defaultGateway && port.enabled)
      ));
      if (!gatewayDevice || !route.deviceIds.includes(gatewayDevice.id)) {
        return this.failureResult(packet, [source.id], [], events, `Default gateway ${source.config.defaultGateway} is not reachable on the packet path.`);
      }
      if (!route.deviceIds.slice(1, -1).some((deviceId) => this.device(deviceId)?.capabilities.routing)) {
        return this.failureResult(packet, [source.id], [], events, 'Remote-subnet traffic requires a router.');
      }
    }
    if (
      ['tcp', 'udp'].includes(packet.protocol.toLowerCase())
      && packet.destinationPort > 0
      && destination.config.enabledServices
      && !destination.config.enabledServices.includes(packet.destinationPort)
    ) {
      events.push({
        kind: 'dropped',
        deviceId: destination.id,
        message: `${destination.name} has no service listening on ${packet.protocol.toUpperCase()}/${packet.destinationPort}.`,
        severity: 'warning',
      });
      return this.failureResult(packet, route.deviceIds, route.connectionIds, events, `Service unavailable on ${destination.name}:${packet.destinationPort}.`);
    }

    const alerts: SimulationAlert[] = [];
    for (const [intermediateIndex, deviceId] of route.deviceIds.slice(1, -1).entries()) {
      const device = this.device(deviceId);
      if (!device) continue;
      if (device.capabilities.switching) {
        const routeIndex = intermediateIndex + 1;
        const inboundConnection = this.state.connections.find((connection) => connection.id === route.connectionIds[routeIndex - 1]);
        const outboundConnection = this.state.connections.find((connection) => connection.id === route.connectionIds[routeIndex]);
        const switchPorts = [inboundConnection, outboundConnection]
          .flatMap((connection) => connection ? [connection.fromPortId, connection.toPortId] : [])
          .map((portId) => this.findPort(portId))
          .filter((port): port is NetworkPort => port?.deviceId === device.id);
        const vlanAllowed = switchPorts.length === 2
          ? switchPorts.every((port) => port.vlan === packet.vlan)
          : device.config.accessVlan === packet.vlan;
        if (!vlanAllowed) {
          events.push({ kind: 'dropped', deviceId, message: `${device.name} dropped VLAN ${packet.vlan}; ingress and egress access VLANs do not match.`, severity: 'warning' });
          return {
            packet, disposition: 'dropped', path: route.deviceIds.slice(0, route.deviceIds.indexOf(deviceId) + 1),
            connectionPath: route.connectionIds, totalLatencyMs: route.latencyMs,
            reason: `VLAN mismatch at ${device.name}.`, events, alerts,
          };
        }
        events.push({ kind: 'switched', deviceId, message: `${device.name} forwarded the frame inside VLAN ${packet.vlan}.`, severity: 'info' });
      }
      if (device.capabilities.routing) {
        const matchingRoute = device.config.routes
          .filter((entry) => prefixMatches(packet.destinationIp, entry.network, entry.prefix))
          .sort((left, right) => right.prefix - left.prefix || left.metric - right.metric)[0];
        if (device.config.routes.length > 0 && !matchingRoute) {
          events.push({ kind: 'dropped', deviceId, message: `${device.name} has no route for ${packet.destinationIp}.`, severity: 'warning' });
          return {
            packet, disposition: 'dropped', path: route.deviceIds.slice(0, route.deviceIds.indexOf(deviceId) + 1),
            connectionPath: route.connectionIds, totalLatencyMs: route.latencyMs,
            reason: `No matching route at ${device.name}.`, events, alerts,
          };
        }
        events.push({ kind: 'routed', deviceId, message: `${device.name} selected the best destination route.`, severity: 'info' });
      }
      if (device.capabilities.vpnTermination) {
        const authenticated = device.config.vpnAuthenticatedDeviceIds?.includes(packet.sourceDeviceId) ?? false;
        const allowedPort = !device.config.vpnAllowedDestinationPorts?.length
          || device.config.vpnAllowedDestinationPorts.includes(packet.destinationPort);
        if (!device.config.vpnEnabled) {
          events.push({ kind: 'blocked', deviceId, message: `${device.name} rejected traffic because VPN termination is disabled.`, severity: 'warning' });
          return {
            packet, disposition: 'blocked', path: route.deviceIds.slice(0, route.deviceIds.indexOf(deviceId) + 1),
            connectionPath: route.connectionIds, totalLatencyMs: route.latencyMs,
            reason: `VPN is disabled at ${device.name}.`, events, alerts,
          };
        }
        if (!authenticated) {
          events.push({ kind: 'blocked', deviceId, message: `${device.name} rejected an unauthenticated tunnel source.`, severity: 'warning' });
          return {
            packet, disposition: 'blocked', path: route.deviceIds.slice(0, route.deviceIds.indexOf(deviceId) + 1),
            connectionPath: route.connectionIds, totalLatencyMs: route.latencyMs,
            reason: `VPN identity check failed at ${device.name}.`, events, alerts,
          };
        }
        if (!allowedPort) {
          events.push({ kind: 'blocked', deviceId, message: `${device.name} denied tunnel access to ${packet.protocol.toUpperCase()}/${packet.destinationPort}.`, severity: 'warning' });
          return {
            packet, disposition: 'blocked', path: route.deviceIds.slice(0, route.deviceIds.indexOf(deviceId) + 1),
            connectionPath: route.connectionIds, totalLatencyMs: route.latencyMs,
            reason: `VPN least-privilege policy blocked port ${packet.destinationPort}.`, events, alerts,
          };
        }
        events.push({ kind: 'allowed', deviceId, message: `${device.name} encrypted and forwarded authenticated tunnel traffic.`, severity: 'info' });
      }
      if (device.capabilities.filtering) {
        const rule = device.config.firewallRules.find((candidate) => ruleMatches(candidate, packet));
        const action = rule?.action ?? device.config.defaultFirewallAction;
        if (action === 'block') {
          events.push({ kind: 'blocked', deviceId, message: `${device.name} blocked ${packet.protocol.toUpperCase()}/${packet.destinationPort} by ${rule?.id ?? 'default policy'}.`, severity: 'warning' });
          return {
            packet, disposition: 'blocked', path: route.deviceIds.slice(0, route.deviceIds.indexOf(deviceId) + 1),
            connectionPath: route.connectionIds, totalLatencyMs: route.latencyMs,
            reason: `Firewall policy ${rule?.id ?? 'default'} blocked the packet at ${device.name}.`, events, alerts,
          };
        }
        events.push({ kind: 'allowed', deviceId, message: `${device.name} allowed ${packet.protocol.toUpperCase()}/${packet.destinationPort}.`, severity: 'info' });
      }
      if (device.capabilities.monitoring && device.config.monitoringEnabled && packet.trafficClass !== 'legitimate') {
        const alert: SimulationAlert = {
          id: `alert-${packet.id}-${device.id}`, deviceId: device.id, title: `${packet.trafficClass.toUpperCase()} TRAFFIC`,
          detail: `${device.name} observed ${packet.label} toward ${packet.destinationIp}.`,
          severity: packet.trafficClass === 'malicious' ? 'critical' : 'warning',
        };
        alerts.push(alert);
        events.push({ kind: 'alert', deviceId, message: alert.detail, severity: alert.severity });
      }
      events.push({ kind: 'forwarded', deviceId, message: `${device.name} forwarded the packet.`, severity: 'info' });
    }
    events.push({ kind: 'delivered', deviceId: destination.id, message: `${packet.label} reached ${destination.name}.`, severity: 'info' });
    return {
      packet, disposition: 'delivered', path: route.deviceIds, connectionPath: route.connectionIds,
      totalLatencyMs: route.latencyMs, reason: 'Packet delivered successfully.', events, alerts,
    };
  }

  ping(sourceDeviceId: string, destinationDeviceId: string, packetId = 'ping'): DiagnosticResult {
    const source = this.device(sourceDeviceId);
    const destination = this.device(destinationDeviceId);
    if (!source || !destination) {
      return { command: 'ping', success: false, lines: ['Unknown source or destination.'], failedAtDeviceId: '' };
    }
    const result = this.simulate({
      id: packetId, sourceDeviceId, destinationDeviceId, sourceIp: source.config.ipAddress,
      destinationIp: destination.config.ipAddress, protocol: 'icmp', destinationPort: 0,
      vlan: source.config.accessVlan, trafficClass: 'legitimate', label: 'PING',
    });
    return {
      command: 'ping', success: result.disposition === 'delivered',
      lines: result.disposition === 'delivered'
        ? [`Reply from ${destination.config.ipAddress}: time=${result.totalLatencyMs}ms`, `Path: ${result.path.join(' -> ')}`]
        : [`Request failed: ${result.reason}`, `Reached: ${result.path.join(' -> ') || source.id}`],
      failedAtDeviceId: result.disposition === 'delivered' ? '' : result.path[result.path.length - 1] ?? source.id,
    };
  }

  traceroute(sourceDeviceId: string, destinationDeviceId: string): DiagnosticResult {
    const source = this.device(sourceDeviceId);
    const destination = this.device(destinationDeviceId);
    if (!source || !destination) {
      return { command: 'traceroute', success: false, lines: ['Unknown source or destination.'], failedAtDeviceId: '' };
    }
    const result = this.simulate({
      id: 'trace', sourceDeviceId, destinationDeviceId, sourceIp: source.config.ipAddress,
      destinationIp: destination.config.ipAddress, protocol: 'icmp', destinationPort: 0,
      vlan: source.config.accessVlan, trafficClass: 'legitimate', label: 'TRACE',
    });
    const lines = result.path.map((deviceId, index) => `${index + 1}  ${this.device(deviceId)?.name ?? deviceId}`);
    if (result.disposition !== 'delivered') lines.push(`*  ${result.reason}`);
    return {
      command: 'traceroute', success: result.disposition === 'delivered', lines,
      failedAtDeviceId: result.disposition === 'delivered' ? '' : result.path[result.path.length - 1] ?? source.id,
    };
  }

  connectionForPort(portId: string): NetworkConnection | undefined {
    return this.state.connections.find((connection) => connection.fromPortId === portId || connection.toPortId === portId);
  }

  device(deviceId: string): NetworkDevice | undefined {
    return this.state.devices.find((device) => device.id === deviceId);
  }

  findPort(portId: string): NetworkPort | undefined {
    return this.state.devices.flatMap((device) => device.ports).find((port) => port.id === portId);
  }

  private failureResult(packet: NetworkPacket, path: string[], connectionPath: string[], events: SimulationEvent[], reason: string): SimulationResult {
    events.push({ kind: 'dropped', deviceId: path[path.length - 1] ?? packet.sourceDeviceId, message: reason, severity: 'warning' });
    return { packet, disposition: 'dropped', path, connectionPath, totalLatencyMs: 0, reason, events, alerts: [] };
  }

  private failedFirstHop(sourceDeviceId: string): NetworkDevice | undefined {
    const source = this.device(sourceDeviceId);
    if (!source) return undefined;
    for (const port of source.ports) {
      const connection = this.connectionForPort(port.id);
      if (!connection || connection.status !== 'up') continue;
      const otherPortId = connection.fromPortId === port.id ? connection.toPortId : connection.fromPortId;
      const neighbor = this.device(this.findPort(otherPortId)?.deviceId ?? '');
      if (neighbor && neighbor.status !== 'online') return neighbor;
    }
    return undefined;
  }

  private neighbors(deviceId: string): Neighbor[] {
    const device = this.device(deviceId);
    if (!device || device.status !== 'online') return [];
    const neighbors: Neighbor[] = [];
    for (const connection of this.state.connections) {
      if (connection.status !== 'up') continue;
      const fromPort = this.findPort(connection.fromPortId);
      const toPort = this.findPort(connection.toPortId);
      if (!fromPort || !toPort || !fromPort.enabled || !toPort.enabled) continue;
      const otherDeviceId = fromPort.deviceId === deviceId
        ? toPort.deviceId
        : toPort.deviceId === deviceId ? fromPort.deviceId : '';
      if (!otherDeviceId || this.device(otherDeviceId)?.status !== 'online') continue;
      neighbors.push({ deviceId: otherDeviceId, connectionId: connection.id, latencyMs: connection.latencyMs });
    }
    return neighbors;
  }

  private shortestPath(sourceDeviceId: string, destinationDeviceId: string): { deviceIds: string[]; connectionIds: string[]; latencyMs: number } | undefined {
    const distances = new Map<string, number>([[sourceDeviceId, 0]]);
    const previousDevice = new Map<string, string>();
    const previousConnection = new Map<string, string>();
    const queue: QueueEntry[] = [{ deviceId: sourceDeviceId, distance: 0 }];
    while (queue.length > 0) {
      queue.sort((left, right) => left.distance - right.distance || left.deviceId.localeCompare(right.deviceId));
      const current = queue.shift();
      if (!current || current.distance !== distances.get(current.deviceId)) continue;
      if (current.deviceId === destinationDeviceId) break;
      const currentDevice = this.device(current.deviceId);
      if (current.deviceId !== sourceDeviceId && !currentDevice?.capabilities.forwarding) continue;
      for (const neighbor of this.neighbors(current.deviceId)) {
        const candidate = current.distance + neighbor.latencyMs;
        if (candidate >= (distances.get(neighbor.deviceId) ?? Number.POSITIVE_INFINITY)) continue;
        distances.set(neighbor.deviceId, candidate);
        previousDevice.set(neighbor.deviceId, current.deviceId);
        previousConnection.set(neighbor.deviceId, neighbor.connectionId);
        queue.push({ deviceId: neighbor.deviceId, distance: candidate });
      }
    }
    if (!distances.has(destinationDeviceId)) return undefined;
    const deviceIds = [destinationDeviceId];
    const connectionIds: string[] = [];
    let cursor = destinationDeviceId;
    while (cursor !== sourceDeviceId) {
      const prior = previousDevice.get(cursor);
      const connection = previousConnection.get(cursor);
      if (!prior || !connection) return undefined;
      deviceIds.unshift(prior);
      connectionIds.unshift(connection);
      cursor = prior;
    }
    return { deviceIds, connectionIds, latencyMs: distances.get(destinationDeviceId) ?? 0 };
  }
}
