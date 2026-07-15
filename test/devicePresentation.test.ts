import assert from 'node:assert/strict';
import test from 'node:test';
import { deviceArchetype, deviceKindForArchetype, devicePresentation, portOffsets } from '../src/client/simulator/devicePresentation.ts';
import { createDevice } from '../src/client/simulator/levels.ts';

test('visually similar engine kinds resolve to distinct device archetypes', () => {
  const firewall = createDevice('fw-1', 'Firewall 1', 'firewall', 0.5, 0.5, 4, '10.0.0.1');
  const ips = createDevice('ips-1', 'IPS 1', 'firewall', 0.5, 0.5, 2, '10.0.0.2');
  const ids = createDevice('ids-1', 'IDS Sensor 1', 'monitor', 0.5, 0.5, 2, '10.0.0.3');
  const monitor = createDevice('monitor-1', 'Network Monitor 1', 'monitor', 0.5, 0.5, 3, '10.0.0.4');

  assert.equal(deviceArchetype(firewall), 'firewall');
  assert.equal(deviceArchetype(ips), 'ips');
  assert.equal(deviceArchetype(ids), 'ids');
  assert.equal(deviceArchetype(monitor), 'monitor');
});

test('device profiles expose stable readable dimensions and roles', () => {
  const router = createDevice('router-1', 'Router 1', 'router', 0.5, 0.5, 4, '10.0.0.1');
  const profile = devicePresentation(router);
  assert.equal(profile.archetype, 'router');
  assert.equal(profile.shortLabel, 'RTR');
  assert.ok(profile.width >= 80);
  assert.match(profile.description, /routing/i);
});

test('switch ports line up on physical edges instead of orbiting the icon', () => {
  const device = createDevice('switch-1', 'Managed Switch 1', 'switch', 0.5, 0.5, 6, '');
  const offsets = portOffsets(device);
  assert.equal(offsets.length, 6);
  assert.equal(new Set(offsets.map((offset) => offset.y)).size, 2);
  assert.equal(offsets[0]!.y, -offsets[3]!.y);
});

test('firewall interfaces use outside, inside, DMZ, and management sides', () => {
  const firewall = createDevice('firewall-1', 'Firewall 1', 'firewall', 0.5, 0.5, 4, '10.0.0.1');
  const offsets = portOffsets(firewall);
  assert.ok(offsets[0]!.x < 0);
  assert.ok(offsets[1]!.x > 0);
  assert.ok(offsets[2]!.y > 0);
  assert.ok(offsets[3]!.y < 0);
});

test('device archetypes map back to compatible simulation kinds', () => {
  assert.equal(deviceKindForArchetype('managed-switch'), 'switch');
  assert.equal(deviceKindForArchetype('ips'), 'firewall');
  assert.equal(deviceKindForArchetype('ids'), 'monitor');
  assert.equal(deviceKindForArchetype('database'), 'server');
});
