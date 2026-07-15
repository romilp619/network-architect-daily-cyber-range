import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateScore, NetworkSimulator } from '../src/client/simulator/engine.ts';
import { createDevice, STAR_TOPOLOGY_LEVEL } from '../src/client/simulator/levels.ts';
import type { NetworkConnection, NetworkPacket, NetworkState } from '../src/client/simulator/models.ts';

const link = (id: string, fromPortId: string, toPortId: string, latencyMs = 2): NetworkConnection => ({
  id,
  fromPortId,
  toPortId,
  status: 'up',
  latencyMs,
  capacityMbps: 1000,
  cost: 25,
});

const connectedStar = (): NetworkSimulator => {
  const state: NetworkState = {
    devices: structuredClone(STAR_TOPOLOGY_LEVEL.devices),
    connections: STAR_TOPOLOGY_LEVEL.requiredConnections.map(([from, to], index) => link(`star-${index}`, from, to)),
  };
  return new NetworkSimulator(state);
};

test('a switch forwards a packet between two connected computers', () => {
  const simulator = connectedStar();
  const result = simulator.simulate(structuredClone(STAR_TOPOLOGY_LEVEL.testPacket));

  assert.equal(result.disposition, 'delivered');
  assert.deepEqual(result.path, ['computer-a', 'central-switch', 'computer-b']);
  assert.match(result.events.map((event) => event.message).join(' '), /forwarded the frame inside VLAN 10/);
});

test('a failed central switch stops the star and diagnostics explain the failed first hop', () => {
  const simulator = connectedStar();
  simulator.setDeviceStatus('central-switch', 'offline');

  const result = simulator.simulate(structuredClone(STAR_TOPOLOGY_LEVEL.testPacket));
  const ping = simulator.ping('computer-a', 'computer-b');

  assert.equal(result.disposition, 'dropped');
  assert.deepEqual(result.path, ['computer-a', 'central-switch']);
  assert.match(result.reason, /First hop Core Switch is offline/);
  assert.equal(ping.success, false);
  assert.match(ping.lines.join(' '), /Core Switch is offline/);
});

test('a manually recabled replacement switch restores the failed star', () => {
  const simulator = connectedStar();
  simulator.setDeviceStatus('central-switch', 'offline');
  for (const connection of [...simulator.getState().connections]) {
    simulator.removeConnection(connection.id);
  }

  const replacement = createDevice('replacement-switch', 'Replacement Switch', 'switch', 0.5, 0.5, 4, '10.0.10.2');
  assert.equal(simulator.addDevice(replacement), true);

  const computerIds = ['computer-a', 'computer-b', 'computer-c', 'computer-d'];
  computerIds.forEach((computerId, index) => {
    const result = simulator.addConnection(link(
      `replacement-${index + 1}`,
      `${computerId}:p1`,
      `replacement-switch:p${index + 1}`,
    ));
    assert.equal(result.ok, true, result.reason);
  });

  const result = simulator.simulate(structuredClone(STAR_TOPOLOGY_LEVEL.testPacket));
  assert.equal(result.disposition, 'delivered');
  assert.deepEqual(result.path, ['computer-a', 'replacement-switch', 'computer-b']);
});

test('ordered firewall rules change packet behavior', () => {
  const source = createDevice('client', 'Client', 'computer', 0, 0, 1, '10.0.0.10');
  const firewall = createDevice('fw', 'Firewall', 'firewall', 0.5, 0, 2, '10.0.0.1');
  const server = createDevice('server', 'Server', 'server', 1, 0, 1, '10.0.1.10');
  const simulator = new NetworkSimulator({
    devices: [source, firewall, server],
    connections: [link('client-fw', 'client:p1', 'fw:p1'), link('fw-server', 'fw:p2', 'server:p1')],
  });
  simulator.configureDeviceNetwork('client', '10.0.0.10', '255.255.255.0', '10.0.0.1');
  simulator.configurePortNetwork('fw:p1', '10.0.0.1', '255.255.255.0');
  simulator.setEnabledServices('server', [443]);
  simulator.setFirewallRules('fw', [{
    id: 'deny-https', order: 1, source: 'any', destination: '10.0.1.10', protocol: 'tcp', port: 443,
    action: 'block', enabled: true,
  }], 'allow');
  const packet: NetworkPacket = {
    id: 'https', sourceDeviceId: 'client', destinationDeviceId: 'server', sourceIp: '10.0.0.10',
    destinationIp: '10.0.1.10', protocol: 'tcp', destinationPort: 443, vlan: 10,
    trafficClass: 'legitimate', label: 'HTTPS',
  };

  assert.equal(simulator.simulate(packet).disposition, 'blocked');
  simulator.setFirewallRules('fw', [{
    id: 'allow-https', order: 1, source: 'any', destination: '10.0.1.10', protocol: 'tcp', port: 443,
    action: 'allow', enabled: true,
  }], 'block');
  assert.equal(simulator.simulate(packet).disposition, 'delivered');
});

test('remote subnet traffic requires a reachable default gateway', () => {
  const source = createDevice('source', 'Source', 'computer', 0, 0, 1, '192.168.10.20');
  const router = createDevice('router', 'Router', 'router', 0.5, 0, 2, '192.168.10.1');
  const target = createDevice('target', 'Target', 'computer', 1, 0, 1, '192.168.20.20');
  router.ports[0]!.ipAddress = '192.168.10.1';
  router.ports[0]!.subnetMask = '255.255.255.0';
  router.ports[1]!.ipAddress = '192.168.20.1';
  router.ports[1]!.subnetMask = '255.255.255.0';
  const simulator = new NetworkSimulator({
    devices: [source, router, target],
    connections: [link('source-router', 'source:p1', 'router:p1'), link('router-target', 'router:p2', 'target:p1')],
  });
  const packet: NetworkPacket = {
    id: 'cross-subnet', sourceDeviceId: 'source', destinationDeviceId: 'target',
    sourceIp: source.config.ipAddress, destinationIp: target.config.ipAddress,
    protocol: 'icmp', destinationPort: 0, vlan: 10, trafficClass: 'legitimate', label: 'CROSS SUBNET',
  };

  assert.match(simulator.simulate(packet).reason, /no valid default gateway/);
  simulator.configureDeviceNetwork('source', '192.168.10.20', '255.255.255.0', '192.168.10.254');
  assert.match(simulator.simulate(packet).reason, /not reachable/);
  simulator.configureDeviceNetwork('source', '192.168.10.20', '255.255.255.0', '192.168.10.1');
  assert.equal(simulator.simulate(packet).disposition, 'delivered');
});

test('managed switch port VLANs isolate traffic until both access ports match', () => {
  const finance = createDevice('finance', 'Finance', 'computer', 0, 0, 1, '10.10.0.10');
  const peer = createDevice('peer', 'Finance Peer', 'computer', 1, 0, 1, '10.10.0.11');
  const managed = createDevice('managed', 'Managed Switch', 'switch', 0.5, 0, 2, '10.10.0.2');
  const simulator = new NetworkSimulator({
    devices: [finance, managed, peer],
    connections: [link('f-sw', 'finance:p1', 'managed:p1'), link('sw-p', 'managed:p2', 'peer:p1')],
  });
  simulator.configurePortVlan('managed:p1', 10);
  simulator.configurePortVlan('managed:p2', 30);
  const packet: NetworkPacket = {
    id: 'vlan', sourceDeviceId: 'finance', destinationDeviceId: 'peer',
    sourceIp: finance.config.ipAddress, destinationIp: peer.config.ipAddress,
    protocol: 'icmp', destinationPort: 0, vlan: 10, trafficClass: 'legitimate', label: 'VLAN TEST',
  };

  assert.match(simulator.simulate(packet).reason, /VLAN mismatch/);
  simulator.configurePortVlan('managed:p2', 10);
  assert.equal(simulator.simulate(packet).disposition, 'delivered');
});

test('a closed destination service drops TCP traffic and opening it restores delivery', () => {
  const client = createDevice('service-client', 'Client', 'computer', 0, 0, 1, '10.50.0.10');
  const server = createDevice('service-server', 'Web Server', 'server', 1, 0, 1, '10.50.0.20');
  const simulator = new NetworkSimulator({
    devices: [client, server],
    connections: [link('service-link', 'service-client:p1', 'service-server:p1')],
  });
  simulator.setEnabledServices('service-server', [443]);
  const packet: NetworkPacket = {
    id: 'service', sourceDeviceId: client.id, destinationDeviceId: server.id,
    sourceIp: client.config.ipAddress, destinationIp: server.config.ipAddress,
    protocol: 'tcp', destinationPort: 22, vlan: 10, trafficClass: 'legitimate', label: 'SSH',
  };

  assert.match(simulator.simulate(packet).reason, /Service unavailable/);
  simulator.setEnabledServices('service-server', [22, 443]);
  assert.equal(simulator.simulate(packet).disposition, 'delivered');
});

test('disabling an occupied port breaks the path and restoring it recovers delivery', () => {
  const simulator = connectedStar();
  simulator.setPortEnabled('central-switch:p1', false);
  assert.equal(simulator.simulate(structuredClone(STAR_TOPOLOGY_LEVEL.testPacket)).disposition, 'dropped');
  simulator.setPortEnabled('central-switch:p1', true);
  assert.equal(simulator.simulate(structuredClone(STAR_TOPOLOGY_LEVEL.testPacket)).disposition, 'delivered');
});

test('a redundant topology reroutes after one link fails', () => {
  const a = createDevice('a', 'Router A', 'router', 0, 0, 2, '10.1.0.1');
  const b = createDevice('b', 'Router B', 'router', 0.5, 0, 2, '10.1.0.2');
  const c = createDevice('c', 'Router C', 'router', 0.5, 1, 2, '10.1.0.3');
  const d = createDevice('d', 'Router D', 'router', 1, 0.5, 2, '10.1.0.4');
  const simulator = new NetworkSimulator({
    devices: [a, b, c, d],
    connections: [
      link('a-b', 'a:p1', 'b:p1', 1),
      link('b-d', 'b:p2', 'd:p1', 1),
      link('a-c', 'a:p2', 'c:p1', 3),
      link('c-d', 'c:p2', 'd:p2', 3),
    ],
  });
  const packet: NetworkPacket = {
    id: 'route', sourceDeviceId: 'a', destinationDeviceId: 'd', sourceIp: '10.1.0.1', destinationIp: '10.1.0.4',
    protocol: 'icmp', destinationPort: 0, vlan: 10, trafficClass: 'legitimate', label: 'ROUTE TEST',
  };

  assert.deepEqual(simulator.simulate(packet).path, ['a', 'b', 'd']);
  simulator.setConnectionStatus('a-b', 'down');
  assert.deepEqual(simulator.simulate(packet).path, ['a', 'c', 'd']);
});

test('blocking all traffic loses availability and false-positive score', () => {
  const score = calculateScore({
    legitimateDelivered: false,
    maliciousBlocked: true,
    detectedCorrectly: true,
    redundantPathAvailable: true,
    totalLatencyMs: 0,
    cableCost: 4,
    responseSeconds: 4,
    unnecessaryChanges: 0,
    falsePositives: 1,
  });

  assert.equal(score.security, 100);
  assert.equal(score.availability, 18);
  assert.ok(score.falsePositiveImpact < 50);
  assert.ok(score.total < 80);
});
