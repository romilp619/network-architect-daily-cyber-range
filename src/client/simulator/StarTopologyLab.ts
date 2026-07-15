import { Scene } from 'phaser';
import * as Phaser from 'phaser';
import { NetworkSimulator, calculateScore } from './engine.ts';
import { drawDeviceVisual } from './deviceVisuals.ts';
import { portOffsets } from './devicePresentation.ts';
import { createDevice, STAR_TOPOLOGY_LEVEL } from './levels.ts';
import {
  abandonLevelRun,
  clearSavedRun,
  completeLevel,
  loadSavedRun,
  saveLevelRun,
  type LevelRunState,
} from './progress.ts';
import type {
  NetworkConnection,
  NetworkDevice,
  NetworkPort,
  NetworkState,
  ScoreDimensions,
  SimulationResult,
} from './models.ts';
import {
  clearNetworkUi,
  publishNetworkUi,
  registerNetworkUiActions,
  type DetailItem,
  type StarUiState,
  type UiAction,
} from '../ui/uiBridge.ts';

type LabMode = 'guided' | 'challenge' | 'sandbox';
type LabPhase =
  | 'mode'
  | 'introduction'
  | 'place'
  | 'connect'
  | 'test'
  | 'observe'
  | 'failure'
  | 'diagnose'
  | 'repair'
  | 'verify'
  | 'review';
type BottomTab = 'terminal' | 'timeline' | 'history' | 'inspector';
type EvidenceId = 'packet-loss' | 'failed-path' | 'switch-inspection' | 'single-point';
type VisualDeviceStatus = NetworkDevice['status'] | 'warning';
type LabModal = 'none' | 'pause' | 'leave' | 'restart' | 'settings';

type StarLabDraft = {
  version: 1;
  mode: LabMode;
  phase: LabPhase;
  state: NetworkState;
  switchPlaced: boolean;
  replacementUnlocked: boolean;
  replacementPlaced: boolean;
  failureObserved: boolean;
  diagnosisCorrect: boolean;
  recoveryDelivered: boolean;
  selectedDeviceId: string;
  completedObjectives: string[];
  evidence: EvidenceId[];
  hintsUsed: number;
  unnecessaryChanges: number;
  forwardedPackets: number;
  droppedPackets: number;
  switchTemperature: number;
  logs: string[];
  alerts: string[];
  timeline: string[];
  eventHistory: string[];
  startedAt: number;
};

type Layout = {
  top: number;
  left: number;
  right: number;
  bottom: number;
  canvasX: number;
  canvasY: number;
  canvasW: number;
  canvasH: number;
};

type Point = { x: number; y: number };
type PortVisual = { circle: Phaser.GameObjects.Arc; label: Phaser.GameObjects.Text };

const COLORS = {
  ink: 0x07131d,
  panel: 0x0d2230,
  panel2: 0x102c3d,
  line: 0x1f5266,
  cyan: 0x5eead4,
  blue: 0x38bdf8,
  green: 0x62e6a7,
  yellow: 0xf4cf66,
  orange: 0xff9d58,
  red: 0xff5f6d,
  purple: 0xc084fc,
  white: 0xf2f8fb,
  muted: 0x8da7b6,
};

export class StarTopologyLab extends Scene {
  private simulator = new NetworkSimulator({ devices: [], connections: [] });
  private phase: LabPhase = 'mode';
  private mode: LabMode = 'guided';
  private switchPlaced = false;
  private replacementUnlocked = false;
  private replacementPlaced = false;
  private failureObserved = false;
  private selectedDeviceId = '';
  private pendingPortId = '';
  private portPoints = new Map<string, Point>();
  private portVisuals = new Map<string, Phaser.GameObjects.Arc>();
  private devicePortVisuals = new Map<string, PortVisual[]>();
  private connectionVisuals = new Map<string, Phaser.GameObjects.Graphics>();
  private cablePreview: Phaser.GameObjects.Graphics | undefined;
  private logs: string[] = [];
  private alerts: string[] = [];
  private timeline: string[] = [];
  private history: NetworkConnection[][] = [];
  private future: NetworkConnection[][] = [];
  private completedObjectives = new Set<string>();
  private evidence = new Set<EvidenceId>();
  private linkCounter = 0;
  private hintsUsed = 0;
  private unnecessaryChanges = 0;
  private falsePositives = 0;
  private diagnosisCorrect = false;
  private recoveryDelivered = false;
  private testInProgress = false;
  private completionCommitted = false;
  private runState: LevelRunState = 'not_started';
  private completionSeconds = 0;
  private savedBestScore = 0;
  private lastSimulation: SimulationResult | undefined;
  private forwardedPackets = 0;
  private droppedPackets = 0;
  private switchTemperature = 38;
  private bottomTab: BottomTab = 'terminal';
  private bottomCollapsed = false;
  private bottomPanelHeight = 170;
  private eventHistory: string[] = [];
  private recentObjectiveLabel = '';
  private startedAt = 0;
  private score: ScoreDimensions | undefined;
  private simulationSpeed = 1;
  private paused = false;
  private instructorMessage = 'Choose a mode to begin the simulator lab.';
  private modal: LabModal = 'none';
  private modalLayer: Phaser.GameObjects.Container | undefined;

  constructor() {
    super('StarTopologyLab');
  }

  create(): void {
    this.resetLab(false);
    this.scale.on('resize', this.render, this);
    this.input.on('pointermove', this.updateCablePreview, this);
    this.input.on('pointerup', this.cancelCableAfterPointerUp, this);
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.modal === 'none') this.openPauseMenu();
      else if (this.modal === 'pause' || this.modal === 'settings') this.closeModal();
    });
    registerNetworkUiActions((action) => this.handleUiAction(action));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => clearNetworkUi());
    this.render();
  }

  private resetLab(keepMode: boolean): void {
    this.time.removeAllEvents();
    const devices = structuredClone(STAR_TOPOLOGY_LEVEL.devices);
    const state: NetworkState = { devices, connections: [] };
    this.simulator = new NetworkSimulator(state);
    this.phase = keepMode ? 'introduction' : 'mode';
    this.switchPlaced = false;
    this.replacementUnlocked = false;
    this.replacementPlaced = false;
    this.failureObserved = false;
    this.selectedDeviceId = '';
    this.pendingPortId = '';
    this.logs = [];
    this.alerts = [];
    this.timeline = [];
    this.history = [];
    this.future = [];
    this.completedObjectives.clear();
    this.evidence.clear();
    this.linkCounter = 0;
    this.hintsUsed = 0;
    this.unnecessaryChanges = 0;
    this.falsePositives = 0;
    this.diagnosisCorrect = false;
    this.recoveryDelivered = false;
    this.testInProgress = false;
    this.completionCommitted = false;
    this.runState = keepMode ? 'in_progress' : 'not_started';
    this.completionSeconds = 0;
    this.savedBestScore = 0;
    this.lastSimulation = undefined;
    this.forwardedPackets = 0;
    this.droppedPackets = 0;
    this.switchTemperature = 38;
    this.bottomTab = 'terminal';
    this.bottomCollapsed = false;
    this.bottomPanelHeight = 170;
    this.eventHistory = [];
    this.recentObjectiveLabel = '';
    this.startedAt = Date.now();
    this.score = undefined;
    this.simulationSpeed = 1;
    this.paused = false;
    this.instructorMessage = keepMode
      ? 'Four computers need a central connection. Watch one example, then build the star.'
      : 'Choose a mode to begin the simulator lab.';
    this.modal = 'none';
    this.modalLayer = undefined;
  }

  private render(): void {
    this.children.removeAll(true);
    this.tweens.killAll();
    this.portPoints.clear();
    this.portVisuals.clear();
    this.devicePortVisuals.clear();
    this.connectionVisuals.clear();
    this.cablePreview = undefined;
    const layout = this.layout();
    this.drawBackground(layout);
    this.publishUi();
    const legacyUi = false;
    if (this.phase === 'mode') {
      if (legacyUi) this.drawModeMenu(layout);
      return;
    }
    if (legacyUi) this.drawTopBar(layout);
    if (legacyUi) this.drawLeftPanel(layout);
    this.drawCanvas(layout);
    if (legacyUi) this.drawRightPanel(layout);
    if (legacyUi) this.drawBottomPanel(layout);
    if (legacyUi && this.phase === 'introduction') this.drawLearnOverlay(layout);
    if (this.phase === 'review') this.drawReview(layout);
    if (this.modal !== 'none') this.drawModal();
  }

  private handleUiAction(action: UiAction): void {
    if (action.type === 'star-mode' && typeof action.value === 'string') this.startMode(action.value as LabMode);
    else if (action.type === 'star-back') this.requestExit('labs');
    else if (action.type === 'star-home') this.requestExit('home');
    else if (action.type === 'star-pause') this.openPauseMenu();
    else if (action.type === 'star-speed') this.cycleSpeed();
    else if (action.type === 'star-hint') this.showHint();
    else if (action.type === 'star-undo') this.undo();
    else if (action.type === 'star-redo') this.redo();
    else if (action.type === 'star-restart') this.confirmRestart();
    else if (action.type === 'star-settings') this.openSettings();
    else if (action.type === 'star-place-rack' && typeof action.value === 'string') this.placeRackDevice(action.value);
    else if (action.type === 'star-vlan' && typeof action.value === 'number') this.setSwitchVlan(action.value);
    else if (action.type === 'star-run-test') this.runPacketTest(false);
    else if (action.type === 'star-run-verify') this.runPacketTest(true);
    else if (action.type === 'star-toggle-failure') this.toggleSwitchFailure();
    else if (action.type === 'star-tool-ping') this.runDiagnostic('ping');
    else if (action.type === 'star-tool-traceroute') this.runDiagnostic('traceroute');
    else if (action.type === 'star-tool-inspect') this.runDiagnostic('inspect');
    else if (action.type === 'star-bottom-tab' && typeof action.value === 'string') {
      this.bottomTab = action.value as BottomTab;
      this.render();
    } else if (action.type === 'star-bottom-collapse') {
      this.bottomCollapsed = !this.bottomCollapsed;
      this.render();
    } else if (action.type === 'star-begin') {
      this.phase = 'place';
      this.instructorMessage = STAR_TOPOLOGY_LEVEL.hints[0] ?? '';
      this.render();
    }
  }

  private publishUi(): void {
    const state: StarUiState = {
      screen: 'star',
      view: this.phase === 'mode' ? 'mode' : 'lab',
      mode: this.mode,
      phase: this.phaseLabel().toLowerCase(),
      title: STAR_TOPOLOGY_LEVEL.title,
      instruction: this.instructorMessage,
      speed: this.simulationSpeed,
      cableCount: this.simulator.getState().connections.length,
      cableCost: this.simulator.getState().connections.length * 25,
      objectives: this.visibleObjectives().map((objective) => ({
        ...objective,
        complete: this.objectiveComplete(objective.id),
      })),
      alert: this.alerts[0] ?? '',
      bottomTab: this.bottomTab,
      bottomCollapsed: this.bottomCollapsed,
      bottomContent: this.bottomContent(),
      tools: this.availableTools(),
      modal: this.phase === 'introduction' ? 'introduction' : 'none',
    };
    const rackDevice = !this.switchPlaced
      ? { id: 'central-switch', name: 'Core Switch', ports: 4, cost: 25 }
      : this.replacementUnlocked && !this.replacementPlaced
        ? { id: 'replacement-switch', name: 'Replacement Switch', ports: 4, cost: 25 }
        : undefined;
    if (rackDevice) state.rackDevice = rackDevice;
    const selected = this.selectedUi();
    if (selected) state.selected = selected;
    const phaseAction = this.phaseAction();
    if (phaseAction) state.action = phaseAction;
    publishNetworkUi(state);
  }

  private selectedUi(): StarUiState['selected'] | undefined {
    const selected = this.simulator.device(this.selectedDeviceId);
    if (!selected) return undefined;
    const connectedLinks = selected.ports
      .map((port) => this.simulator.connectionForPort(port.id))
      .filter((connection): connection is NetworkConnection => Boolean(connection));
    const physicalConnected = connectedLinks.length > 0;
    const interfaceEnabled = selected.ports.some((port) => port.enabled);
    const forwardingAvailable = selected.status === 'online' && (selected.kind === 'switch'
      ? physicalConnected
      : connectedLinks.some((connection) => {
        const localPortIds = new Set(selected.ports.map((port) => port.id));
        const remotePortId = localPortIds.has(connection.fromPortId) ? connection.toPortId : connection.fromPortId;
        return this.simulator.device(this.simulator.findPort(remotePortId)?.deviceId ?? '')?.status === 'online';
      }));
    const details: DetailItem[] = selected.kind === 'switch'
      ? [
        { label: 'Temperature', value: selected.id === 'central-switch' ? `${this.switchTemperature}°C` : '36°C' },
        { label: 'Cable', value: physicalConnected ? 'Connected' : 'Disconnected' },
        { label: 'Interfaces', value: interfaceEnabled ? 'Enabled' : 'Disabled' },
        { label: 'Forwarding', value: forwardingAvailable ? 'Available' : 'Unavailable' },
        { label: 'Traffic', value: `${this.forwardedPackets} forwarded · ${this.droppedPackets} dropped` },
      ]
      : [
        { label: 'IP address', value: selected.config.ipAddress ?? 'Not set', mono: true },
        { label: 'Subnet mask', value: selected.config.subnetMask ?? 'Not set', mono: true },
        { label: 'VLAN', value: String(selected.config.accessVlan) },
        { label: 'Cable', value: physicalConnected ? 'Connected' : 'Disconnected' },
        { label: 'Forwarding', value: forwardingAvailable ? 'Available' : 'Unavailable' },
      ];
    const selectedStatus = selected.id === 'central-switch' && selected.status === 'degraded' ? 'Warning' : selected.status;
    const result: NonNullable<StarUiState['selected']> = { name: selected.name, status: selectedStatus, details };
    if (selected.kind === 'switch' && (this.phase === 'test' || this.mode === 'sandbox')) result.vlan = selected.config.accessVlan;
    return result;
  }

  private phaseAction(): StarUiState['action'] | undefined {
    if (this.phase === 'test') return { label: this.testInProgress ? 'Packet test running…' : 'Run Ping A → B', type: 'star-run-test', disabled: this.testInProgress };
    if (this.phase === 'verify') return { label: this.testInProgress ? 'Verification running…' : 'Verify A → B', type: 'star-run-verify', disabled: this.testInProgress };
    if (this.mode === 'sandbox' && this.phase !== 'mode') return { label: 'Run A → B test', type: 'star-run-test', disabled: this.testInProgress };
    return undefined;
  }

  private availableTools(): Array<{ label: string; type: string }> {
    const tools: Array<{ label: string; type: string }> = [];
    if (['test', 'diagnose', 'verify'].includes(this.phase)) tools.push({ label: 'Ping A → B', type: 'star-tool-ping' });
    if (this.phase === 'diagnose') {
      tools.push({ label: 'Traceroute', type: 'star-tool-traceroute' });
      tools.push({ label: 'Inspect', type: 'star-tool-inspect' });
    }
    return tools;
  }

  private bottomContent(): string {
    if (this.bottomTab === 'terminal') return this.logs.slice(0, 9).join('\n') || '> Awaiting command';
    if (this.bottomTab === 'timeline') return this.timeline.slice(0, 9).map((line, index) => `${index + 1}. ${line}`).join('\n') || 'No packet events yet.';
    if (this.bottomTab === 'history') return this.eventHistory.slice(0, 9).join('\n') || 'No level events yet.';
    const result = this.lastSimulation;
    return result
      ? `Packet ID: ${result.packet.id}\nSource: ${result.packet.sourceIp}\nDestination: ${result.packet.destinationIp}\nProtocol: ${result.packet.protocol.toUpperCase()}\nPath: ${result.path.map((id) => this.simulator.device(id)?.name ?? id).join(' → ')}\nResult: ${result.disposition.toUpperCase()}\nLatency: ${result.totalLatencyMs}ms${result.disposition === 'delivered' ? '' : `\nDrop reason: ${result.reason}`}`
      : 'Select or run a packet test to inspect its fields and path.';
  }

  private placeRackDevice(deviceId: string): void {
    const layout = this.layout();
    const x = layout.canvasX + layout.canvasW * 0.5;
    const y = layout.canvasY + layout.canvasH * (deviceId === 'replacement-switch' ? 0.28 : 0.5);
    this.commitRackPlacement(deviceId, x, y, layout);
  }

  private layout(): Layout {
    const width = this.scale.width;
    const height = this.scale.height;
    const top = 112;
    const left = width < 1100 ? 174 : 220;
    const right = width < 1100 ? 250 : 300;
    const bottom = this.phase === 'review'
      ? 0
      : this.bottomCollapsed ? 42 : 184;
    return {
      top, left, right, bottom,
      canvasX: left,
      canvasY: top,
      canvasW: Math.max(420, width - left - right),
      canvasH: Math.max(330, height - top - bottom),
    };
  }

  private drawBackground(layout: Layout): void {
    this.cameras.main.setBackgroundColor(COLORS.ink);
    const background = this.add.graphics().setDepth(-20);
    background.fillStyle(0x061018, 1).fillRect(0, 0, this.scale.width, this.scale.height);
    background.lineStyle(1, COLORS.line, 0.17);
    for (let x = layout.canvasX; x < layout.canvasX + layout.canvasW; x += 44) {
      background.lineBetween(x, layout.canvasY, x, layout.canvasY + layout.canvasH);
    }
    for (let y = layout.canvasY; y < layout.canvasY + layout.canvasH; y += 44) {
      background.lineBetween(layout.canvasX, y, layout.canvasX + layout.canvasW, y);
    }
  }

  private drawModeMenu(layout: Layout): void {
    const centerX = this.scale.width / 2;
    this.add.text(centerX, 48, 'NETWORK ARCHITECT SIMULATOR', {
      fontFamily: 'Arial Black, Arial', fontSize: '30px', color: '#f2f8fb',
    }).setOrigin(0.5);
    this.add.text(centerX, 86, 'Build it. Break it. Diagnose it. Restore it.', {
      fontFamily: 'Arial', fontSize: '15px', color: '#5eead4', letterSpacing: 1,
    }).setOrigin(0.5);
    const cards = [
      { mode: 'guided' as const, title: 'GUIDED LEARNING', detail: 'Hints, highlighted ports, and explanations after each action.', color: COLORS.cyan },
      { mode: 'challenge' as const, title: 'CHALLENGE MODE', detail: 'Limited hints. Score rewards fast diagnosis and fewer changes.', color: COLORS.yellow },
      { mode: 'sandbox' as const, title: 'INCIDENT SANDBOX', detail: 'Free cabling, live tests, switch failures, ping, and traceroute.', color: COLORS.purple },
    ];
    const cardW = Math.min(330, (this.scale.width - 100) / 3);
    const gap = 18;
    const startX = centerX - (cardW * 3 + gap * 2) / 2;
    cards.forEach((card, index) => {
      const x = startX + index * (cardW + gap);
      const y = Math.max(150, layout.canvasY + layout.canvasH * 0.16);
      this.add.rectangle(x, y, cardW, 245, COLORS.panel, 0.98).setOrigin(0).setStrokeStyle(2, card.color, 0.7);
      this.add.circle(x + cardW / 2, y + 55, 28, card.color, 0.12).setStrokeStyle(2, card.color, 0.8);
      this.add.text(x + cardW / 2, y + 104, card.title, {
        fontFamily: 'Arial Black, Arial', fontSize: '15px', color: '#f2f8fb', align: 'center',
      }).setOrigin(0.5);
      this.add.text(x + 22, y + 132, card.detail, {
        fontFamily: 'Arial', fontSize: '13px', color: '#a9bfca', align: 'center',
        wordWrap: { width: cardW - 44 }, lineSpacing: 4,
      });
      this.uiButton(x + 22, y + 190, cardW - 44, 40, 'START', () => this.startMode(card.mode), card.color);
    });
    this.uiButton(28, 24, 122, 38, 'CAMPAIGN', () => this.scene.start('CampaignBrowser'), COLORS.line);
    if (this.hasSavedDraft()) {
      this.uiButton(centerX - 120, Math.min(this.scale.height - 74, layout.canvasY + layout.canvasH - 52), 240, 40, 'RESUME SAVED LAB', () => this.restoreDraft(), COLORS.green);
    }
  }

  private startMode(mode: LabMode): void {
    this.mode = mode;
    this.resetLab(true);
    this.runState = 'in_progress';
    if (mode === 'challenge') this.instructorMessage = 'Build the star, prove connectivity, diagnose the failure, and recover quickly.';
    if (mode === 'sandbox') {
      this.phase = 'place';
      this.instructorMessage = 'Sandbox active: place, cable, configure, test, and trigger failures in any order.';
    }
    this.render();
  }

  private drawTopBar(layout: Layout): void {
    this.add.rectangle(0, 0, this.scale.width, layout.top, COLORS.ink, 0.98).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.uiButton(14, 10, 104, 34, '← BACK TO LABS', () => this.requestExit('labs'), COLORS.line);
    this.uiButton(126, 10, 64, 34, 'HOME', () => this.requestExit('home'), COLORS.line);
    this.add.text(204, 20, `Home / Easy Labs / ${STAR_TOPOLOGY_LEVEL.title}`, {
      fontFamily: 'Arial', fontSize: '10px', color: '#7894a1',
    });
    const titleWidth = Math.min(330, this.scale.width * 0.27);
    const controlsWidth = 438;
    const instructionX = titleWidth + 18;
    const instructionWidth = Math.max(220, this.scale.width - instructionX - controlsWidth - 22);
    this.add.text(16, 59, STAR_TOPOLOGY_LEVEL.title.toUpperCase(), {
      fontFamily: 'Arial Black, Arial', fontSize: this.scale.width < 1180 ? '16px' : '20px', color: '#f2f8fb',
    }).setFixedSize(titleWidth - 26, 27);
    this.add.text(16, 91, `${this.mode.toUpperCase()}  ·  ${this.phaseLabel()}`, {
      fontFamily: 'Arial', fontSize: '11px', color: '#5eead4', letterSpacing: 1,
    });
    this.add.text(instructionX, 62, this.instructorMessage, {
      fontFamily: 'Arial', fontSize: this.scale.width < 1180 ? '11px' : '13px', color: '#c4d4dc',
      wordWrap: { width: instructionWidth }, lineSpacing: 4,
    });
    const x = this.scale.width - controlsWidth + 6;
    this.uiButton(x, 64, 58, 40, 'PAUSE', () => this.openPauseMenu(), COLORS.line);
    this.uiButton(x + 63, 64, 52, 40, `SPEED ${this.simulationSpeed}x`, () => this.cycleSpeed(), COLORS.line);
    this.uiButton(x + 120, 64, 52, 40, 'HINT', () => this.showHint(), COLORS.line);
    this.uiButton(x + 177, 64, 54, 40, 'UNDO', () => this.undo(), COLORS.line);
    this.uiButton(x + 236, 64, 54, 40, 'REDO', () => this.redo(), COLORS.line);
    this.uiButton(x + 295, 64, 70, 40, 'RESTART', () => this.confirmRestart(), COLORS.red);
    this.uiButton(x + 370, 64, 58, 40, 'SETTINGS', () => this.openSettings(), COLORS.line);
  }

  private phaseLabel(): string {
    if (this.phase === 'review') return 'COMPLETE';
    if (this.phase === 'place' || this.phase === 'connect' || this.phase === 'introduction') return 'BUILD';
    if (this.phase === 'test') return 'TEST';
    if (this.phase === 'observe' || this.phase === 'failure') return 'OBSERVE';
    if (this.phase === 'diagnose') return 'DIAGNOSE';
    if (this.phase === 'repair') return 'REPAIR';
    if (this.phase === 'verify') return 'VERIFY';
    return 'READY';
  }

  private drawLeftPanel(layout: Layout): void {
    this.add.rectangle(0, layout.top, layout.left, this.scale.height - layout.top - layout.bottom, COLORS.panel, 0.98).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.add.text(14, layout.top + 14, 'DEVICE RACK', { fontFamily: 'Arial Black, Arial', fontSize: '11px', color: '#8da7b6' });
    if (!this.switchPlaced) this.drawRackSwitch(layout, 'central-switch', 'CORE SWITCH');
    else if (this.replacementUnlocked && !this.replacementPlaced) {
      this.drawRackSwitch(layout, 'replacement-switch', 'REPLACEMENT');
    }
    else {
      this.add.text(14, layout.top + 54, 'Core Switch', { fontFamily: 'Arial Black, Arial', fontSize: '13px', color: '#62e6a7' });
      this.add.text(14, layout.top + 76, 'PLACED ON CANVAS', { fontFamily: 'Arial', fontSize: '9px', color: '#7f99a6' });
    }
    this.add.text(14, layout.top + 132, 'CABLES', { fontFamily: 'Arial Black, Arial', fontSize: '11px', color: '#8da7b6' });
    this.add.text(14, layout.top + 154, 'Drag between blue ports.\nUse × on a cable to remove it.', {
      fontFamily: 'Arial', fontSize: '11px', color: '#a9bfca', lineSpacing: 5, wordWrap: { width: layout.left - 28 },
    });
    this.add.text(14, layout.top + 222, 'LINK COST', { fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#8da7b6' });
    this.add.text(14, layout.top + 244, `${this.simulator.getState().connections.length} cables · $${this.simulator.getState().connections.length * 25}`, {
      fontFamily: 'Arial', fontSize: '12px', color: '#f4cf66',
    });
  }

  private drawRackSwitch(layout: Layout, deviceId: string, label: string): void {
    const homeX = layout.left / 2;
    const homeY = layout.top + 83;
    const container = this.drawSwitchGlyph(homeX, homeY, 'online', 0.72);
    this.add.text(homeX, homeY + 48, label, {
      fontFamily: 'Arial Black, Arial', fontSize: '9px', color: deviceId === 'replacement-switch' ? '#f4cf66' : '#8da7b6',
    }).setOrigin(0.5);
    container.setSize(layout.left - 28, 76).setInteractive({ useHandCursor: true });
    this.input.setDraggable(container);
    container.on('dragstart', () => container.setDepth(1000).setScale(1.08));
    container.on('drag', (_pointer: Phaser.Input.Pointer, x: number, y: number) => container.setPosition(x, y));
    container.on('dragend', () => {
      const inside = container.x > layout.canvasX + 70
        && container.x < layout.canvasX + layout.canvasW - 70
        && container.y > layout.canvasY + 70
        && container.y < layout.canvasY + layout.canvasH - 70;
      if (!inside) {
        this.logs.unshift('Switch must be dropped inside the network canvas.');
        this.render();
        return;
      }
      this.commitRackPlacement(deviceId, container.x, container.y, layout);
    });
  }

  private commitRackPlacement(deviceId: string, x: number, y: number, layout: Layout): void {
    const device = this.simulator.device(deviceId);
    if (device) {
      device.x = (x - layout.canvasX) / layout.canvasW;
      device.y = (y - layout.canvasY) / layout.canvasH;
    }
    if (deviceId === 'central-switch') {
      this.switchPlaced = true;
      this.completeObjective('place');
      this.instructorMessage = 'Connect each computer to a different switch port. Drag from one highlighted port to another.';
      this.logs.unshift('Core Switch placed. Four access ports are ready.');
      this.eventHistory.unshift('BUILD · Core Switch placed on the canvas.');
      this.phase = 'connect';
    } else {
      this.replacementPlaced = true;
      this.selectedDeviceId = deviceId;
      this.instructorMessage = 'Replacement installed. Remove the failed links, then reconnect every computer to this switch.';
      this.logs.unshift('Replacement Switch placed. It has no active links yet.');
      this.eventHistory.unshift('REPAIR · Replacement Switch installed.');
      this.phase = 'repair';
    }
    this.render();
  }

  private drawCanvas(layout: Layout): void {
    this.add.rectangle(layout.canvasX, layout.canvasY, layout.canvasW, layout.canvasH, 0x081822, 0.72).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.95);
    this.drawConnections();
    for (const device of this.simulator.getState().devices) {
      if (device.id === 'central-switch' && !this.switchPlaced) continue;
      if (device.id === 'replacement-switch' && !this.replacementPlaced) continue;
      this.drawCanvasDevice(device, layout);
    }
    if (this.phase === 'connect' && this.mode === 'guided' && this.switchPlaced && this.simulator.getState().connections.length === 0) {
      const a = this.portPoints.get('computer-a:p1');
      const switchPort = this.portPoints.get('central-switch:p1');
      if (a && switchPort) {
        const guide = this.add.graphics().setDepth(70);
        guide.lineStyle(3, COLORS.yellow, 0.5).lineBetween(a.x, a.y, switchPort.x, switchPort.y);
      }
    }
    if (this.recentObjectiveLabel) this.drawObjectiveToast(layout);
  }

  private drawCanvasDevice(device: NetworkDevice, layout: Layout): void {
    const x = layout.canvasX + device.x * layout.canvasW;
    const y = layout.canvasY + device.y * layout.canvasH;
    const isSelected = this.selectedDeviceId === device.id;
    const visualStatus: VisualDeviceStatus = device.id === 'central-switch' && device.status === 'degraded'
      ? 'warning'
      : device.status;
    const visual = drawDeviceVisual(this, device, x, y, {
      selected: isSelected,
      label: device.name,
      statusOverride: visualStatus,
    });
    const selection = this.add.circle(x, y, visual.hitRadius, 0xffffff, 0)
      .setStrokeStyle(isSelected ? 2 : 0, COLORS.cyan, isSelected ? 0.65 : 0)
      .setDepth(100)
      .setInteractive({ useHandCursor: true });
    this.input.setDraggable(selection);
    let dragged = false;
    selection.on('dragstart', () => {
      dragged = true;
      this.selectedDeviceId = device.id;
      this.clearCableDrag();
      visual.container.setAlpha(0.82);
      selection.setStrokeStyle(2, COLORS.cyan, 0.9);
    });
    selection.on('drag', (_pointer: Phaser.Input.Pointer, dragX: number, dragY: number) => {
      const nextX = Phaser.Math.Snap.To(Phaser.Math.Clamp(dragX, layout.canvasX + 70, layout.canvasX + layout.canvasW - 70), 10);
      const nextY = Phaser.Math.Snap.To(Phaser.Math.Clamp(dragY, layout.canvasY + 70, layout.canvasY + layout.canvasH - 80), 10);
      device.x = (nextX - layout.canvasX) / layout.canvasW;
      device.y = (nextY - layout.canvasY) / layout.canvasH;
      visual.container.setPosition(nextX, nextY);
      selection.setPosition(nextX, nextY);
      this.moveDevicePorts(device, nextX, nextY);
      this.redrawConnections();
    });
    selection.on('dragend', () => {
      visual.container.setAlpha(1);
      this.logs.unshift(`MOVED · ${device.name} repositioned; attached cables stayed connected.`);
      this.render();
    });
    selection.on('pointerup', () => {
      if (!dragged) this.selectDevice(device.id);
    });
    if (isSelected && this.canRemovePlacedSwitch(device.id)) {
      this.drawSelectedSwitchRemove(visual.container, visual.hitRadius, device.id);
    }
    if (device.id === 'central-switch' && this.switchTemperature >= 70) {
      const heatColor = this.switchTemperature >= 90 ? COLORS.red : COLORS.orange;
      this.add.text(x, y - 70, `${this.switchTemperature}°C`, {
        fontFamily: 'Arial Black, Arial', fontSize: '11px', color: this.switchTemperature >= 90 ? '#ff5f6d' : '#ff9d58',
      }).setOrigin(0.5).setDepth(130);
      const heatRing = this.add.circle(x, y, 67, heatColor, 0).setStrokeStyle(3, heatColor, 0.72).setDepth(45);
      this.tweens.add({ targets: heatRing, scale: 1.12, alpha: 0.2, duration: 620, yoyo: true, repeat: -1 });
      if (this.switchTemperature >= 90) this.drawFailureSparks(x, y);
    }
    this.drawPorts(device, x, y);
  }

  private canRemovePlacedSwitch(deviceId: string): boolean {
    if (this.testInProgress || this.phase === 'review') return false;
    if (deviceId === 'central-switch') return this.switchPlaced && this.phase === 'connect';
    return deviceId === 'replacement-switch' && this.replacementPlaced && this.phase === 'repair';
  }

  private drawSelectedSwitchRemove(
    container: Phaser.GameObjects.Container,
    hitRadius: number,
    deviceId: string,
  ): void {
    const offset = Math.max(48, hitRadius - 4);
    const remove = this.add.container(offset, -offset).setDepth(180);
    const background = this.add.circle(0, 0, 13, COLORS.ink, 0.98).setStrokeStyle(2, COLORS.red, 1);
    const icon = this.add.text(0, -1, '×', {
      fontFamily: 'Arial Black, Arial', fontSize: '17px', color: '#ffffff',
    }).setOrigin(0.5);
    remove.add([background, icon]).setSize(36, 36).setInteractive({ useHandCursor: true });
    container.add(remove);
    this.bindShortPress(remove, () => this.removePlacedSwitch(deviceId), 1.12);
  }

  private removePlacedSwitch(deviceId: string): void {
    if (!this.canRemovePlacedSwitch(deviceId)) return;
    const device = this.simulator.device(deviceId);
    if (!device) return;
    const attached = this.simulator.getState().connections.filter((connection) => {
      const from = this.simulator.findPort(connection.fromPortId);
      const to = this.simulator.findPort(connection.toPortId);
      return from?.deviceId === deviceId || to?.deviceId === deviceId;
    });
    attached.forEach((connection) => this.simulator.removeConnection(connection.id));
    this.selectedDeviceId = '';
    if (deviceId === 'central-switch') {
      this.switchPlaced = false;
      this.completedObjectives.delete('place');
      this.completedObjectives.delete('cable');
      this.phase = 'place';
      this.instructorMessage = 'Core Switch returned to the rack. Drag it back into the highlighted center zone.';
    } else {
      this.replacementPlaced = false;
      this.completedObjectives.delete('repair');
      this.phase = 'repair';
      this.instructorMessage = 'Replacement Switch returned to the rack. Place it again to continue recovery.';
    }
    this.logs.unshift(`${device.name} removed with ${attached.length} attached cable${attached.length === 1 ? '' : 's'}.`);
    this.eventHistory.unshift(`BUILD · ${device.name} returned to the rack.`);
    this.render();
  }

  private drawSwitchGlyph(
    x: number,
    y: number,
    status: VisualDeviceStatus,
    scale: number,
    deviceLabel = 'CORE SWITCH',
  ): Phaser.GameObjects.Container {
    const container = this.add.container(x, y).setDepth(51);
    const active = status === 'online';
    const warning = status === 'warning' || status === 'degraded';
    const bodyColor = active ? 0x1d5368 : warning ? 0x654524 : 0x4a1820;
    const statusColor = active ? COLORS.cyan : warning ? COLORS.yellow : COLORS.red;
    const body = this.add.rectangle(0, 0, 116 * scale, 52 * scale, bodyColor, 1)
      .setStrokeStyle(2, statusColor, 0.8);
    const top = this.add.polygon(0, -26 * scale, [-58 * scale, 0, -46 * scale, -12 * scale, 58 * scale, -12 * scale, 46 * scale, 0], 0xffffff, 0.12);
    container.add([body, top]);
    for (let index = 0; index < 4; index += 1) {
      container.add(this.add.rectangle((-36 + index * 24) * scale, 7 * scale, 16 * scale, 12 * scale, COLORS.ink, 0.92));
      container.add(this.add.circle((-36 + index * 24) * scale, -9 * scale, 3 * scale, active ? COLORS.green : warning ? COLORS.yellow : COLORS.red));
    }
    const statusLabel = this.add.text(0, 36 * scale, warning ? 'OVERHEATING' : active ? deviceLabel : 'OFFLINE', {
      fontFamily: 'Arial Black, Arial', fontSize: `${Math.max(8, 10 * scale)}px`, color: active ? '#8da7b6' : warning ? '#f4cf66' : '#ff5f6d',
    }).setOrigin(0.5);
    container.add(statusLabel);
    return container;
  }

  private drawPorts(device: NetworkDevice, x: number, y: number): void {
    const visuals: PortVisual[] = [];
    device.ports.forEach((port, index) => {
      const point = this.portPoint(device, index, x, y);
      this.portPoints.set(port.id, point);
      const connected = Boolean(this.simulator.connectionForPort(port.id));
      const pending = this.pendingPortId ? this.simulator.findPort(this.pendingPortId) : undefined;
      const validTarget = pending ? this.isValidCableTarget(pending, port) : false;
      const color = connected ? COLORS.green : pending ? (validTarget ? COLORS.yellow : COLORS.muted) : COLORS.blue;
      const alpha = pending && !validTarget && pending.id !== port.id ? 0.35 : 0.92;
      const circle = this.add.circle(point.x, point.y, validTarget ? 7 : 4, color, alpha)
        .setStrokeStyle(validTarget ? 2 : 1, validTarget ? COLORS.yellow : 0xffffff, validTarget ? 0.95 : 0.55).setDepth(120)
        .setInteractive(new Phaser.Geom.Circle(0, 0, 18), Phaser.Geom.Circle.Contains);
      if (circle.input) circle.input.cursor = 'pointer';
      this.portVisuals.set(port.id, circle);
      const label = this.add.text(point.x, point.y, String(index + 1), {
        fontFamily: 'Inter Variable, Inter, Arial', fontSize: '8px', fontStyle: '600', color: '#07131d',
        resolution: Math.min(window.devicePixelRatio || 1, 2),
      }).setOrigin(0.5).setDepth(121).setAlpha(validTarget || pending?.id === port.id ? 1 : 0);
      visuals.push({ circle, label });
      circle.on('pointerover', () => {
        circle.setScale(validTarget ? 1 : 1.5).setStrokeStyle(2, validTarget ? COLORS.yellow : COLORS.cyan, 1);
        label.setAlpha(1);
      });
      circle.on('pointerout', () => {
        circle.setScale(1).setStrokeStyle(validTarget ? 2 : 1, validTarget ? COLORS.yellow : 0xffffff, validTarget ? 0.95 : 0.55);
        label.setAlpha(validTarget || pending?.id === port.id ? 1 : 0);
      });
      circle.on('pointerdown', () => this.beginCable(port));
      circle.on('pointerup', () => this.finishCable(port));
    });
    this.devicePortVisuals.set(device.id, visuals);
  }

  private portPoint(device: NetworkDevice, index: number, x: number, y: number): Point {
    const offsets = portOffsets(device);
    const offset = offsets[index] ?? { x: 0, y: 0 };
    if (device.ports.length === 1 && device.x >= 0.5) return { x: x - Math.abs(offset.x), y: y + offset.y };
    return { x: x + offset.x, y: y + offset.y };
  }

  private moveDevicePorts(device: NetworkDevice, x: number, y: number): void {
    const visuals = this.devicePortVisuals.get(device.id) ?? [];
    device.ports.forEach((port, index) => {
      const point = this.portPoint(device, index, x, y);
      this.portPoints.set(port.id, point);
      visuals[index]?.circle.setPosition(point.x, point.y);
      visuals[index]?.label.setPosition(point.x, point.y);
    });
  }

  private drawConnections(): void {
    for (const connection of this.simulator.getState().connections) {
      const from = this.portPoints.get(connection.fromPortId) ?? this.calculatePortPoint(connection.fromPortId);
      const to = this.portPoints.get(connection.toPortId) ?? this.calculatePortPoint(connection.toPortId);
      if (!from || !to) continue;
      const fromPort = this.simulator.findPort(connection.fromPortId);
      const toPort = this.simulator.findPort(connection.toPortId);
      const touchesFailedSwitch = [fromPort?.deviceId, toPort?.deviceId].includes('central-switch')
        && this.simulator.device('central-switch')?.status !== 'online';
      const color = connection.status === 'up' && !touchesFailedSwitch ? COLORS.blue : COLORS.red;
      const cable = this.add.graphics().setDepth(10);
      cable.lineStyle(5, color, 0.82).lineBetween(from.x, from.y, to.x, to.y);
      this.connectionVisuals.set(connection.id, cable);
      if (touchesFailedSwitch) {
        this.tweens.add({ targets: cable, alpha: 0.25, duration: 420, yoyo: true, repeat: -1 });
      }
      const midX = (from.x + to.x) / 2;
      const midY = (from.y + to.y) / 2;
      const editable = !['mode', 'introduction', 'observe', 'failure', 'review'].includes(this.phase)
        && !this.testInProgress;
      if (editable) {
        const remove = this.add.container(midX, midY).setDepth(150);
        const removeBackground = this.add.circle(0, 0, 13, COLORS.ink, 0.98).setStrokeStyle(2, COLORS.red, 1);
        const removeIcon = this.add.text(0, -1, '×', {
          fontFamily: 'Arial Black, Arial', fontSize: '17px', color: '#ffffff',
        }).setOrigin(0.5);
        remove.add([removeBackground, removeIcon]).setSize(34, 34).setInteractive({ useHandCursor: true });
        this.bindShortPress(remove, () => this.removeCable(connection.id), 1.16);
      }
    }
  }

  private redrawConnections(): void {
    for (const connection of this.simulator.getState().connections) {
      const cable = this.connectionVisuals.get(connection.id);
      const from = this.portPoints.get(connection.fromPortId) ?? this.calculatePortPoint(connection.fromPortId);
      const to = this.portPoints.get(connection.toPortId) ?? this.calculatePortPoint(connection.toPortId);
      if (!cable || !from || !to) continue;
      const fromPort = this.simulator.findPort(connection.fromPortId);
      const toPort = this.simulator.findPort(connection.toPortId);
      const failed = [fromPort?.deviceId, toPort?.deviceId].includes('central-switch')
        && this.simulator.device('central-switch')?.status !== 'online';
      cable.clear().lineStyle(5, connection.status === 'up' && !failed ? COLORS.blue : COLORS.red, 0.82)
        .lineBetween(from.x, from.y, to.x, to.y);
    }
  }

  private calculatePortPoint(portId: string): Point | undefined {
    const port = this.simulator.findPort(portId);
    const device = this.simulator.device(port?.deviceId ?? '');
    if (!port || !device) return undefined;
    const layout = this.layout();
    const x = layout.canvasX + device.x * layout.canvasW;
    const y = layout.canvasY + device.y * layout.canvasH;
    const index = device.ports.findIndex((candidate) => candidate.id === port.id);
    return this.portPoint(device, index, x, y);
  }

  private beginCable(port: NetworkPort): void {
    const cablePhase = this.phase === 'connect' || this.phase === 'repair' || this.mode === 'sandbox';
    if (!this.switchPlaced || !cablePhase || this.simulator.connectionForPort(port.id)) {
      if (this.simulator.connectionForPort(port.id)) this.showConnectionError('That port already has a cable. Remove it before reconnecting.');
      return;
    }
    this.pendingPortId = port.id;
    this.cablePreview?.destroy();
    this.cablePreview = this.add.graphics().setDepth(110);
    this.refreshPortHighlights(port);
  }

  private finishCable(port: NetworkPort): void {
    if (!this.pendingPortId || this.pendingPortId === port.id) return;
    const fromPortId = this.pendingPortId;
    const fromPort = this.simulator.findPort(fromPortId);
    if (!fromPort || !this.isValidCableTarget(fromPort, port)) {
      this.showConnectionError(this.connectionError(fromPort, port));
      this.clearCableDrag();
      return;
    }
    this.pendingPortId = '';
    this.cablePreview?.destroy();
    this.cablePreview = undefined;
    this.recordHistory();
    const result = this.simulator.addConnection({
      id: `cable-${this.linkCounter += 1}`,
      fromPortId,
      toPortId: port.id,
      status: 'up',
      latencyMs: 2,
      capacityMbps: 1000,
      cost: 25,
    });
    if (!result.ok) {
      this.history.pop();
      this.logs.unshift(result.reason);
      this.unnecessaryChanges += 1;
    } else {
      this.logs.unshift(`Cable connected: ${fromPortId} ↔ ${port.id}`);
      if (this.phase === 'connect' && this.requiredConnectionsComplete('central-switch')) {
        this.completeObjective('cable');
        this.instructorMessage = 'The star is physically complete. Run Ping A → B and observe the real packet path.';
        this.phase = 'test';
        this.selectedDeviceId = 'central-switch';
        this.eventHistory.unshift('BUILD · All four computers connected to the central switch.');
      } else if (this.phase === 'repair' && this.requiredConnectionsComplete('replacement-switch')) {
        this.completeObjective('repair');
        this.instructorMessage = 'Replacement topology is complete. Verify the repair with a fresh Ping A → B.';
        this.phase = 'verify';
        this.eventHistory.unshift('REPAIR · Four endpoints moved to the replacement switch.');
      }
    }
    this.render();
  }

  private updateCablePreview(pointer: Phaser.Input.Pointer): void {
    if (!this.pendingPortId || !this.cablePreview) return;
    const start = this.portPoints.get(this.pendingPortId);
    if (!start) return;
    this.cablePreview.clear().lineStyle(4, COLORS.yellow, 0.78).lineBetween(start.x, start.y, pointer.x, pointer.y);
  }

  private cancelCableAfterPointerUp(pointer: Phaser.Input.Pointer): void {
    this.time.delayedCall(0, () => {
      if (!this.pendingPortId) return;
      const nearest = [...this.portPoints.entries()]
        .map(([portId, point]) => ({ portId, distance: Phaser.Math.Distance.Between(pointer.x, pointer.y, point.x, point.y) }))
        .filter((candidate) => candidate.distance <= 30)
        .sort((left, right) => left.distance - right.distance)[0];
      const port = nearest ? this.simulator.findPort(nearest.portId) : undefined;
      if (port) this.finishCable(port);
      else {
        this.showConnectionError('Cable released away from a valid destination port.');
        this.clearCableDrag();
      }
    });
  }

  private removeCable(connectionId: string): void {
    const connection = this.simulator.getState().connections.find((candidate) => candidate.id === connectionId);
    const plannedRepairRemoval = this.phase === 'repair' && connection
      ? [this.simulator.findPort(connection.fromPortId)?.deviceId, this.simulator.findPort(connection.toPortId)?.deviceId].includes('central-switch')
      : false;
    this.recordHistory();
    if (this.simulator.removeConnection(connectionId)) {
      this.logs.unshift(`Cable ${connectionId} removed.`);
      this.eventHistory.unshift(`LINK · ${connectionId} removed.`);
      if (!plannedRepairRemoval) this.unnecessaryChanges += 1;
    }
    this.render();
  }

  private recordHistory(): void {
    this.history.push(this.cloneConnections());
    if (this.history.length > 20) this.history.shift();
    this.future = [];
  }

  private cloneConnections(): NetworkConnection[] {
    return this.simulator.getState().connections.map((connection) => ({ ...connection }));
  }

  private undo(): void {
    const prior = this.history.pop();
    if (!prior) return;
    this.future.push(this.cloneConnections());
    this.simulator.getState().connections = prior;
    this.logs.unshift('Cable edit undone.');
    this.render();
  }

  private redo(): void {
    const next = this.future.pop();
    if (!next) return;
    this.history.push(this.cloneConnections());
    this.simulator.getState().connections = next;
    this.logs.unshift('Cable edit restored.');
    this.render();
  }

  private requiredConnectionsComplete(switchId: string): boolean {
    const endpointIds = ['computer-a', 'computer-b', 'computer-c', 'computer-d'];
    return endpointIds.every((endpointId) => this.simulator.getState().connections.some((connection) => {
      const from = this.simulator.findPort(connection.fromPortId);
      const to = this.simulator.findPort(connection.toPortId);
      return (from?.deviceId === endpointId && to?.deviceId === switchId)
        || (to?.deviceId === endpointId && from?.deviceId === switchId);
    }));
  }

  private isValidCableTarget(from: NetworkPort, to: NetworkPort): boolean {
    if (from.id === to.id || from.deviceId === to.deviceId) return false;
    if (this.simulator.connectionForPort(from.id) || this.simulator.connectionForPort(to.id)) return false;
    return !this.simulator.getState().connections.some((connection) => (
      (connection.fromPortId === from.id && connection.toPortId === to.id)
      || (connection.fromPortId === to.id && connection.toPortId === from.id)
    ));
  }

  private connectionError(from: NetworkPort | undefined, to: NetworkPort): string {
    if (!from) return 'The starting port no longer exists.';
    if (from.deviceId === to.deviceId) return 'A cable cannot connect two ports on the same device.';
    if (this.simulator.connectionForPort(to.id)) return 'The destination port is already occupied.';
    return 'Choose a free port on another device.';
  }

  private refreshPortHighlights(from: NetworkPort): void {
    for (const [portId, circle] of this.portVisuals) {
      const target = this.simulator.findPort(portId);
      const valid = target ? this.isValidCableTarget(from, target) : false;
      circle.setFillStyle(valid ? COLORS.yellow : COLORS.muted, valid ? 0.95 : 0.28);
      circle.setStrokeStyle(valid ? 3 : 1, valid ? COLORS.yellow : COLORS.muted, valid ? 1 : 0.35);
    }
  }

  private clearCableDrag(): void {
    this.pendingPortId = '';
    this.cablePreview?.destroy();
    this.cablePreview = undefined;
    for (const [portId, circle] of this.portVisuals) {
      const connected = Boolean(this.simulator.connectionForPort(portId));
      circle.setFillStyle(connected ? COLORS.green : COLORS.blue, 0.92);
      circle.setStrokeStyle(2, 0xffffff, 0.72);
    }
  }

  private showConnectionError(message: string): void {
    this.instructorMessage = `LINK ERROR · ${message}`;
    this.logs.unshift(message);
    this.cameras.main.shake(90, 0.0015);
    const notice = this.add.text(this.scale.width / 2, this.layout().top + 20, message, {
      fontFamily: 'Arial Black, Arial', fontSize: '11px', color: '#ff9d58',
      backgroundColor: '#07131d', padding: { x: 12, y: 7 },
    }).setOrigin(0.5).setDepth(1200);
    this.tweens.add({ targets: notice, alpha: 0, y: notice.y - 16, duration: 1100, onComplete: () => notice.destroy() });
  }

  private drawFailureSparks(x: number, y: number): void {
    for (let index = 0; index < 5; index += 1) {
      const spark = this.add.circle(x + (index - 2) * 8, y - 36, 2, index % 2 === 0 ? COLORS.orange : COLORS.red, 0.9).setDepth(140);
      this.tweens.add({
        targets: spark,
        x: spark.x + (index - 2) * 6,
        y: spark.y - 18 - index * 3,
        alpha: 0,
        duration: 560 + index * 70,
        repeat: -1,
      });
    }
  }

  private selectDevice(deviceId: string): void {
    this.selectedDeviceId = deviceId;
    this.render();
  }

  private drawRightPanel(layout: Layout): void {
    const x = layout.canvasX + layout.canvasW;
    this.add.rectangle(x, layout.top, layout.right, this.scale.height - layout.top - layout.bottom, COLORS.panel, 0.98).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.add.text(x + 14, layout.top + 13, 'OBJECTIVES', { fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#8da7b6' });
    let y = layout.top + 38;
    this.visibleObjectives().forEach((objective) => {
      const complete = this.objectiveComplete(objective.id);
      this.add.text(x + 14, y, `${complete ? '✓' : '○'} ${objective.label}`, {
        fontFamily: 'Arial', fontSize: '11px', color: complete ? '#62e6a7' : '#a9bfca',
      });
      y += 21;
    });
    this.add.line(0, 0, x + 12, y + 4, x + layout.right - 12, y + 4, COLORS.line, 0.8).setOrigin(0);
    y += 17;
    this.add.text(x + 14, y, 'SELECTED DEVICE', { fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#8da7b6' });
    y += 24;
    const selected = this.simulator.device(this.selectedDeviceId);
    if (!selected) {
      this.add.text(x + 14, y, 'Select a computer or the switch.', {
        fontFamily: 'Arial', fontSize: '11px', color: '#7894a1', wordWrap: { width: layout.right - 28 },
      });
    } else {
      this.add.text(x + 14, y, selected.name, { fontFamily: 'Arial Black, Arial', fontSize: '14px', color: '#f2f8fb' });
      const selectedStatus = selected.id === 'central-switch' && selected.status === 'degraded' ? 'WARNING' : selected.status.toUpperCase();
      this.add.text(x + layout.right - 14, y, selectedStatus, {
        fontFamily: 'Arial Black, Arial', fontSize: '10px',
        color: selectedStatus === 'ONLINE' ? '#62e6a7' : selectedStatus === 'WARNING' ? '#f4cf66' : '#ff5f6d',
      }).setOrigin(1, 0);
      y += 26;
      const recentPacket = this.lastSimulation?.path.includes(selected.id) ? this.lastSimulation.packet.label : 'None';
      const connectedLinks = selected.ports
        .map((port) => this.simulator.connectionForPort(port.id))
        .filter((connection): connection is NetworkConnection => Boolean(connection));
      const physicalConnected = connectedLinks.length > 0;
      const interfaceEnabled = selected.ports.some((port) => port.enabled);
      const forwardingAvailable = selected.status === 'online' && (selected.kind === 'switch'
        ? physicalConnected
        : connectedLinks.some((connection) => {
          const localPortIds = new Set(selected.ports.map((port) => port.id));
          const remotePortId = localPortIds.has(connection.fromPortId) ? connection.toPortId : connection.fromPortId;
          const remoteDeviceId = this.simulator.findPort(remotePortId)?.deviceId;
          return this.simulator.device(remoteDeviceId ?? '')?.status === 'online';
        }));
      this.add.text(x + 14, y, selected.kind === 'switch'
        ? `Temperature: ${selected.id === 'central-switch' ? `${this.switchTemperature}°C` : '36°C'}\nCable: ${physicalConnected ? 'CONNECTED' : 'DISCONNECTED'}\nInterfaces: ${interfaceEnabled ? 'ENABLED' : 'DISABLED'}\nForwarding: ${forwardingAvailable ? 'AVAILABLE' : 'UNAVAILABLE'}\nVLAN: ${selected.config.accessVlan}\nForwarded: ${this.forwardedPackets}  Dropped: ${this.droppedPackets}`
        : `IP: ${selected.config.ipAddress}\nMask: ${selected.config.subnetMask}\nVLAN: ${selected.config.accessVlan}\nCable: ${physicalConnected ? 'CONNECTED' : 'DISCONNECTED'}\nInterface: ${interfaceEnabled ? 'ENABLED' : 'DISABLED'}\nForwarding path: ${forwardingAvailable ? 'AVAILABLE' : 'UNAVAILABLE'}\nRecent packet: ${recentPacket}`, {
        fontFamily: 'Arial', fontSize: '11px', color: '#a9bfca', lineSpacing: 5,
      });
      y += selected.kind === 'switch' ? 122 : 132;
      if (selected.kind === 'switch' && (this.phase === 'test' || this.mode === 'sandbox')) {
        this.add.text(x + 14, y, 'ACCESS VLAN', { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#8da7b6' });
        y += 20;
        this.uiButton(x + 14, y, 70, 36, 'VLAN 10', () => this.setSwitchVlan(10), selected.config.accessVlan === 10 ? COLORS.green : COLORS.line);
        this.uiButton(x + 92, y, 70, 36, 'VLAN 20', () => this.setSwitchVlan(20), selected.config.accessVlan === 20 ? COLORS.orange : COLORS.line);
        y += 48;
      }
    }
    const actionY = layout.top + layout.canvasH - 122;
    this.add.text(x + 14, actionY - 54, 'ALERTS', {
      fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#8da7b6',
    });
    this.add.text(x + 14, actionY - 37, this.alerts[0] ?? 'No active alerts.', {
      fontFamily: 'Arial', fontSize: '10px', color: this.alerts.length > 0 ? '#ff9d58' : '#7894a1',
      wordWrap: { width: layout.right - 28 },
    });
    this.drawPhaseActions(x + 14, actionY, layout.right - 28);
  }

  private drawPhaseActions(x: number, y: number, width: number): void {
    if (this.phase === 'connect') {
      this.add.text(x, y, 'Connect all four endpoints before testing.', {
        fontFamily: 'Arial', fontSize: '11px', color: '#8da7b6', wordWrap: { width },
      });
    } else if (this.phase === 'test') {
      if (this.testInProgress) this.drawTestRunning(x, y, width);
      else this.uiButton(x, y, width, 40, 'RUN PING A → B', () => this.runPacketTest(false), COLORS.cyan);
    } else if (this.phase === 'observe' || this.phase === 'failure') {
      this.add.text(x, y, this.phase === 'observe' ? 'Observe the successful path.' : 'Temperature warning: switch protection failed.', {
        fontFamily: 'Arial', fontSize: '11px', color: this.phase === 'failure' ? '#ff9d58' : '#62e6a7', wordWrap: { width },
      });
    } else if (this.phase === 'diagnose') {
      this.add.text(x, y, 'Collect all three pieces of evidence in the troubleshooting panel.', {
        fontFamily: 'Arial', fontSize: '11px', color: '#f4cf66', wordWrap: { width },
      });
    } else if (this.phase === 'repair') {
      this.add.text(x, y, this.replacementPlaced ? 'Move every endpoint cable to the replacement switch.' : 'Replacement equipment is now available in the rack.', {
        fontFamily: 'Arial', fontSize: '11px', color: '#f4cf66', wordWrap: { width },
      });
    } else if (this.phase === 'verify') {
      if (this.testInProgress) this.drawTestRunning(x, y, width);
      else this.uiButton(x, y, width, 40, 'VERIFY A → B', () => this.runPacketTest(true), COLORS.cyan);
    } else if (this.mode === 'sandbox') {
      this.uiButton(x, y, width, 38, 'RUN A → B TEST', () => this.runPacketTest(false), COLORS.cyan);
      this.uiButton(x, y + 45, width, 38, 'FAIL / RESTORE SWITCH', () => this.toggleSwitchFailure(), COLORS.red);
    }
  }

  private drawTestRunning(x: number, y: number, width: number): void {
    this.add.rectangle(x, y, width, 40, COLORS.line, 0.18).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.7);
    this.add.text(x + width / 2, y + 20, 'PACKET TEST RUNNING…', {
      fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#8da7b6',
    }).setOrigin(0.5);
  }

  private setSwitchVlan(vlan: number): void {
    this.simulator.configureAccessVlan('central-switch', vlan);
    this.logs.unshift(`Core Switch access ports set to VLAN ${vlan}.`);
    this.render();
  }

  private runPacketTest(recovery: boolean): void {
    if (this.testInProgress || this.phase === 'review') return;
    if (recovery && (!this.replacementPlaced
      || !this.requiredConnectionsComplete('replacement-switch')
      || this.simulator.device('replacement-switch')?.status !== 'online')) {
      this.instructorMessage = 'Final verification requires an online replacement switch with all four endpoints connected.';
      this.pushLog('VERIFY BLOCKED · Replacement switch or endpoint links are incomplete.');
      this.render();
      return;
    }
    this.testInProgress = true;
    const result = this.simulator.simulate(structuredClone(STAR_TOPOLOGY_LEVEL.testPacket));
    this.lastSimulation = result;
    this.timeline = result.events.map((event) => event.message);
    this.pushLog(result.reason);
    this.eventHistory.unshift(`${recovery ? 'VERIFY' : 'TEST'} · ${result.reason}`);
    if (result.disposition === 'delivered') this.forwardedPackets += 1;
    else this.droppedPackets += 1;
    this.render();
    this.animatePacket(result, () => {
      this.testInProgress = false;
      if (result.disposition === 'delivered') {
        if (recovery) {
          this.recoveryDelivered = true;
          this.completeObjective('recover');
          this.eventHistory.unshift('VERIFY · Reply received from Computer B. Connectivity restored.');
          this.finishReview();
        } else if (this.mode !== 'sandbox') {
          this.completeObjective('test');
          this.phase = 'observe';
          this.instructorMessage = 'Traffic is flowing. Now let’s test what happens when the central device fails.';
          this.render();
          this.time.delayedCall(2400, () => this.beginSwitchFailure());
        } else {
          this.phase = 'connect';
          this.render();
        }
      } else {
        this.instructorMessage = `Test failed: ${result.reason} Inspect the path and configuration.`;
        this.phase = this.mode === 'sandbox' ? 'connect' : (recovery ? 'repair' : 'connect');
        this.render();
      }
    });
  }

  private animatePacket(result: SimulationResult, onComplete: () => void): void {
    if (result.path.length < 2) {
      this.flashFailure();
      this.time.delayedCall(350, onComplete);
      return;
    }
    const startPoint = this.devicePoint(result.path[0] ?? '');
    if (!startPoint) {
      onComplete();
      return;
    }
    const delivered = result.disposition === 'delivered';
    const glow = this.add.circle(0, 0, 13, delivered ? COLORS.green : COLORS.orange, 0.16);
    const body = this.add.circle(0, 0, 7, delivered ? COLORS.green : COLORS.orange, 1).setStrokeStyle(2, 0xffffff, 0.85);
    const label = this.add.text(0, 20, result.packet.label, { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#f2f8fb' }).setOrigin(0.5);
    const packet = this.add.container(startPoint.x, startPoint.y, [glow, body, label]).setDepth(500);
    let finished = false;
    const finishAnimation = (): void => {
      if (finished) return;
      finished = true;
      recoveryTimer.remove(false);
      if (packet.active) packet.destroy();
      onComplete();
    };
    const hopCount = Math.max(1, result.path.length - 1);
    const recoveryTimer = this.time.delayedCall(
      ((hopCount * 1680) + 1400) / this.simulationSpeed,
      finishAnimation,
    );
    const travel = (path: string[], index: number, onPathComplete: () => void): void => {
      const nextId = path[index + 1];
      const next = this.devicePoint(nextId ?? '');
      if (!next) {
        packet.destroy();
        onPathComplete();
        return;
      }
      this.tweens.add({
        targets: packet,
        x: next.x,
        y: next.y,
        duration: 620 / this.simulationSpeed,
        ease: 'Sine.inOut',
        onComplete: () => {
          const finalHop = index + 1 >= path.length - 1;
          this.pulseAt(next.x, next.y, finalHop ? (delivered ? COLORS.green : COLORS.red) : COLORS.cyan);
          if (finalHop) onPathComplete();
          else this.time.delayedCall(nextId?.includes('switch') ? 220 / this.simulationSpeed : 40, () => travel(path, index + 1, onPathComplete));
        },
      });
    };
    travel(result.path, 0, () => {
      if (!delivered) {
        body.setFillStyle(COLORS.red);
        label.setText('DROPPED');
        this.pushLog('Dropped: Core Switch is offline.');
        this.timeline.unshift('DROP · Core Switch · device offline');
        this.pulseAt(packet.x, packet.y, COLORS.red);
        this.time.delayedCall(520 / this.simulationSpeed, () => {
          finishAnimation();
        });
        return;
      }
      label.setText('REPLY');
      body.setFillStyle(COLORS.blue);
      const replyPath = [...result.path].reverse();
      this.time.delayedCall(240 / this.simulationSpeed, () => travel(replyPath, 0, () => {
        this.logs.unshift(`Reply from 10.0.10.12: time=${result.totalLatencyMs * 2}ms`);
        this.timeline.unshift(`REPLY · B → A · ${result.totalLatencyMs * 2}ms round trip`);
        finishAnimation();
      }));
    });
  }

  private devicePoint(deviceId: string): Point | undefined {
    const device = this.simulator.device(deviceId);
    if (!device) return undefined;
    const layout = this.layout();
    return { x: layout.canvasX + device.x * layout.canvasW, y: layout.canvasY + device.y * layout.canvasH };
  }

  private beginSwitchFailure(): void {
    if (this.phase !== 'observe') return;
    this.phase = 'failure';
    this.switchTemperature = 78;
    this.simulator.setDeviceStatus('central-switch', 'degraded');
    this.instructorMessage = 'Temperature warning: the Core Switch is overheating. Watch the shared links.';
    this.alerts.unshift('WARNING · Core Switch temperature rising: 78°C.');
    this.eventHistory.unshift('FAILURE · Core Switch temperature crossed the safe threshold.');
    this.render();
    this.time.delayedCall(850, () => this.triggerFailure());
  }

  private triggerFailure(): void {
    this.simulator.setDeviceStatus('central-switch', 'offline');
    this.switchTemperature = 97;
    this.phase = 'diagnose';
    this.failureObserved = true;
    this.instructorMessage = 'Communication stopped. Collect evidence with Ping, Traceroute, and Inspect before replacing anything.';
    this.alerts.unshift('CRITICAL · Multiple endpoint links lost at the same time.');
    this.logs.unshift('LINK EVENT: four connected ports stopped forwarding simultaneously.');
    this.timeline.unshift('PACKET LOSS · No response from Computer B.');
    this.eventHistory.unshift('FAILURE · Central forwarding stopped; all four spokes affected.');
    this.render();
    const point = this.devicePoint('central-switch');
    if (point) this.pulseAt(point.x, point.y, COLORS.red);
    this.cameras.main.shake(160, 0.003);
  }

  private toggleSwitchFailure(): void {
    const device = this.simulator.device('central-switch');
    if (!device) return;
    this.simulator.setDeviceStatus(device.id, device.status === 'online' ? 'offline' : 'online');
    this.logs.unshift(`Sandbox: ${device.name} is now ${device.status}.`);
    this.render();
  }

  private visibleObjectives(): Array<{ id: string; label: string }> {
    if (this.phase === 'diagnose' || this.phase === 'repair' || this.phase === 'verify') {
      return [
        { id: 'packet-loss', label: 'Confirm packet loss' },
        { id: 'failed-path', label: 'Trace the failed path' },
        { id: 'switch-inspection', label: 'Inspect suspected device' },
        { id: 'single-point', label: 'Identify single point of failure' },
        { id: 'repair', label: 'Install and recable replacement' },
        { id: 'recover', label: 'Verify restored connectivity' },
      ];
    }
    return STAR_TOPOLOGY_LEVEL.objectives.slice(0, 3);
  }

  private runDiagnostic(command: 'ping' | 'traceroute' | 'inspect'): void {
    if (this.testInProgress) return;
    if (command === 'traceroute' && this.phase !== 'diagnose') return;
    if (command === 'inspect' && this.phase !== 'diagnose') return;
    if (command === 'ping' && !['test', 'diagnose', 'verify'].includes(this.phase)) return;
    if (command === 'inspect') {
      const selected = this.simulator.device(this.selectedDeviceId);
      if (!selected) {
        this.logs.unshift('INSPECT: select a suspected device first.');
      } else if (selected.id === 'central-switch' && selected.status === 'offline') {
        this.collectEvidence('switch-inspection');
        this.logs.unshift(`INSPECT ${selected.name}: OFFLINE, temperature=${this.switchTemperature}°C, forwarding=stopped, activePorts=0`);
        this.eventHistory.unshift('EVIDENCE · Core Switch offline and overheated.');
      } else {
        this.unnecessaryChanges += 1;
        this.logs.unshift(`INSPECT ${selected.name}: ${selected.status.toUpperCase()}, link state normal.`);
      }
      this.render();
      return;
    }
    const result = command === 'ping'
      ? this.simulator.ping('computer-a', 'computer-b', `ping-${Date.now()}`)
      : this.simulator.traceroute('computer-a', 'computer-b');
    if (this.phase === 'diagnose' && !result.success) {
      this.collectEvidence(command === 'ping' ? 'packet-loss' : 'failed-path');
      this.eventHistory.unshift(command === 'ping'
        ? 'EVIDENCE · A → B ping timed out.'
        : 'EVIDENCE · Trace stopped at the shared first hop.');
    }
    const source = this.simulator.device('computer-a');
    const destination = this.simulator.device('computer-b');
    this.logs = command === 'ping'
      ? [
        `PING ${destination?.config.ipAddress ?? ''} from ${source?.config.ipAddress ?? ''}`,
        ...(result.success
          ? result.lines
          : ['Request timed out', 'Last reachable device: Core Switch', 'Reason: device offline']),
        ...this.logs,
      ].slice(0, 10)
      : [`TRACEROUTE ${destination?.config.ipAddress ?? ''}`, ...result.lines, ...this.logs].slice(0, 10);
    this.timeline = [`${command.toUpperCase()} ${result.success ? 'SUCCESS' : 'FAILED'}`, ...result.lines];
    if (!result.success) this.instructorMessage = command === 'ping'
      ? 'Packet loss confirmed. Trace the route to learn where forwarding stops.'
      : 'The trace ends at the shared first hop. Select a suspected device and inspect it.';
    if (command === 'ping') {
      this.testInProgress = true;
      const simulation = this.simulator.simulate(structuredClone(STAR_TOPOLOGY_LEVEL.testPacket));
      this.lastSimulation = simulation;
      this.droppedPackets += simulation.disposition === 'delivered' ? 0 : 1;
      this.render();
      this.animatePacket(simulation, () => {
        this.testInProgress = false;
        this.render();
      });
    } else this.render();
  }

  private collectEvidence(id: EvidenceId): void {
    this.evidence.add(id);
    this.completeObjective(id);
    if (this.evidence.has('packet-loss') && this.evidence.has('failed-path') && this.evidence.has('switch-inspection')) {
      this.evidence.add('single-point');
      this.completeObjective('single-point');
      this.diagnosisCorrect = true;
      this.completeObjective('diagnose');
      this.unlockReplacementSwitch();
    }
  }

  private unlockReplacementSwitch(): void {
    if (this.replacementUnlocked) return;
    const replacement = createDevice('replacement-switch', 'Replacement Switch', 'switch', 0.5, 0.68, 4, '');
    this.simulator.addDevice(replacement);
    this.replacementUnlocked = true;
    this.phase = 'repair';
    this.instructorMessage = 'Replacement Switch Unlocked. Drag it from the rack and rebuild the four endpoint links.';
    this.pushLog('REPLACEMENT SWITCH UNLOCKED · Evidence confirms the central switch was the single point of failure.');
    this.eventHistory.unshift('DIAGNOSIS · Central switch confirmed as the single point of failure.');
  }

  private drawBottomPanel(layout: Layout): void {
    if (this.phase === 'review') return;
    const y = this.scale.height - layout.bottom;
    this.add.rectangle(0, y, this.scale.width, layout.bottom, COLORS.panel, 0.99).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.95);
    this.add.text(14, y + 15, 'TROUBLESHOOTING', { fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#8da7b6' });
    this.uiButton(this.scale.width - 92, y + 6, 36, 34, this.bottomCollapsed ? '▲' : '▼', () => {
      this.bottomCollapsed = !this.bottomCollapsed;
      this.render();
    }, COLORS.line);
    this.uiButton(this.scale.width - 49, y + 6, 36, 34, '↕', () => {
      this.bottomPanelHeight = this.bottomPanelHeight === 170 ? 225 : this.bottomPanelHeight === 225 ? 135 : 170;
      this.bottomCollapsed = false;
      this.render();
    }, COLORS.line);
    if (this.bottomCollapsed) return;

    const toolsWidth = 286;
    const pingAvailable = ['test', 'diagnose', 'verify'].includes(this.phase);
    if (pingAvailable) this.uiButton(14, y + 44, 78, 38, 'PING A→B', () => this.runDiagnostic('ping'), COLORS.cyan);
    if (this.phase === 'diagnose') {
      this.uiButton(100, y + 44, 88, 38, 'TRACEROUTE', () => this.runDiagnostic('traceroute'), COLORS.cyan);
      this.uiButton(196, y + 44, 74, 38, 'INSPECT', () => this.runDiagnostic('inspect'), COLORS.line);
    }
    this.add.text(14, y + 93, this.phase === 'diagnose'
      ? 'Collect evidence before repair equipment unlocks.'
      : 'Tools unlock when the current phase needs them.', {
      fontFamily: 'Arial', fontSize: '10px', color: '#7894a1', wordWrap: { width: toolsWidth - 26 },
    });

    const panelX = toolsWidth;
    const panelW = this.scale.width - panelX - 12;
    this.add.rectangle(panelX, y + 8, panelW, layout.bottom - 16, 0x050d13, 0.98).setOrigin(0).setStrokeStyle(1, 0x244353, 0.9);
    const tabs: Array<{ id: BottomTab; label: string }> = [
      { id: 'terminal', label: 'TERMINAL' },
      { id: 'timeline', label: 'PACKET TIMELINE' },
      { id: 'history', label: 'EVENT HISTORY' },
      { id: 'inspector', label: 'PACKET INSPECTOR' },
    ];
    const tabWidth = Math.min(126, (panelW - 24) / tabs.length);
    tabs.forEach((tab, index) => {
      this.uiButton(panelX + 10 + index * (tabWidth + 4), y + 16, tabWidth, 32, tab.label, () => {
        this.bottomTab = tab.id;
        this.render();
      }, this.bottomTab === tab.id ? COLORS.cyan : COLORS.line);
    });
    this.drawBottomTab(panelX + 14, y + 58, panelW - 28, layout.bottom - 72);
  }

  private drawBottomTab(x: number, y: number, width: number, height: number): void {
    let content: string;
    let color = '#a9bfca';
    if (this.bottomTab === 'terminal') {
      content = this.logs.slice(0, Math.max(4, Math.floor(height / 16))).join('\n') || '> Awaiting command';
      color = '#9fc3b6';
    } else if (this.bottomTab === 'timeline') {
      content = this.timeline.slice(0, Math.max(4, Math.floor(height / 16))).map((line, index) => `${index + 1}. ${line}`).join('\n') || 'No packet events yet.';
    } else if (this.bottomTab === 'history') {
      content = this.eventHistory.slice(0, Math.max(4, Math.floor(height / 16))).join('\n') || 'No level events yet.';
    } else {
      const result = this.lastSimulation;
      content = result
        ? `Packet ID: ${result.packet.id}\nSource: ${result.packet.sourceIp}\nDestination: ${result.packet.destinationIp}\nProtocol: ${result.packet.protocol.toUpperCase()}\nPath: ${result.path.map((id) => this.simulator.device(id)?.name ?? id).join(' → ')}\nCurrent hop: ${this.simulator.device(result.path[result.path.length - 1] ?? '')?.name ?? 'None'}\nResult: ${result.disposition.toUpperCase()}\nLatency: ${result.totalLatencyMs}ms\n${result.disposition === 'delivered' ? '' : `Drop reason: ${result.reason}`}`
        : 'Select or run a packet test to inspect its fields and path.';
    }
    this.add.text(x, y, content, {
      fontFamily: this.bottomTab === 'terminal' ? 'Consolas, monospace' : 'Arial', fontSize: '10px',
      color, lineSpacing: 4, wordWrap: { width },
    });
  }

  private drawLearnOverlay(layout: Layout): void {
    const w = Math.min(620, layout.canvasW - 50);
    const h = 214;
    const x = layout.canvasX + (layout.canvasW - w) / 2;
    const y = layout.canvasY + (layout.canvasH - h) / 2;
    this.add.rectangle(x, y, w, h, 0x08151e, 0.97).setOrigin(0).setStrokeStyle(2, COLORS.cyan, 0.75).setDepth(800);
    this.add.text(x + 26, y + 23, 'LEARN · STAR TOPOLOGY', { fontFamily: 'Arial Black, Arial', fontSize: '14px', color: '#5eead4' }).setDepth(801);
    this.add.text(x + 26, y + 55, 'Every computer connects to one central switch. The switch forwards local frames to the correct port.', {
      fontFamily: 'Arial', fontSize: '15px', color: '#f2f8fb', wordWrap: { width: w - 52 }, lineSpacing: 5,
    }).setDepth(801);
    this.add.text(x + 26, y + 116, 'You will build the star, prove A → B communication, diagnose a switch outage, and restore service.', {
      fontFamily: 'Arial', fontSize: '12px', color: '#a9bfca', wordWrap: { width: w - 52 },
    }).setDepth(801);
    this.uiButton(x + 26, y + 158, w - 52, 40, 'BEGIN CONSTRUCTION', () => {
      this.phase = 'place';
      this.instructorMessage = STAR_TOPOLOGY_LEVEL.hints[0] ?? '';
      this.render();
    }, COLORS.cyan).setDepth(802);
  }

  private openPauseMenu(): void {
    if (this.phase === 'mode') return;
    this.paused = true;
    this.tweens.pauseAll();
    this.modal = 'pause';
    this.drawModal();
  }

  private openSettings(): void {
    this.paused = true;
    this.tweens.pauseAll();
    this.modal = 'settings';
    this.drawModal();
  }

  private closeModal(): void {
    this.modalLayer?.destroy(true);
    this.modalLayer = undefined;
    this.modal = 'none';
    if (this.paused) {
      this.paused = false;
      this.tweens.resumeAll();
    }
  }

  private requestExit(target: 'labs' | 'home'): void {
    if (this.phase === 'mode' || this.phase === 'review') {
      this.scene.start('CampaignBrowser', { destination: target });
      return;
    }
    this.paused = true;
    this.tweens.pauseAll();
    this.modal = 'leave';
    this.drawModal();
  }

  private confirmRestart(): void {
    this.paused = true;
    this.tweens.pauseAll();
    this.modal = 'restart';
    this.drawModal();
  }

  private saveDraftAndExit(): void {
    if (this.runState === 'completed' || this.phase === 'review') {
      this.clearDraft();
      this.scene.start('CampaignBrowser', { difficulty: 'easy' });
      return;
    }
    const draft: StarLabDraft = {
      version: 1,
      mode: this.mode,
      phase: this.phase,
      state: structuredClone(this.simulator.getState()),
      switchPlaced: this.switchPlaced,
      replacementUnlocked: this.replacementUnlocked,
      replacementPlaced: this.replacementPlaced,
      failureObserved: this.failureObserved,
      diagnosisCorrect: this.diagnosisCorrect,
      recoveryDelivered: this.recoveryDelivered,
      selectedDeviceId: this.selectedDeviceId,
      completedObjectives: [...this.completedObjectives],
      evidence: [...this.evidence],
      hintsUsed: this.hintsUsed,
      unnecessaryChanges: this.unnecessaryChanges,
      forwardedPackets: this.forwardedPackets,
      droppedPackets: this.droppedPackets,
      switchTemperature: this.switchTemperature,
      logs: this.logs,
      alerts: this.alerts,
      timeline: this.timeline,
      eventHistory: this.eventHistory,
      startedAt: this.startedAt,
    };
    const saved = saveLevelRun('easy-1', this.phase, draft);
    if (!saved) {
      this.logs.unshift('Save unavailable in this embedded browser.');
      this.closeModal();
      this.render();
      return;
    }
    this.scene.start('CampaignBrowser');
  }

  private hasSavedDraft(): boolean {
    try {
      return Boolean(loadSavedRun<StarLabDraft>('easy-1'))
        || localStorage.getItem('network-architect-star-draft') !== null;
    } catch {
      return false;
    }
  }

  private restoreDraft(): void {
    try {
      const savedRun = loadSavedRun<StarLabDraft>('easy-1');
      const legacy = JSON.parse(localStorage.getItem('network-architect-star-draft') ?? 'null') as Partial<StarLabDraft> | null;
      const parsed = (savedRun?.levelState ?? legacy) as Partial<StarLabDraft> | null;
      if (!parsed || parsed.version !== 1 || !parsed.state || !Array.isArray(parsed.state.devices) || !Array.isArray(parsed.state.connections)) {
        throw new Error('Invalid saved lab');
      }
      this.mode = parsed.mode ?? 'guided';
      this.phase = parsed.phase === 'observe' || parsed.phase === 'failure' ? 'diagnose' : parsed.phase ?? 'introduction';
      this.simulator = new NetworkSimulator(structuredClone(parsed.state));
      this.switchPlaced = parsed.switchPlaced === true;
      this.replacementUnlocked = parsed.replacementUnlocked === true;
      this.replacementPlaced = parsed.replacementPlaced === true;
      this.failureObserved = parsed.failureObserved === true || ['diagnose', 'repair', 'verify'].includes(parsed.phase ?? '');
      this.diagnosisCorrect = parsed.diagnosisCorrect === true || (parsed.evidence ?? []).includes('single-point');
      this.recoveryDelivered = parsed.recoveryDelivered === true;
      this.selectedDeviceId = parsed.selectedDeviceId ?? '';
      this.completedObjectives = new Set(parsed.completedObjectives ?? []);
      this.evidence = new Set(parsed.evidence ?? []);
      this.hintsUsed = parsed.hintsUsed ?? 0;
      this.unnecessaryChanges = parsed.unnecessaryChanges ?? 0;
      this.forwardedPackets = parsed.forwardedPackets ?? 0;
      this.droppedPackets = parsed.droppedPackets ?? 0;
      this.switchTemperature = parsed.switchTemperature ?? 38;
      this.logs = parsed.logs ?? [];
      this.alerts = parsed.alerts ?? [];
      this.timeline = parsed.timeline ?? [];
      this.eventHistory = parsed.eventHistory ?? [];
      this.startedAt = parsed.startedAt ?? Date.now();
      this.runState = 'in_progress';
      if (this.phase === 'diagnose') {
        this.simulator.setDeviceStatus('central-switch', 'offline');
        this.switchTemperature = Math.max(97, this.switchTemperature);
        this.instructorMessage = 'Saved incident resumed. Collect evidence before replacing the failed switch.';
      } else {
        this.instructorMessage = 'Saved lab resumed. Continue the active objective.';
      }
      this.render();
    } catch {
      try {
        localStorage.removeItem('network-architect-star-draft');
      } catch {
        // The mode menu remains usable if embedded storage is unavailable.
      }
      this.instructorMessage = 'The saved lab could not be restored. Start a new run.';
      this.render();
    }
  }

  private clearDraft(): void {
    clearSavedRun('easy-1');
  }

  private drawModal(): void {
    this.modalLayer?.destroy(true);
    if (this.modal === 'none') return;
    const layer = this.add.container(0, 0).setDepth(2000);
    this.modalLayer = layer;
    const shade = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0x02070a, 0.78).setOrigin(0).setInteractive();
    const width = Math.min(470, this.scale.width - 40);
    const height = this.modal === 'settings' ? 330 : this.modal === 'pause' ? 388 : 280;
    const x = (this.scale.width - width) / 2;
    const y = (this.scale.height - height) / 2;
    const panel = this.add.rectangle(x, y, width, height, COLORS.panel, 0.99).setOrigin(0).setStrokeStyle(2, COLORS.cyan, 0.75);
    layer.add([shade, panel]);
    const title = this.modal === 'pause' ? 'LAB PAUSED'
      : this.modal === 'leave' ? 'LEAVE THIS LAB?'
        : this.modal === 'restart' ? 'RESTART THIS LAB?'
          : 'SETTINGS';
    layer.add(this.add.text(x + 26, y + 24, title, {
      fontFamily: 'Arial Black, Arial', fontSize: '20px', color: '#f2f8fb',
    }));
    if (this.modal === 'leave') {
      layer.add(this.add.text(x + 26, y + 65, 'Your current progress will be lost unless you save it.', {
        fontFamily: 'Arial', fontSize: '13px', color: '#a9bfca', wordWrap: { width: width - 52 },
      }));
      layer.add(this.uiButton(x + 26, y + 112, width - 52, 42, 'STAY IN LAB', () => this.closeModal(), COLORS.cyan));
      layer.add(this.uiButton(x + 26, y + 162, width - 52, 42, 'SAVE AND EXIT', () => this.saveDraftAndExit(), COLORS.green));
      layer.add(this.uiButton(x + 26, y + 212, width - 52, 42, 'EXIT WITHOUT SAVING', () => {
        abandonLevelRun('easy-1');
        this.scene.start('CampaignBrowser');
      }, COLORS.red));
    } else if (this.modal === 'restart') {
      layer.add(this.add.text(x + 26, y + 65, 'Connections, evidence, and the current score will be reset.', {
        fontFamily: 'Arial', fontSize: '13px', color: '#a9bfca', wordWrap: { width: width - 52 },
      }));
      layer.add(this.uiButton(x + 26, y + 122, width - 52, 42, 'KEEP WORKING', () => this.closeModal(), COLORS.line));
      layer.add(this.uiButton(x + 26, y + 174, width - 52, 42, 'RESTART LEVEL', () => {
        this.clearDraft();
        this.resetLab(true);
        this.render();
      }, COLORS.red));
    } else if (this.modal === 'settings') {
      layer.add(this.add.text(x + 26, y + 67, 'SIMULATION SPEED', { fontFamily: 'Arial Black, Arial', fontSize: '11px', color: '#8da7b6' }));
      [0.5, 1, 2].forEach((speed, index) => {
        layer.add(this.uiButton(x + 26 + index * 116, y + 91, 106, 42, `${speed}x`, () => {
          this.simulationSpeed = speed;
          this.tweens.timeScale = speed;
          this.drawModal();
        }, this.simulationSpeed === speed ? COLORS.cyan : COLORS.line));
      });
      layer.add(this.add.text(x + 26, y + 158, 'TROUBLESHOOTING PANEL', { fontFamily: 'Arial Black, Arial', fontSize: '11px', color: '#8da7b6' }));
      layer.add(this.uiButton(x + 26, y + 184, 126, 42, 'COMPACT', () => { this.bottomPanelHeight = 135; this.drawModal(); }, this.bottomPanelHeight === 135 ? COLORS.cyan : COLORS.line));
      layer.add(this.uiButton(x + 162, y + 184, 126, 42, 'STANDARD', () => { this.bottomPanelHeight = 170; this.drawModal(); }, this.bottomPanelHeight === 170 ? COLORS.cyan : COLORS.line));
      layer.add(this.uiButton(x + 298, y + 184, 126, 42, 'EXPANDED', () => { this.bottomPanelHeight = 225; this.drawModal(); }, this.bottomPanelHeight === 225 ? COLORS.cyan : COLORS.line));
      layer.add(this.uiButton(x + 26, y + 258, width - 52, 42, 'DONE', () => this.closeModal(), COLORS.cyan));
    } else {
      layer.add(this.uiButton(x + 26, y + 68, width - 52, 42, 'RESUME', () => this.closeModal(), COLORS.cyan));
      layer.add(this.uiButton(x + 26, y + 118, width - 52, 42, 'RESTART LEVEL', () => { this.modal = 'restart'; this.drawModal(); }, COLORS.line));
      layer.add(this.uiButton(x + 26, y + 168, width - 52, 42, 'SAVE AND EXIT', () => this.saveDraftAndExit(), COLORS.green));
      layer.add(this.uiButton(x + 26, y + 218, width - 52, 42, 'RETURN TO LABS', () => { this.modal = 'leave'; this.drawModal(); }, COLORS.line));
      layer.add(this.uiButton(x + 26, y + 268, width - 52, 42, 'SETTINGS', () => { this.modal = 'settings'; this.drawModal(); }, COLORS.line));
      layer.add(this.add.text(x + width / 2, y + 330, 'Press Escape to resume', {
        fontFamily: 'Arial', fontSize: '10px', color: '#7894a1',
      }).setOrigin(0.5));
    }
  }

  private finishReview(): void {
    if (this.completionCommitted || !this.completionRequirementsMet()) {
      if (!this.completionCommitted) {
        this.instructorMessage = 'Final verification passed, but required diagnosis or repair evidence is still incomplete.';
        this.phase = 'verify';
        this.render();
      }
      return;
    }
    this.completionCommitted = true;
    this.runState = 'completed';
    const responseSeconds = Math.round((Date.now() - this.startedAt) / 1000);
    this.completionSeconds = responseSeconds;
    this.score = calculateScore({
      legitimateDelivered: this.recoveryDelivered,
      maliciousBlocked: true,
      detectedCorrectly: this.diagnosisCorrect,
      redundantPathAvailable: false,
      totalLatencyMs: this.recoveryDelivered ? 4 : 100,
      cableCost: this.simulator.getState().connections.length,
      responseSeconds,
      unnecessaryChanges: this.unnecessaryChanges + this.hintsUsed,
      falsePositives: this.falsePositives,
    });
    const stars = this.score.total >= 90 ? 3 : this.score.total >= 72 ? 2 : 1;
    const best = completeLevel({
      levelId: 'easy-1',
      score: this.score.total,
      metrics: {
        security: this.score.security,
        availability: this.score.availability,
        cost: this.score.cost,
        stars,
      },
    });
    this.savedBestScore = best.bestScore;
    this.phase = 'review';
    this.instructorMessage = 'Review the evidence, tradeoffs, and score before replaying or returning to the campaign.';
    this.render();
  }

  private completionRequirementsMet(): boolean {
    return this.switchPlaced
      && this.completedObjectives.has('place')
      && this.completedObjectives.has('cable')
      && this.completedObjectives.has('test')
      && this.failureObserved
      && this.evidence.has('packet-loss')
      && this.evidence.has('failed-path')
      && this.evidence.has('switch-inspection')
      && this.evidence.has('single-point')
      && this.diagnosisCorrect
      && this.replacementPlaced
      && this.simulator.device('replacement-switch')?.status === 'online'
      && this.requiredConnectionsComplete('replacement-switch')
      && this.recoveryDelivered;
  }

  private drawReview(layout: Layout): void {
    const score = this.score;
    if (!score) return;
    const w = Math.min(980, layout.canvasW - 30);
    const h = Math.min(560, layout.canvasH - 20);
    const x = layout.canvasX + (layout.canvasW - w) / 2;
    const y = layout.canvasY + (layout.canvasH - h) / 2;
    this.add.rectangle(x, y, w, h, 0x07131d, 0.985).setOrigin(0).setStrokeStyle(2, COLORS.green, 0.9).setDepth(900);
    this.add.text(x + 28, y + 20, 'LEVEL COMPLETE', {
      fontFamily: 'Arial Black, Arial', fontSize: '18px', color: '#62e6a7',
    }).setDepth(901);
    this.add.text(x + 28, y + 47, 'THE CENTRAL CONNECTION', {
      fontFamily: 'Arial Black, Arial', fontSize: '13px', color: '#f2f8fb',
    }).setDepth(901);
    this.add.text(x + w - 28, y + 17, String(score.total), {
      fontFamily: 'Arial Black, Arial', fontSize: '38px', color: '#f4cf66',
    }).setOrigin(1, 0).setDepth(901);
    const diagramY = y + 78;
    const diagramW = (w - 84) / 3;
    this.drawReviewDiagram(x + 24, diagramY, diagramW, 'ORIGINAL', 'online', COLORS.green);
    this.drawReviewDiagram(x + 42 + diagramW, diagramY, diagramW, 'FAILED', 'offline', COLORS.red);
    this.drawReviewDiagram(x + 60 + diagramW * 2, diagramY, diagramW, 'REPAIRED', 'online', COLORS.cyan);
    this.add.text(x + 28, y + 210,
      'Packet path before failure: Computer A → Core Switch → Computer B\nDrop location: Core Switch (offline)\nWhy it failed: every endpoint depended on one central forwarding device.\nRepair: installed a replacement switch, moved four links, then verified the original path.', {
        fontFamily: 'Arial', fontSize: '11px', color: '#c6d6de', lineSpacing: 5, wordWrap: { width: w * 0.52 },
      }).setDepth(901);
    this.add.text(x + 28, y + 306,
      `Completion time: ${this.completionSeconds}s\nHints used: ${this.hintsUsed}\nIncorrect actions: ${this.unnecessaryChanges}\nFinal cable cost: $${this.simulator.getState().connections.length * 25}\nBest score: ${this.savedBestScore}\nStars: ${'★'.repeat(this.savedBestScore >= 90 ? 3 : this.savedBestScore >= 72 ? 2 : 1)}${'☆'.repeat(this.savedBestScore >= 90 ? 0 : this.savedBestScore >= 72 ? 1 : 2)}\nNEWLY UNLOCKED · EASY LAB 2 — THE BACKUP PATH`, {
        fontFamily: 'Arial', fontSize: '11px', color: '#a9bfca', lineSpacing: 5,
      }).setDepth(901);
    const metrics: Array<[string, number]> = [
      ['Security', score.security], ['Availability', score.availability], ['Performance', score.performance],
      ['Cost', score.cost], ['Detection', score.detectionAccuracy], ['Response', score.responseTime],
      ['Resilience', score.resilience], ['Change control', score.unnecessaryChanges], ['False positives', score.falsePositiveImpact],
    ];
    const metricsX = x + w * 0.61;
    metrics.forEach((metric, index) => {
      const rowY = y + 214 + index * 25;
      this.add.text(metricsX, rowY, metric[0], { fontFamily: 'Arial', fontSize: '10px', color: '#8da7b6' }).setDepth(901);
      this.add.rectangle(metricsX + 96, rowY + 5, w * 0.24, 7, 0x173342).setOrigin(0).setDepth(901);
      this.add.rectangle(metricsX + 96, rowY + 5, w * 0.24 * (metric[1] / 100), 7, metric[1] >= 70 ? COLORS.green : COLORS.orange).setOrigin(0).setDepth(902);
      this.add.text(x + w - 30, rowY - 2, String(metric[1]), { fontFamily: 'Arial Black, Arial', fontSize: '11px', color: '#f2f8fb' }).setOrigin(1, 0).setDepth(902);
    });
    this.uiButton(x + 28, y + h - 57, 150, 38, 'REPLAY LEVEL', () => { this.resetLab(true); this.render(); }, COLORS.line).setDepth(902);
    this.uiButton(x + 188, y + h - 57, 218, 38, 'CONTINUE TO EASY LAB 2', () => {
      this.scene.start('NetworkConceptLab', { missionId: 'easy-2' });
    }, COLORS.cyan).setDepth(902);
    this.uiButton(x + 416, y + h - 57, 190, 38, 'RETURN TO CAMPAIGN', () => this.scene.start('CampaignBrowser', { difficulty: 'easy' }), COLORS.line).setDepth(902);
  }

  private drawReviewDiagram(x: number, y: number, width: number, label: string, status: NetworkDevice['status'], color: number): void {
    this.add.rectangle(x, y, width, 108, COLORS.panel2, 0.82).setOrigin(0).setStrokeStyle(1, color, 0.65).setDepth(901);
    this.add.text(x + 10, y + 8, label, { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: `#${color.toString(16).padStart(6, '0')}` }).setDepth(902);
    const centerX = x + width / 2;
    const centerY = y + 60;
    const graphics = this.add.graphics().setDepth(902);
    graphics.lineStyle(2, status === 'online' ? COLORS.blue : COLORS.red, 0.8);
    [[x + 30, y + 38], [x + width - 30, y + 38], [x + 30, y + 86], [x + width - 30, y + 86]].forEach(([nodeX, nodeY]) => {
      graphics.lineBetween(centerX, centerY, nodeX ?? 0, nodeY ?? 0);
      graphics.fillStyle(COLORS.muted, 1).fillCircle(nodeX ?? 0, nodeY ?? 0, 5);
    });
    graphics.fillStyle(status === 'online' ? color : COLORS.red, 1).fillRect(centerX - 13, centerY - 8, 26, 16);
    if (status === 'offline') graphics.lineStyle(3, COLORS.red, 1).lineBetween(centerX - 12, centerY - 12, centerX + 12, centerY + 12);
  }

  private completeObjective(id: string): void {
    if (this.completedObjectives.has(id)) return;
    this.completedObjectives.add(id);
    const label = [...STAR_TOPOLOGY_LEVEL.objectives, ...this.visibleObjectives()].find((objective) => objective.id === id)?.label;
    this.recentObjectiveLabel = label ?? id.replaceAll('-', ' ');
  }

  private drawObjectiveToast(layout: Layout): void {
    const toast = this.add.container(layout.canvasX + layout.canvasW / 2, layout.canvasY + 28).setDepth(850);
    const background = this.add.rectangle(0, 0, Math.min(360, layout.canvasW - 40), 42, COLORS.green, 0.16)
      .setStrokeStyle(1, COLORS.green, 0.9);
    const text = this.add.text(0, 0, `OBJECTIVE COMPLETE  ·  ${this.recentObjectiveLabel.toUpperCase()}`, {
      fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#62e6a7', align: 'center',
      wordWrap: { width: Math.min(330, layout.canvasW - 60) },
    }).setOrigin(0.5);
    toast.add([background, text]);
    this.tweens.add({
      targets: toast,
      y: toast.y - 10,
      alpha: 0,
      delay: 900,
      duration: 360,
      onComplete: () => {
        this.recentObjectiveLabel = '';
        toast.destroy();
      },
    });
  }

  private objectiveComplete(id: string): boolean {
    return this.completedObjectives.has(id);
  }

  private pushLog(message: string): void {
    if (this.logs[0] !== message) this.logs.unshift(message);
  }

  private showHint(): void {
    this.hintsUsed += 1;
    const diagnoseHints = [
      'Test whether Computer A can still reach Computer B.',
      'Trace the path and inspect the device shared by all connections.',
      'The central switch is not forwarding traffic.',
    ];
    const hint = this.phase === 'diagnose'
      ? diagnoseHints[Math.min(this.hintsUsed - 1, diagnoseHints.length - 1)]
      : this.switchPlaced ? STAR_TOPOLOGY_LEVEL.hints[1] : STAR_TOPOLOGY_LEVEL.hints[0];
    this.instructorMessage = `HINT · ${hint ?? 'Inspect the physical path before changing configuration.'}`;
    this.render();
  }

  private cycleSpeed(): void {
    this.simulationSpeed = this.simulationSpeed === 0.5 ? 1 : this.simulationSpeed === 1 ? 2 : 0.5;
    this.tweens.timeScale = this.simulationSpeed;
    this.instructorMessage = `Simulation speed set to ${this.simulationSpeed}x.`;
  }

  private pulseAt(x: number, y: number, color: number): void {
    const ring = this.add.circle(x, y, 12, color, 0.08).setStrokeStyle(3, color, 0.9).setDepth(700);
    this.tweens.add({ targets: ring, scale: 3, alpha: 0, duration: 500 / this.simulationSpeed, onComplete: () => ring.destroy() });
  }

  private flashFailure(): void {
    const point = this.devicePoint('central-switch');
    if (!point) return;
    this.pulseAt(point.x, point.y, COLORS.red);
    this.cameras.main.shake(140, 0.003);
  }

  private uiButton(x: number, y: number, width: number, height: number, label: string, onClick: () => void, color: number): Phaser.GameObjects.Container {
    const container = this.add.container(x + width / 2, y + height / 2).setDepth(300);
    const background = this.add.rectangle(0, 0, width, height, color, color === COLORS.cyan ? 0.92 : 0.18).setStrokeStyle(1, color, 0.9);
    const text = this.add.text(0, 0, label, {
      fontFamily: 'Arial Black, Arial', fontSize: width < 70 ? '9px' : '10px',
      color: color === COLORS.cyan ? '#07131d' : '#f2f8fb', align: 'center', wordWrap: { width: width - 8 },
    }).setOrigin(0.5);
    container.add([background, text]).setSize(Math.max(44, width), Math.max(44, height)).setInteractive({ useHandCursor: true });
    this.bindShortPress(container, onClick, 0.97);
    return container;
  }

  private bindShortPress(
    target: Phaser.GameObjects.Container,
    onClick: () => void,
    activeScale: number,
  ): void {
    let activePointerId = -1;
    let pressedAt = 0;
    let moved = false;
    target.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      activePointerId = pointer.id;
      pressedAt = this.time.now;
      moved = false;
      target.setScale(activeScale);
    });
    target.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (pointer.id !== activePointerId) return;
      moved ||= Phaser.Math.Distance.Between(pointer.downX, pointer.downY, pointer.x, pointer.y) > 10;
    });
    target.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      const intentional = pointer.id === activePointerId
        && !moved
        && this.time.now - pressedAt <= 650;
      activePointerId = -1;
      target.setScale(1);
      if (intentional) onClick();
    });
    target.on('pointerout', () => {
      moved = true;
      target.setScale(1);
    });
  }
}
