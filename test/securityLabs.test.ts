import assert from 'node:assert/strict';
import test from 'node:test';
import { NetworkSimulator } from '../src/client/simulator/engine.ts';
import { securityLabById } from '../src/client/simulator/securityLevels.ts';
import type { FirewallRule, NetworkPacket, SecurityFlowTest } from '../src/client/simulator/models.ts';

const packetFor = (simulator: NetworkSimulator, flow: SecurityFlowTest): NetworkPacket => {
  const source = simulator.device(flow.sourceDeviceId);
  const destination = simulator.device(flow.destinationDeviceId);
  assert.ok(source);
  assert.ok(destination);
  return {
    id: `test-${flow.id}`,
    sourceDeviceId: source.id,
    destinationDeviceId: destination.id,
    sourceIp: source.config.ipAddress,
    destinationIp: destination.config.ipAddress,
    protocol: flow.protocol,
    destinationPort: flow.destinationPort,
    vlan: source.config.accessVlan,
    trafficClass: flow.trafficClass,
    label: flow.label,
  };
};

const firewallSimulator = (missionId: 'medium-1' | 'medium-2'): { simulator: NetworkSimulator; policyId: string; flows: SecurityFlowTest[] } => {
  const definition = securityLabById(missionId);
  assert.ok(definition);
  const simulator = new NetworkSimulator({
    devices: structuredClone(definition.devices),
    connections: structuredClone(definition.connections),
  });
  const rules = definition.policyOptions
    .filter((option) => option.rule && !option.id.includes('any'))
    .map((option, index) => ({ ...option.rule!, order: (index + 1) * 10 } satisfies FirewallRule));
  simulator.setFirewallRules(definition.policyDeviceId, rules, 'block');
  return { simulator, policyId: definition.policyDeviceId, flows: definition.flowTests };
};

test('Firewall Foundations permits HTTPS and app data while blocking direct database access', () => {
  const { simulator, flows } = firewallSimulator('medium-1');
  for (const flow of flows) {
    const result = simulator.simulate(packetFor(simulator, flow));
    assert.equal(result.disposition, flow.expected, `${flow.label}: ${result.reason}`);
  }
});

test('Protect the Database enforces public, application, and database zone policy', () => {
  const { simulator, flows } = firewallSimulator('medium-2');
  for (const flow of flows) {
    const result = simulator.simulate(packetFor(simulator, flow));
    assert.equal(result.disposition, flow.expected, `${flow.label}: ${result.reason}`);
  }
});

test('an allow-any rule at the top defeats later database protection', () => {
  const definition = securityLabById('medium-2');
  assert.ok(definition);
  const simulator = new NetworkSimulator({
    devices: structuredClone(definition.devices),
    connections: structuredClone(definition.connections),
  });
  const unsafe = definition.policyOptions.find((option) => option.id === 'zone-any')?.rule;
  const block = definition.policyOptions.find((option) => option.id === 'zone-block-db')?.rule;
  assert.ok(unsafe);
  assert.ok(block);
  simulator.setFirewallRules(definition.policyDeviceId, [{ ...unsafe, order: 1 }, { ...block, order: 2 }], 'block');
  const attack = definition.flowTests.find((flow) => flow.id === 'zone-attacker-db');
  assert.ok(attack);
  assert.equal(simulator.simulate(packetFor(simulator, attack)).disposition, 'delivered');
});

test('VPN Access requires identity and restricts the tunnel to the admin service', () => {
  const definition = securityLabById('medium-3');
  assert.ok(definition);
  const simulator = new NetworkSimulator({
    devices: structuredClone(definition.devices),
    connections: structuredClone(definition.connections),
  });
  const vpn = simulator.device(definition.policyDeviceId);
  assert.ok(vpn);
  const ssh = definition.flowTests.find((flow) => flow.id === 'vpn-admin-ssh');
  const database = definition.flowTests.find((flow) => flow.id === 'vpn-admin-db');
  assert.ok(ssh);
  assert.ok(database);

  assert.match(simulator.simulate(packetFor(simulator, ssh)).reason, /VPN is disabled/);
  vpn.config.vpnEnabled = true;
  assert.match(simulator.simulate(packetFor(simulator, ssh)).reason, /identity check failed/);
  vpn.config.vpnAuthenticatedDeviceIds = ['remote-admin'];
  vpn.config.vpnAddressPool = '10.99.0.0/24';
  vpn.config.vpnAllowedDestinationPorts = [22];
  assert.equal(simulator.simulate(packetFor(simulator, ssh)).disposition, 'delivered');
  assert.match(simulator.simulate(packetFor(simulator, database)).reason, /least-privilege policy blocked port 5432/);
});
