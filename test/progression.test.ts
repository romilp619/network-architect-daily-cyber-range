import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createProgressRepository,
  missionAccessFor,
  type CompletionInput,
  type StorageLike,
} from '../src/client/simulator/progress.ts';

class MemoryStorage implements StorageLike {
  private values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

const completion = (score = 87, completedAt = 1_720_000_000_000): CompletionInput => ({
  levelId: 'easy-1',
  score,
  metrics: { security: 92, availability: 84, cost: 76, stars: score >= 90 ? 3 : score >= 72 ? 2 : 1 },
  completedAt,
});

test('1. fresh progress has no completions, scores, or run states', () => {
  const repository = createProgressRepository(new MemoryStorage());
  assert.deepEqual(repository.loadCampaign(), { version: 1, completedLevelIds: [], bestScores: {}, runStates: {} });
});

test('2. saving a run records an explicit in-progress state', () => {
  const repository = createProgressRepository(new MemoryStorage());
  repository.saveRun('easy-1', 'diagnose', { evidence: ['packet-loss'] });
  assert.equal(repository.runState('easy-1'), 'in_progress');
  assert.equal(repository.loadSavedRun<{ evidence: string[] }>('easy-1')?.phase, 'diagnose');
});

test('3. saving halfway does not mark the mission complete', () => {
  const repository = createProgressRepository(new MemoryStorage());
  repository.saveRun('easy-1', 'repair', { replacementPlaced: false });
  assert.equal(repository.loadCampaign().completedLevelIds.includes('easy-1'), false);
});

test('4. abandoning a run removes its draft and records abandoned', () => {
  const repository = createProgressRepository(new MemoryStorage());
  repository.saveRun('easy-1', 'connect', { cables: 2 });
  repository.abandonRun('easy-1');
  assert.equal(repository.loadSavedRun('easy-1'), undefined);
  assert.equal(repository.runState('easy-1'), 'abandoned');
});

test('5. authoritative completion marks the stable level ID completed', () => {
  const repository = createProgressRepository(new MemoryStorage());
  const result = repository.completeLevel(completion());
  assert.equal(result.completed, true);
  assert.deepEqual(repository.loadCampaign().completedLevelIds, ['easy-1']);
  assert.equal(repository.runState('easy-1'), 'completed');
});

test('6. completion clears the saved in-progress run', () => {
  const repository = createProgressRepository(new MemoryStorage());
  repository.saveRun('easy-1', 'verify', { ready: true });
  repository.completeLevel(completion());
  assert.equal(repository.loadSavedRun('easy-1'), undefined);
});

test('7. repeated completion is idempotent', () => {
  const repository = createProgressRepository(new MemoryStorage());
  const first = repository.completeLevel(completion());
  const second = repository.completeLevel(completion());
  assert.equal(second.bestScore, first.bestScore);
  assert.equal(second.attempts, first.attempts);
  assert.equal(repository.loadCampaign().completedLevelIds.length, 1);
});

test('8. a lower replay score never replaces the best result', () => {
  const repository = createProgressRepository(new MemoryStorage());
  repository.completeLevel(completion(94));
  const replay = repository.completeLevel(completion(61));
  assert.equal(replay.bestScore, 94);
  assert.equal(replay.stars, 3);
});

test('9. a higher replay score replaces the best metrics', () => {
  const repository = createProgressRepository(new MemoryStorage());
  repository.completeLevel(completion(74));
  const replay = repository.completeLevel({
    ...completion(96),
    metrics: { security: 99, availability: 95, cost: 88, stars: 3 },
  });
  assert.equal(replay.bestScore, 96);
  assert.equal(replay.security, 99);
});

test('10. replay preserves the original completion timestamp', () => {
  const repository = createProgressRepository(new MemoryStorage());
  repository.completeLevel(completion(80, 1000));
  const replay = repository.completeLevel(completion(95, 2000));
  assert.equal(replay.completedAt, 1000);
});

test('11. stale saves cannot recreate a draft after official completion', () => {
  const repository = createProgressRepository(new MemoryStorage());
  repository.completeLevel(completion());
  assert.equal(repository.saveRun('easy-1', 'diagnose', { stale: true }), undefined);
  assert.equal(repository.loadSavedRun('easy-1'), undefined);
});

test('12. legacy mission-result maps migrate into the campaign document', () => {
  const storage = new MemoryStorage();
  storage.setItem('network-architect-mission-results-v2', JSON.stringify({
    'easy-1': { completed: true, bestScore: 82, stars: 2, security: 80, availability: 84, cost: 78, attempts: 1, updatedAt: 100 },
  }));
  const campaign = createProgressRepository(storage).loadCampaign();
  assert.deepEqual(campaign.completedLevelIds, ['easy-1']);
  assert.equal(campaign.bestScores['easy-1']?.bestScore, 82);
});

test('13. legacy star results migrate to the stable easy-1 ID', () => {
  const storage = new MemoryStorage();
  storage.setItem('network-architect-star-result', JSON.stringify({
    completed: true, bestScore: 89, stars: 2, security: 91, availability: 86, cost: 73,
  }));
  const campaign = createProgressRepository(storage).loadCampaign();
  assert.equal(campaign.bestScores['easy-1']?.bestScore, 89);
  assert.equal(campaign.runStates['easy-1'], 'completed');
});

test('14. corrupt persisted JSON falls back to an empty campaign', () => {
  const storage = new MemoryStorage();
  storage.setItem('network-architect-campaign-progress-v1', '{broken');
  assert.deepEqual(createProgressRepository(storage).loadCampaign().completedLevelIds, []);
});

test('15. clearing game data requires explicit confirmation', () => {
  const storage = new MemoryStorage();
  const repository = createProgressRepository(storage);
  repository.completeLevel(completion());
  assert.equal(repository.clearAll(false), false);
  assert.equal(repository.runState('easy-1'), 'completed');
});

test('16. confirmed clear removes completion and saved-run data', () => {
  const storage = new MemoryStorage();
  const repository = createProgressRepository(storage);
  repository.saveRun('easy-2', 'build', { links: 1 });
  repository.completeLevel(completion());
  assert.equal(repository.clearAll(true), true);
  assert.deepEqual(repository.loadCampaign().completedLevelIds, []);
  assert.equal(repository.loadSavedRun('easy-2'), undefined);
});

test('17. Easy Lab 2 access changes immediately after Easy Lab 1 completion', () => {
  assert.equal(missionAccessFor('easy-2', []).allowed, false);
  assert.deepEqual(missionAccessFor('easy-2', ['easy-1']), { allowed: true, reason: '' });
});

test('18. coming-soon and unknown missions are route protected', () => {
  assert.match(missionAccessFor('easy-7', ['easy-6']).reason, /coming soon/i);
  assert.match(missionAccessFor('missing-level', []).reason, /does not exist/i);
});
