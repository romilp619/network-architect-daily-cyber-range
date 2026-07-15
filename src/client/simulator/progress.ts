import { missionById, TESTING_UNLOCK_ALL_PLAYABLE_LABS } from './campaign.ts';
import type { MissionProgress } from './campaign.ts';

export type LevelRunState = 'not_started' | 'in_progress' | 'completed' | 'abandoned';

export type CampaignProgress = {
  version: 1;
  completedLevelIds: string[];
  bestScores: Record<string, MissionProgress>;
  runStates: Record<string, LevelRunState>;
};

export type SavedRun<T = unknown> = {
  levelId: string;
  phase: string;
  levelState: T;
  runState: 'in_progress';
  savedAt: number;
};

export type CompletionInput = {
  levelId: string;
  score: number;
  metrics: {
    security: number;
    availability: number;
    cost: number;
    stars: number;
  };
  completedAt?: number;
};

export type MissionAccess = {
  allowed: boolean;
  reason: string;
};

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const CAMPAIGN_KEY = 'network-architect-campaign-progress-v1';
const SAVED_RUNS_KEY = 'network-architect-saved-runs-v1';
const LEGACY_RESULTS_KEY = 'network-architect-mission-results-v2';
const LEGACY_STAR_RESULT_KEY = 'network-architect-star-result';
const LEGACY_STAR_DRAFT_KEY = 'network-architect-star-draft';
export const PROGRESS_CHANGED_EVENT = 'network-architect-progress-changed';

const emptyCampaign = (): CampaignProgress => ({
  version: 1,
  completedLevelIds: [],
  bestScores: {},
  runStates: {},
});

const safeParse = (value: string | null): unknown => {
  if (!value) return undefined;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const normalizeMissionProgress = (value: unknown): MissionProgress | undefined => {
  if (!isRecord(value) || value.completed !== true || typeof value.bestScore !== 'number') return undefined;
  const progress: MissionProgress = {
    completed: true,
    bestScore: value.bestScore,
    stars: typeof value.stars === 'number' ? value.stars : 1,
    security: typeof value.security === 'number' ? value.security : 0,
    availability: typeof value.availability === 'number' ? value.availability : 0,
    cost: typeof value.cost === 'number' ? value.cost : 0,
    attempts: typeof value.attempts === 'number' ? value.attempts : 1,
    updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : Date.now(),
  };
  return typeof value.completedAt === 'number' ? { ...progress, completedAt: value.completedAt } : progress;
};

const normalizeCampaign = (value: unknown): CampaignProgress | undefined => {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.completedLevelIds) || !isRecord(value.bestScores)) {
    return undefined;
  }
  const bestScores: Record<string, MissionProgress> = {};
  for (const [levelId, rawResult] of Object.entries(value.bestScores)) {
    const result = normalizeMissionProgress(rawResult);
    if (result) bestScores[levelId] = result;
  }
  const completedLevelIds = [...new Set(value.completedLevelIds.filter((id): id is string => (
    typeof id === 'string' && bestScores[id]?.completed === true
  )))];
  const runStates: Record<string, LevelRunState> = {};
  if (isRecord(value.runStates)) {
    for (const [levelId, state] of Object.entries(value.runStates)) {
      if (state === 'not_started' || state === 'in_progress' || state === 'completed' || state === 'abandoned') {
        runStates[levelId] = state;
      }
    }
  }
  completedLevelIds.forEach((levelId) => { runStates[levelId] = 'completed'; });
  return { version: 1, completedLevelIds, bestScores, runStates };
};

const browserStorage = (): StorageLike | undefined => {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
};

const notifyProgressChanged = (levelId: string): void => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(PROGRESS_CHANGED_EVENT, { detail: { levelId } }));
};

export const createProgressRepository = (storage: StorageLike) => {
  const writeCampaign = (campaign: CampaignProgress): void => {
    storage.setItem(CAMPAIGN_KEY, JSON.stringify(campaign));
  };

  const migrateCampaign = (): CampaignProgress => {
    const campaign = emptyCampaign();
    const legacyMap = safeParse(storage.getItem(LEGACY_RESULTS_KEY));
    if (isRecord(legacyMap)) {
      for (const [levelId, value] of Object.entries(legacyMap)) {
        const result = normalizeMissionProgress(value);
        if (!result) continue;
        campaign.bestScores[levelId] = result;
        campaign.completedLevelIds.push(levelId);
        campaign.runStates[levelId] = 'completed';
      }
    }
    const legacyStar = normalizeMissionProgress(safeParse(storage.getItem(LEGACY_STAR_RESULT_KEY)));
    if (legacyStar && !campaign.bestScores['easy-1']) {
      campaign.bestScores['easy-1'] = legacyStar;
      campaign.completedLevelIds.push('easy-1');
      campaign.runStates['easy-1'] = 'completed';
    }
    campaign.completedLevelIds = [...new Set(campaign.completedLevelIds)];
    if (campaign.completedLevelIds.length > 0) writeCampaign(campaign);
    return campaign;
  };

  const loadCampaign = (): CampaignProgress =>
    normalizeCampaign(safeParse(storage.getItem(CAMPAIGN_KEY))) ?? migrateCampaign();

  const readSavedRuns = (): Record<string, SavedRun> => {
    const parsed = safeParse(storage.getItem(SAVED_RUNS_KEY));
    if (!isRecord(parsed)) return {};
    const runs: Record<string, SavedRun> = {};
    for (const [levelId, rawRun] of Object.entries(parsed)) {
      if (!isRecord(rawRun) || rawRun.runState !== 'in_progress' || typeof rawRun.phase !== 'string') continue;
      runs[levelId] = {
        levelId,
        phase: rawRun.phase,
        levelState: rawRun.levelState,
        runState: 'in_progress',
        savedAt: typeof rawRun.savedAt === 'number' ? rawRun.savedAt : Date.now(),
      };
    }
    return runs;
  };

  const writeSavedRuns = (runs: Record<string, SavedRun>): void => {
    storage.setItem(SAVED_RUNS_KEY, JSON.stringify(runs));
  };

  const clearSavedRun = (levelId: string): void => {
    const runs = readSavedRuns();
    if (runs[levelId]) {
      delete runs[levelId];
      writeSavedRuns(runs);
    }
    if (levelId === 'easy-1') storage.removeItem(LEGACY_STAR_DRAFT_KEY);
  };

  const completeLevel = (input: CompletionInput): MissionProgress => {
    const campaign = loadCampaign();
    const previous = campaign.bestScores[input.levelId];
    const completedAt = previous?.completedAt ?? input.completedAt ?? Date.now();
    const candidate: MissionProgress = {
      completed: true,
      bestScore: input.score,
      stars: input.metrics.stars,
      security: input.metrics.security,
      availability: input.metrics.availability,
      cost: input.metrics.cost,
      attempts: Math.max(1, previous?.attempts ?? 1),
      updatedAt: Date.now(),
      completedAt,
    };
    const best = previous && previous.bestScore > candidate.bestScore
      ? { ...previous, completed: true, completedAt }
      : candidate;
    campaign.bestScores[input.levelId] = best;
    if (!campaign.completedLevelIds.includes(input.levelId)) campaign.completedLevelIds.push(input.levelId);
    campaign.runStates[input.levelId] = 'completed';
    writeCampaign(campaign);
    clearSavedRun(input.levelId);
    return best;
  };

  const saveRun = <T>(levelId: string, phase: string, levelState: T): SavedRun<T> | undefined => {
    if (loadCampaign().completedLevelIds.includes(levelId)) return undefined;
    const runs = readSavedRuns();
    const run: SavedRun<T> = { levelId, phase, levelState, runState: 'in_progress', savedAt: Date.now() };
    runs[levelId] = run;
    writeSavedRuns(runs);
    const campaign = loadCampaign();
    campaign.runStates[levelId] = 'in_progress';
    writeCampaign(campaign);
    return run;
  };

  const loadSavedRun = <T>(levelId: string): SavedRun<T> | undefined => {
    if (loadCampaign().completedLevelIds.includes(levelId)) {
      clearSavedRun(levelId);
      return undefined;
    }
    return readSavedRuns()[levelId] as SavedRun<T> | undefined;
  };

  const abandonRun = (levelId: string): void => {
    clearSavedRun(levelId);
    const campaign = loadCampaign();
    if (!campaign.completedLevelIds.includes(levelId)) {
      campaign.runStates[levelId] = 'abandoned';
      writeCampaign(campaign);
    }
  };

  const runState = (levelId: string): LevelRunState => {
    if (loadCampaign().completedLevelIds.includes(levelId)) return 'completed';
    if (readSavedRuns()[levelId]) return 'in_progress';
    return loadCampaign().runStates[levelId] ?? 'not_started';
  };

  const clearAll = (confirmed: boolean): boolean => {
    if (!confirmed) return false;
    storage.removeItem(CAMPAIGN_KEY);
    storage.removeItem(SAVED_RUNS_KEY);
    storage.removeItem(LEGACY_RESULTS_KEY);
    storage.removeItem(LEGACY_STAR_RESULT_KEY);
    storage.removeItem(LEGACY_STAR_DRAFT_KEY);
    return true;
  };

  return { loadCampaign, completeLevel, saveRun, loadSavedRun, clearSavedRun, abandonRun, runState, clearAll };
};

const withRepository = <T>(fallback: T, action: (repository: ReturnType<typeof createProgressRepository>) => T): T => {
  const storage = browserStorage();
  if (!storage) return fallback;
  try {
    return action(createProgressRepository(storage));
  } catch {
    return fallback;
  }
};

export const loadCampaignProgress = (): CampaignProgress =>
  withRepository(emptyCampaign(), (repository) => repository.loadCampaign());

export const loadMissionProgress = (): Record<string, MissionProgress> =>
  loadCampaignProgress().bestScores;

export const completeLevel = (input: CompletionInput): MissionProgress => {
  const fallback: MissionProgress = {
    completed: true,
    bestScore: input.score,
    stars: input.metrics.stars,
    security: input.metrics.security,
    availability: input.metrics.availability,
    cost: input.metrics.cost,
    attempts: 1,
    updatedAt: Date.now(),
    completedAt: input.completedAt ?? Date.now(),
  };
  const result = withRepository(fallback, (repository) => repository.completeLevel(input));
  notifyProgressChanged(input.levelId);
  return result;
};

export const saveMissionProgress = (missionId: string, result: MissionProgress): MissionProgress =>
  completeLevel({
    levelId: missionId,
    score: result.bestScore,
    metrics: {
      security: result.security,
      availability: result.availability,
      cost: result.cost,
      stars: result.stars,
    },
    ...(typeof result.completedAt === 'number' ? { completedAt: result.completedAt } : {}),
  });

export const saveLevelRun = <T>(levelId: string, phase: string, levelState: T): SavedRun<T> | undefined =>
  withRepository(undefined, (repository) => repository.saveRun(levelId, phase, levelState));

export const loadSavedRun = <T>(levelId: string): SavedRun<T> | undefined =>
  withRepository(undefined, (repository) => repository.loadSavedRun<T>(levelId));

export const clearSavedRun = (levelId: string): void => {
  withRepository(undefined, (repository) => repository.clearSavedRun(levelId));
};

export const abandonLevelRun = (levelId: string): void => {
  withRepository(undefined, (repository) => repository.abandonRun(levelId));
};

export const levelRunState = (levelId: string): LevelRunState =>
  withRepository<LevelRunState>('not_started', (repository) => repository.runState(levelId));

export const missionAccessFor = (levelId: string, completedLevelIds: string[]): MissionAccess => {
  const mission = missionById(levelId);
  if (!mission) return { allowed: false, reason: 'That mission does not exist.' };
  if (mission.availability !== 'playable') return { allowed: false, reason: `${mission.title} is coming soon.` };
  if (!mission.unlockAfter) return { allowed: true, reason: '' };
  if (completedLevelIds.includes(mission.unlockAfter)) return { allowed: true, reason: '' };
  const prerequisite = missionById(mission.unlockAfter);
  return {
    allowed: false,
    reason: `Complete ${prerequisite?.title ?? 'the previous lab'} to unlock ${mission.title}.`,
  };
};

export const missionAccess = (levelId: string): MissionAccess => {
  const mission = missionById(levelId);
  if (TESTING_UNLOCK_ALL_PLAYABLE_LABS && mission?.availability === 'playable') {
    return { allowed: true, reason: '' };
  }
  return missionAccessFor(levelId, loadCampaignProgress().completedLevelIds);
};

export const clearMissionProgress = (confirmed = false): boolean =>
  withRepository(false, (repository) => repository.clearAll(confirmed));
