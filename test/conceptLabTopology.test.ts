import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyKeyboardPlacementKey,
  assessBackupBuild,
  assessMeshBuild,
  assessReroute,
  isRackDeviceVisible,
  portCanvasPoint,
  portOffset,
} from '../src/client/simulator/conceptLabTopology.ts';
import { CONCEPT_LABS } from '../src/client/simulator/conceptLevels.ts';
import { NetworkSimulator } from '../src/client/simulator/engine.ts';
import type { NetworkConnection, NetworkPacket, NetworkState } from '../src/client/simulator/models.ts';

const link = (id: string, fromPortId: string, toPortId: string, latencyMs = 2): NetworkConnection => ({
  id, fromPortId, toPortId, latencyMs, status: 'up', capacityMbps: 1000, cost: 25,
});

const packet = (state: NetworkState, sourceDeviceId: string, destinationDeviceId: string): NetworkPacket => {
  const source = state.devices.find((device) => device.id === sourceDeviceId)!;
  const destination = state.devices.find((device) => device.id === destinationDeviceId)!;
  return {
    id: 'topology-test', sourceDeviceId, destinationDeviceId,
    sourceIp: source.config.ipAddress, destinationIp: destination.config.ipAddress,
    protocol: 'icmp', destinationPort: 0, vlan: 10, trafficClass: 'legitimate', label: 'PATH TEST',
  };
};

const backupState = (): NetworkState => ({
  devices: structuredClone(CONCEPT_LABS['easy-2']!.devices),
  connections: [
    link('primary-a', 'backup-a:p1', 'primary-switch:p1', 2),
    link('primary-b', 'primary-switch:p2', 'backup-b:p1', 2),
    link('backup-a-link', 'backup-a:p2', 'backup-switch:p1', 3),
    link('backup-b-link', 'backup-switch:p2', 'backup-b:p2', 3),
  ],
});

const meshState = (): NetworkState => ({
  devices: structuredClone(CONCEPT_LABS['easy-3']!.devices),
  connections: [
    link('mesh-a-b', 'mesh-a:p1', 'mesh-b:p1'),
    link('mesh-a-c', 'mesh-a:p2', 'mesh-c:p1'),
    link('mesh-b-d', 'mesh-b:p2', 'mesh-d:p1'),
    link('mesh-c-d', 'mesh-c:p2', 'mesh-d:p2'),
  ],
});

test('port badges use fixed right, lower-left, and upper-left anchors', () => {
  assert.deepEqual(portOffset(3, 0), { x: 52, y: 0 });
  assert.deepEqual(portOffset(3, 1), { x: -42, y: 28 });
  assert.deepEqual(portOffset(3, 2), { x: -42, y: -28 });
});

test('cable endpoints derive from the displayed port coordinate and move with the node', () => {
  const device = structuredClone(CONCEPT_LABS['easy-3']!.devices[0]!);
  const layout = { x: 200, y: 100, w: 800, h: 600 };
  const before = portCanvasPoint(device, 1, layout);
  device.x += 0.1;
  device.y += 0.05;
  const after = portCanvasPoint(device, 1, layout);
  assert.deepEqual(after, { x: before.x + 80, y: before.y + 30 });
});

test('keyboard equipment placement selects, moves, and commits only on confirmation', () => {
  const placed = new Set<string>();
  const initial = { selectedDeviceId: '', x: 0.43, y: 0.7 };
  assert.equal(isRackDeviceVisible(placed, 'backup-switch'), true);
  const selected = applyKeyboardPlacementKey(initial, 'Enter', 'backup-switch');
  assert.equal(selected.selectedDeviceId, 'backup-switch');
  assert.equal(selected.commit, false);
  assert.equal(isRackDeviceVisible(placed, 'backup-switch'), true);
  const moved = applyKeyboardPlacementKey(selected, 'ArrowRight', 'backup-switch');
  assert.equal(moved.x, 0.47);
  assert.equal(moved.commit, false);
  assert.equal(isRackDeviceVisible(placed, 'backup-switch'), true);
  const committed = applyKeyboardPlacementKey(moved, ' ', 'backup-switch');
  assert.equal(committed.commit, true);
  placed.add(committed.selectedDeviceId);
  assert.equal(isRackDeviceVisible(placed, 'backup-switch'), false);
});

test('backup topology requires a physically independent switch path', () => {
  const valid = backupState();
  assert.equal(assessBackupBuild(valid, 100).valid, true);
  valid.connections[3] = link('shared-device', 'backup-switch:p2', 'primary-switch:p2', 3);
  assert.equal(assessBackupBuild(valid, 100).valid, false);
});

test('the simulator rejects a second cable on an occupied physical port', () => {
  const state = backupState();
  const simulator = new NetworkSimulator(state);
  const result = simulator.addConnection(link('duplicate-port', 'backup-a:p1', 'backup-switch:p1'));
  assert.equal(result.ok, false);
  assert.match(result.reason, /already connected/);
});

test('backup traffic changes from the primary switch to the backup switch after failure', () => {
  const state = backupState();
  const simulator = new NetworkSimulator(state);
  const testPacket = packet(state, 'backup-a', 'backup-b');
  const baseline = simulator.simulate(testPacket);
  assert.deepEqual(baseline.path, ['backup-a', 'primary-switch', 'backup-b']);
  simulator.setConnectionStatus('primary-b', 'down');
  const recovery = simulator.simulate(testPacket);
  assert.deepEqual(recovery.path, ['backup-a', 'backup-switch', 'backup-b']);
  assert.equal(assessReroute('redundancy', state, baseline, recovery, 'primary-b', 100).valid, true);
});

test('mesh reroutes A-B-D to A-C-D and excludes the failed B-D link', () => {
  const state = meshState();
  assert.equal(assessMeshBuild(state, 125).valid, true);
  assert.equal(state.connections.reduce((total, connection) => total + connection.cost, 0), 100);
  const simulator = new NetworkSimulator(state);
  const testPacket = packet(state, 'mesh-a', 'mesh-d');
  const baseline = simulator.simulate(testPacket);
  assert.deepEqual(baseline.path, ['mesh-a', 'mesh-b', 'mesh-d']);
  simulator.setConnectionStatus('mesh-b-d', 'down');
  const recovery = simulator.simulate(testPacket);
  assert.deepEqual(recovery.path, ['mesh-a', 'mesh-c', 'mesh-d']);
  assert.equal(recovery.connectionPath.includes('mesh-b-d'), false);
  assert.equal(assessReroute('mesh', state, baseline, recovery, 'mesh-b-d', 125).valid, true);
});

test('invalid mesh links and an over-budget topology cannot pass assessment', () => {
  const state = meshState();
  state.connections.pop();
  assert.equal(assessMeshBuild(state, 125).valid, false);
  state.connections.push(link('wrong-link', 'mesh-c:p2', 'mesh-b:p3'));
  state.connections.push(link('extra-link', 'mesh-a:p3', 'mesh-d:p3'));
  assert.equal(assessMeshBuild(state, 100).valid, false);
});
