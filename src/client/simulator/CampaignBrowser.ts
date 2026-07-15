import { Scene } from 'phaser';
import * as Phaser from 'phaser';
import {
  CAMPAIGN_MISSIONS,
  missionsFor,
  TESTING_UNLOCK_ALL_PLAYABLE_LABS,
  type CampaignDifficulty,
  type CampaignMission,
  type MissionProgress,
} from './campaign.ts';
import {
  loadCampaignProgress,
  loadMissionProgress,
  missionAccess,
  PROGRESS_CHANGED_EVENT,
} from './progress.ts';
import {
  clearNetworkUi,
  publishNetworkUi,
  registerNetworkUiActions,
  type CampaignCard,
  type UiAction,
} from '../ui/uiBridge.ts';

const COLORS = { ink: 0x07131d, line: 0x1f5266 };
type BrowserInit = { difficulty?: CampaignDifficulty; notice?: string };

export class CampaignBrowser extends Scene {
  private difficulty: CampaignDifficulty = 'easy';
  private progress: Record<string, MissionProgress> = {};
  private notice = '';

  constructor() {
    super('CampaignBrowser');
  }

  init(data: BrowserInit): void {
    if (data.difficulty) this.difficulty = data.difficulty;
    this.notice = data.notice ?? '';
  }

  create(): void {
    this.progress = loadMissionProgress();
    this.scale.on('resize', this.render, this);
    const refreshProgress = (): void => {
      this.progress = loadMissionProgress();
      this.render();
    };
    window.addEventListener(PROGRESS_CHANGED_EVENT, refreshProgress);
    registerNetworkUiActions((action) => this.handleUiAction(action));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener(PROGRESS_CHANGED_EVENT, refreshProgress);
      clearNetworkUi();
    });
    this.render();
  }

  private handleUiAction(action: UiAction): void {
    if (action.type === 'campaign-difficulty' && typeof action.value === 'string') {
      this.difficulty = action.value as CampaignDifficulty;
      this.notice = '';
      this.render();
    } else if (action.type === 'campaign-launch' && typeof action.value === 'string') {
      const mission = CAMPAIGN_MISSIONS.find((candidate) => candidate.id === action.value);
      if (mission) this.launchMission(mission);
    } else if (action.type === 'campaign-sandbox') {
      this.scene.start('NetworkSandbox');
    }
  }

  private render(): void {
    this.children.removeAll(true);
    this.progress = loadMissionProgress();
    this.drawBackground(this.scale.width, this.scale.height);
    const campaign = loadCampaignProgress();
    const playableIds = CAMPAIGN_MISSIONS.filter((mission) => mission.availability === 'playable').map((mission) => mission.id);
    const completed = playableIds.filter((id) => campaign.completedLevelIds.includes(id)).length;
    const cards: CampaignCard[] = missionsFor(this.difficulty).map((mission) => this.cardFor(mission));
    publishNetworkUi({
      screen: 'campaign',
      difficulty: this.difficulty,
      completion: playableIds.length ? Math.round((completed / playableIds.length) * 100) : 0,
      completed,
      total: playableIds.length,
      cards,
      notice: this.notice,
    });
  }

  private cardFor(mission: CampaignMission): CampaignCard {
    const result = this.progress[mission.id];
    const comingSoon = mission.availability === 'coming-soon';
    const locked = this.isLocked(mission);
    const status: CampaignCard['status'] = result?.completed
      ? 'completed'
      : comingSoon ? 'coming-soon' : locked ? 'locked' : 'playable';
    const card: CampaignCard = {
      id: mission.id,
      number: mission.number,
      title: mission.title,
      concept: mission.concept,
      description: mission.description,
      skills: mission.skills,
      status,
    };
    if (result) {
      card.bestScore = result.bestScore;
      card.stars = result.stars;
    }
    if (status === 'locked') card.lockReason = `Complete ${mission.unlockAfter?.replace('-', ' lab ') ?? 'the previous lab'}`;
    else if (status === 'coming-soon') card.lockReason = 'Coming soon';
    return card;
  }

  private isLocked(mission: CampaignMission): boolean {
    if (TESTING_UNLOCK_ALL_PLAYABLE_LABS && mission.availability === 'playable') return false;
    if (!mission.unlockAfter) return false;
    return this.progress[mission.unlockAfter]?.completed !== true;
  }

  private launchMission(mission: CampaignMission): void {
    const access = missionAccess(mission.id);
    if (!access.allowed) {
      this.notice = access.reason;
      this.render();
      return;
    }
    if (mission.scene === 'star') this.scene.start('StarTopologyLab');
    else if (mission.scene === 'security') this.scene.start('SecurityPolicyLab', { missionId: mission.id });
    else this.scene.start('NetworkConceptLab', { missionId: mission.id });
  }

  private drawBackground(width: number, height: number): void {
    this.cameras.main.setBackgroundColor(COLORS.ink);
    const graphics = this.add.graphics().setDepth(-20);
    graphics.fillStyle(0x061018, 1).fillRect(0, 0, width, height);
    graphics.lineStyle(1, COLORS.line, 0.15);
    const gap = 48;
    for (let x = -height; x < width + height; x += gap) {
      graphics.lineBetween(x, height, x + height, 0);
      graphics.lineBetween(x, 0, x + height, height);
    }
    graphics.fillStyle(0x0d2a3a, 0.28).fillCircle(width * 0.82, height * 0.08, Math.min(width, height) * 0.34);
  }
}
