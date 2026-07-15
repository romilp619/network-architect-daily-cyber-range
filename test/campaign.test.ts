import assert from 'node:assert/strict';
import test from 'node:test';
import { CAMPAIGN_MISSIONS, missionById, missionsFor } from '../src/client/simulator/campaign.ts';
import { CONCEPT_LABS, conceptLabById } from '../src/client/simulator/conceptLevels.ts';

test('campaign exposes ten visible cards for every difficulty', () => {
  assert.equal(CAMPAIGN_MISSIONS.length, 30);
  assert.equal(missionsFor('easy').length, 10);
  assert.equal(missionsFor('medium').length, 10);
  assert.equal(missionsFor('hard').length, 10);
});

test('only implemented Easy and Medium missions are marked playable', () => {
  const playable = CAMPAIGN_MISSIONS.filter((mission) => mission.availability === 'playable');
  assert.deepEqual(playable.map((mission) => mission.id), [
    'easy-1', 'easy-2', 'easy-3', 'easy-4', 'easy-5', 'easy-6',
    'medium-1', 'medium-2', 'medium-3',
  ]);
  assert.equal(missionById('easy-7')?.availability, 'coming-soon');
  assert.equal(missionById('medium-4')?.availability, 'coming-soon');
});

test('Easy Labs 2 through 6 use distinct configuration-driven lab definitions', () => {
  const labs = Object.values(CONCEPT_LABS);
  assert.equal(labs.length, 5);
  assert.deepEqual(labs.map((lab) => lab.kind), ['redundancy', 'mesh', 'subnet', 'vlan', 'routing']);
  for (const id of ['easy-2', 'easy-3', 'easy-4', 'easy-5', 'easy-6']) {
    const lab = conceptLabById(id);
    assert.ok(lab, `${id} should have a level definition`);
    assert.ok(lab.devices.length >= 3);
    assert.ok(lab.objectives.length >= 3);
  }
});
