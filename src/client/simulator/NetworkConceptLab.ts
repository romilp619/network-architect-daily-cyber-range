import { Scene } from 'phaser';
import * as Phaser from 'phaser';
import { calculateScore, NetworkSimulator } from './engine.ts';
import { conceptLabById } from './conceptLevels.ts';
import {
  applyKeyboardPlacementKey,
  assessBackupBuild,
  assessMeshBuild,
  assessReroute,
  isRackDeviceVisible,
  portCanvasPoint,
  portOffset,
} from './conceptLabTopology.ts';
import { scoreToProgress } from './campaign.ts';
import { missionAccess, saveMissionProgress } from './progress.ts';
import type {
  ConceptLabDefinition,
  NetworkDevice,
  NetworkPacket,
  NetworkPort,
  NetworkState,
  ScoreDimensions,
  SimulationResult,
} from './models.ts';

type ConceptPhase = 'build' | 'test' | 'failure' | 'verify' | 'review';
type LabModal = 'none' | 'pause' | 'leave' | 'restart' | 'settings';
type Point = { x: number; y: number };
type InitData = { missionId?: string };
type VlanBinding = { switchPort: NetworkPort; switchPortNumber: number; vlan: number };
type ConceptDraft = {
  version: 1;
  missionId: string;
  state: NetworkState;
  placed: string[];
  phase: ConceptPhase;
  failedConnectionId: string;
  completed: string[];
  logs: string[];
  hintsUsed: number;
  startedAt: number;
  baselineResult?: SimulationResult | undefined;
};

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

export class NetworkConceptLab extends Scene {
  private missionId = 'easy-2';
  private definition!: ConceptLabDefinition;
  private simulator = new NetworkSimulator({ devices: [], connections: [] });
  private phase: ConceptPhase = 'build';
  private placed = new Set<string>();
  private selectedDeviceId = '';
  private pendingPortId = '';
  private portPoints = new Map<string, Point>();
  private connectionGraphics = new Map<string, Phaser.GameObjects.Graphics>();
  private cablePreview: Phaser.GameObjects.Graphics | undefined;
  private linkCounter = 0;
  private failedConnectionId = '';
  private completed = new Set<string>();
  private logs: string[] = [];
  private lastResult: SimulationResult | undefined;
  private score: ScoreDimensions | undefined;
  private hintsUsed = 0;
  private unnecessaryChanges = 0;
  private startedAt = 0;
  private simulationSpeed = 1;
  private modal: LabModal = 'none';
  private modalLayer: Phaser.GameObjects.Container | undefined;
  private instruction = '';
  private baselineResult: SimulationResult | undefined;
  private keyboardPlacementDeviceId = '';
  private keyboardPlacementPoint: Point = { x: 0.43, y: 0.7 };
  private prefersReducedMotion = false;

  constructor() {
    super('NetworkConceptLab');
  }

  init(data: InitData): void {
    this.missionId = data.missionId ?? 'easy-2';
  }

  create(): void {
    const access = missionAccess(this.missionId);
    if (!access.allowed) {
      this.scene.start('CampaignBrowser', { difficulty: 'easy', notice: access.reason });
      return;
    }
    const definition = conceptLabById(this.missionId);
    if (!definition) {
      this.scene.start('CampaignBrowser');
      return;
    }
    this.definition = definition;
    this.prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.resetLevel();
    this.restoreDraft();
    this.scale.on('resize', this.render, this);
    this.input.on('pointermove', this.updateCablePreview, this);
    this.input.on('pointerup', this.finishCableNearPointer, this);
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.modal === 'none') this.openPause();
      else this.closeModal();
    });
    this.input.keyboard?.on('keydown', this.handleKeyboardPlacement, this);
    this.events.once('shutdown', () => this.input.keyboard?.off('keydown', this.handleKeyboardPlacement, this));
    this.render();
  }

  private resetLevel(): void {
    this.time.removeAllEvents();
    this.simulator = new NetworkSimulator({
      devices: structuredClone(this.definition.devices),
      connections: structuredClone(this.definition.connections),
    });
    this.phase = this.definition.kind === 'redundancy' || this.definition.kind === 'mesh' ? 'build' : 'test';
    this.placed = new Set(this.definition.devices.map((device) => device.id).filter((id) => !this.definition.availableDeviceIds.includes(id)));
    this.selectedDeviceId = '';
    this.pendingPortId = '';
    this.failedConnectionId = '';
    this.completed.clear();
    this.logs = [`LAB · ${this.definition.lesson}`];
    this.lastResult = undefined;
    this.score = undefined;
    this.baselineResult = undefined;
    this.keyboardPlacementDeviceId = '';
    this.keyboardPlacementPoint = { x: 0.43, y: 0.7 };
    this.hintsUsed = 0;
    this.unnecessaryChanges = 0;
    this.startedAt = Date.now();
    this.modal = 'none';
    this.instruction = this.phase === 'build'
      ? 'Build a valid alternate topology, then test the real packet path.'
      : 'Select devices, correct their configuration, and run validation.';
  }

  private layout(): { top: number; left: number; right: number; bottom: number; x: number; y: number; w: number; h: number } {
    const width = this.scale.width;
    const height = this.scale.height;
    const top = 108;
    const left = width < 1150 ? 165 : 210;
    const right = width < 1150 ? 260 : 320;
    const bottom = this.phase === 'review' ? 0 : 150;
    return { top, left, right, bottom, x: left, y: top, w: width - left - right, h: height - top - bottom };
  }

  private render(): void {
    this.children.removeAll(true);
    this.tweens.killAll();
    this.modalLayer = undefined;
    this.portPoints.clear();
    this.connectionGraphics.clear();
    this.cablePreview = undefined;
    const layout = this.layout();
    this.drawBackground(layout);
    this.drawTop(layout);
    this.drawLeft(layout);
    this.drawCanvas(layout);
    this.drawRight(layout);
    if (this.phase !== 'review') this.drawBottom(layout);
    if (this.phase === 'review') this.drawReview(layout);
    if (this.modal !== 'none') this.drawModal();
  }

  private drawBackground(layout: ReturnType<NetworkConceptLab['layout']>): void {
    this.cameras.main.setBackgroundColor(COLORS.ink);
    const graphics = this.add.graphics().setDepth(-20);
    graphics.fillStyle(0x061018, 1).fillRect(0, 0, this.scale.width, this.scale.height);
    graphics.lineStyle(1, COLORS.line, 0.15);
    for (let x = layout.x; x < layout.x + layout.w; x += 42) graphics.lineBetween(x, layout.y, x, layout.y + layout.h);
    for (let y = layout.y; y < layout.y + layout.h; y += 42) graphics.lineBetween(layout.x, y, layout.x + layout.w, y);
  }

  private drawTop(layout: ReturnType<NetworkConceptLab['layout']>): void {
    this.add.rectangle(0, 0, this.scale.width, layout.top, COLORS.ink, 0.99).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.button(14, 9, 108, 34, '← BACK TO LABS', () => this.requestExit(), 'quiet');
    this.button(130, 9, 64, 34, 'HOME', () => this.requestExit(), 'quiet');
    this.add.text(208, 19, `Home / Easy Labs / ${this.definition.title}`, {
      fontFamily: 'Arial', fontSize: '10px', color: '#7894a1',
    });
    this.add.text(16, 55, this.definition.title.toUpperCase(), {
      fontFamily: 'Arial Black, Arial', fontSize: this.scale.width < 1180 ? '17px' : '21px', color: '#f2f8fb',
    });
    this.add.text(16, 85, `EASY LAB ${this.missionId.split('-')[1]}  ·  ${this.definition.concept.toUpperCase()}  ·  ${this.phase.toUpperCase()}`, {
      fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#5eead4',
    });
    this.add.text(Math.min(360, this.scale.width * 0.29), 60, this.instruction, {
      fontFamily: 'Arial', fontSize: '12px', color: '#c4d4dc',
      wordWrap: { width: Math.max(250, this.scale.width - 800) },
    });
    const controlsX = this.scale.width - 382;
    this.button(controlsX, 58, 62, 38, 'PAUSE', () => this.openPause(), 'quiet');
    this.button(controlsX + 68, 58, 68, 38, `SPEED ${this.simulationSpeed}x`, () => this.cycleSpeed(), 'quiet');
    this.button(controlsX + 142, 58, 56, 38, 'HINT', () => this.showHint(), 'quiet');
    this.button(controlsX + 204, 58, 78, 38, 'RESTART', () => { this.modal = 'restart'; this.drawModal(); }, 'danger');
    this.button(controlsX + 288, 58, 80, 38, 'SETTINGS', () => { this.modal = 'settings'; this.drawModal(); }, 'quiet');
  }

  private drawLeft(layout: ReturnType<NetworkConceptLab['layout']>): void {
    this.add.rectangle(0, layout.top, layout.left, layout.h, COLORS.panel, 0.99).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.add.text(14, layout.top + 14, 'OBJECTIVES', { fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#8da7b6' });
    this.definition.objectives.forEach((objective, index) => {
      this.add.text(14, layout.top + 38 + index * 30, `${this.completed.has(objective) ? '✓' : '○'} ${objective}`, {
        fontFamily: 'Arial', fontSize: '10px', color: this.completed.has(objective) ? '#62e6a7' : '#a9bfca',
        wordWrap: { width: layout.left - 28 },
      });
    });
    const rackY = layout.top + 38 + this.definition.objectives.length * 30 + 22;
    this.add.text(14, rackY, 'DEVICE RACK', { fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#8da7b6' });
    const rackDevices = this.definition.availableDeviceIds.filter((id) => isRackDeviceVisible(this.placed, id));
    const placedRackDevices = this.definition.availableDeviceIds.filter((id) => this.placed.has(id));
    if (rackDevices.length === 0 && placedRackDevices.length === 0) {
      this.add.text(14, rackY + 25, 'No extra equipment required.', {
        fontFamily: 'Arial', fontSize: '10px', color: '#7894a1', wordWrap: { width: layout.left - 28 },
      });
    }
    rackDevices.forEach((deviceId, index) => this.drawRackDevice(deviceId, 14, rackY + 28 + index * 78, layout.left - 28, layout));
    placedRackDevices.forEach((deviceId, index) => this.drawPlacedRackStatus(deviceId, 14, rackY + 28 + (rackDevices.length + index) * 78, layout.left - 28));
    this.add.text(14, layout.top + layout.h - 80, `CABLE COST  $${this.simulator.getState().connections.length * 25}\nBUDGET  $${this.definition.budget}`, {
      fontFamily: 'Arial Black, Arial', fontSize: '10px',
      color: this.simulator.getState().connections.length * 25 <= this.definition.budget ? '#f4cf66' : '#ff5f6d',
      lineSpacing: 6,
    });
  }

  private drawRackDevice(
    deviceId: string,
    x: number,
    y: number,
    width: number,
    layout: ReturnType<NetworkConceptLab['layout']>,
  ): void {
    const device = this.simulator.device(deviceId);
    if (!device) return;
    const selected = this.keyboardPlacementDeviceId === deviceId;
    const card = this.add.rectangle(x, y, width, 62, 0xf5b942, 1).setOrigin(0).setStrokeStyle(selected ? 3 : 2, 0xffe08a, 1);
    const iconX = x + 27;
    const iconY = y + 30;
    this.add.rectangle(iconX, iconY, 30, 17, 0x08131f, 0.9).setStrokeStyle(1, 0xffe08a, 1);
    this.add.circle(iconX - 8, iconY - 3, 2, 0xffe08a);
    this.add.circle(iconX, iconY - 3, 2, 0xffe08a);
    this.add.circle(iconX + 8, iconY - 3, 2, 0xffe08a);
    this.add.text(x + 50, y + 10, device.name.toUpperCase(), {
      fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#08131f',
    });
    this.add.text(x + 50, y + 35, selected ? 'ARROWS MOVE · ENTER PLACE' : 'DRAG TO CANVAS', {
      fontFamily: 'Arial Black, Arial', fontSize: selected ? '7px' : '9px', color: '#08131f',
    });
    [0, 7, 14].forEach((offset) => this.add.rectangle(x + width - 14, y + 22 + offset, 10, 2, 0x08131f, 0.8));
    card.setInteractive({ useHandCursor: true });
    this.input.setDraggable(card);
    card.on('pointerdown', () => {
      this.keyboardPlacementDeviceId = deviceId;
      this.keyboardPlacementPoint = { x: device.x, y: device.y };
      this.game.canvas.style.cursor = 'grabbing';
    });
    card.on('pointerover', () => {
      if (!this.prefersReducedMotion) card.setScale(1.015);
      card.setStrokeStyle(3, 0xffe08a, 1);
    });
    card.on('pointerout', () => {
      card.setScale(1);
      card.setStrokeStyle(selected ? 3 : 2, 0xffe08a, 1);
    });
    card.on('drag', (_pointer: Phaser.Input.Pointer, dragX: number, dragY: number) => card.setPosition(dragX - width / 2, dragY - 31));
    card.on('dragend', () => {
      this.game.canvas.style.cursor = 'default';
      const centerX = card.x + width / 2;
      const centerY = card.y + 31;
      const inside = centerX > layout.x + 50 && centerX < layout.x + layout.w - 50 && centerY > layout.y + 50 && centerY < layout.y + layout.h - 50;
      if (!inside) {
        this.logs.unshift('Drop equipment inside the network canvas.');
        this.render();
        return;
      }
      this.placeRackDevice(deviceId, (centerX - layout.x) / layout.w, (centerY - layout.y) / layout.h);
    });
  }

  private drawPlacedRackStatus(deviceId: string, x: number, y: number, width: number): void {
    const device = this.simulator.device(deviceId);
    if (!device) return;
    this.add.rectangle(x, y, width, 62, COLORS.panel2, 0.98).setOrigin(0).setStrokeStyle(2, COLORS.green, 0.85);
    this.add.text(x + 10, y + 10, device.name.toUpperCase(), {
      fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#62e6a7',
    });
    this.add.text(x + 10, y + 32, 'PLACED ON CANVAS', { fontFamily: 'Arial', fontSize: '8px', color: '#a9bfca' });
    this.button(x + width - 66, y + 10, 56, 42, 'LOCATE', () => {
      this.selectedDeviceId = deviceId;
      this.instruction = `${device.name} located. Use its free numbered ports for the independent route.`;
      this.render();
    }, 'safe');
  }

  private placeRackDevice(deviceId: string, normalizedX: number, normalizedY: number): void {
    const device = this.simulator.device(deviceId);
    if (!device || this.placed.has(deviceId)) return;
    device.x = Phaser.Math.Clamp(normalizedX, 0.08, 0.92);
    device.y = Phaser.Math.Clamp(normalizedY, 0.1, 0.9);
    this.placed.add(deviceId);
    this.keyboardPlacementDeviceId = '';
    this.completed.add(this.definition.objectives[0] ?? '');
    this.instruction = 'Use free numbered ports to create an independent second path.';
    this.logs.unshift(`${device.name} placed on canvas.`);
    this.render();
  }

  private handleKeyboardPlacement(event: KeyboardEvent): void {
    if (this.phase !== 'build' || !['Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    const firstAvailable = this.definition.availableDeviceIds.find((deviceId) => !this.placed.has(deviceId)) ?? '';
    if (!firstAvailable && !this.keyboardPlacementDeviceId) return;
    event.preventDefault();
    const result = applyKeyboardPlacementKey({
      selectedDeviceId: this.keyboardPlacementDeviceId,
      x: this.keyboardPlacementPoint.x,
      y: this.keyboardPlacementPoint.y,
    }, event.key, firstAvailable);
    this.keyboardPlacementDeviceId = result.selectedDeviceId;
    this.keyboardPlacementPoint = { x: result.x, y: result.y };
    if (result.commit && result.selectedDeviceId) {
      this.placeRackDevice(result.selectedDeviceId, result.x, result.y);
      return;
    }
    this.instruction = result.selectedDeviceId
      ? 'Keyboard placement: use arrow keys to move the switch, then press Enter or Space to place it.'
      : this.instruction;
    this.render();
  }

  private drawCanvas(layout: ReturnType<NetworkConceptLab['layout']>): void {
    this.add.rectangle(layout.x, layout.y, layout.w, layout.h, 0x081822, 0.74).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.drawConnections(layout);
    this.simulator.getState().devices.forEach((device) => {
      if (!this.placed.has(device.id)) return;
      this.drawDevice(device, layout);
    });
    if (this.keyboardPlacementDeviceId && !this.placed.has(this.keyboardPlacementDeviceId)) {
      const x = layout.x + this.keyboardPlacementPoint.x * layout.w;
      const y = layout.y + this.keyboardPlacementPoint.y * layout.h;
      this.add.circle(x, y, 64, 0xf5b942, 0.12).setStrokeStyle(3, 0xffe08a, 0.95).setDepth(140);
      this.add.rectangle(x, y, 94, 42, 0xf5b942, 0.72).setStrokeStyle(2, 0xffe08a, 1).setDepth(141);
      this.add.text(x, y + 42, 'ENTER / SPACE TO PLACE', {
        fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#ffe08a',
      }).setOrigin(0.5).setDepth(142);
    }
  }

  private drawConnections(layout: ReturnType<NetworkConceptLab['layout']>): void {
    for (const connection of this.simulator.getState().connections) {
      const from = this.portPosition(connection.fromPortId, layout);
      const to = this.portPosition(connection.toPortId, layout);
      if (!from || !to) continue;
      const failed = connection.status === 'down';
      const graphics = this.add.graphics().setDepth(10);
      graphics.lineStyle(failed ? 5 : 4, failed ? COLORS.red : COLORS.blue, failed ? 0.75 : 0.82).lineBetween(from.x, from.y, to.x, to.y);
      this.connectionGraphics.set(connection.id, graphics);
      if (failed) this.tweens.add({ targets: graphics, alpha: 0.2, duration: 420, yoyo: true, repeat: -1 });
      if ((this.definition.kind === 'redundancy' || this.definition.kind === 'mesh') && this.phase === 'build') {
        const midX = (from.x + to.x) / 2;
        const midY = (from.y + to.y) / 2;
        const remove = this.add.circle(midX, midY, 10, COLORS.ink, 0.95).setStrokeStyle(1, COLORS.orange, 0.9).setDepth(120).setInteractive({ useHandCursor: true });
        this.add.text(midX, midY, '×', { fontFamily: 'Arial Black, Arial', fontSize: '12px', color: '#ff9d58' }).setOrigin(0.5).setDepth(121);
        remove.on('pointerup', () => {
          this.simulator.removeConnection(connection.id);
          this.unnecessaryChanges += 1;
          this.render();
        });
      }
    }
  }

  private drawDevice(device: NetworkDevice, layout: ReturnType<NetworkConceptLab['layout']>): void {
    const x = layout.x + device.x * layout.w;
    const y = layout.y + device.y * layout.h;
    const selected = this.selectedDeviceId === device.id;
    const color = device.status === 'online' ? COLORS.cyan : COLORS.red;
    const container = this.add.container(x, y).setDepth(50);
    if (device.kind === 'computer' || device.kind === 'server') {
      container.add(this.add.rectangle(0, -5, 70, 42, 0x12394a).setStrokeStyle(2, color, 0.8));
      container.add(this.add.rectangle(0, -5, 54, 28, 0x07131d));
      container.add(this.add.rectangle(0, 22, 34, 5, COLORS.muted));
    } else {
      container.add(this.add.rectangle(0, 0, 94, 42, device.kind === 'router' ? 0x24577a : 0x1d5368).setStrokeStyle(2, color, 0.8));
      for (let index = 0; index < Math.min(4, device.ports.length); index += 1) {
        container.add(this.add.circle(-27 + index * 18, -7, 3, device.status === 'online' ? COLORS.green : COLORS.red));
      }
    }
    container.add(this.add.text(0, 38, device.name, {
      fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#c7d8e0',
    }).setOrigin(0.5));
    const hit = this.add.circle(x, y, 55, 0xffffff, 0).setStrokeStyle(selected ? 3 : 1, selected ? COLORS.yellow : color, selected ? 0.95 : 0.2)
      .setInteractive({ useHandCursor: true }).setDepth(45);
    let dragged = false;
    hit.on('pointerup', () => {
      if (dragged) return;
      this.selectedDeviceId = device.id;
      this.render();
    });
    if (this.phase === 'build' && (this.definition.kind === 'redundancy' || this.definition.kind === 'mesh')) {
      this.input.setDraggable(hit);
      hit.on('dragstart', () => {
        dragged = false;
        this.selectedDeviceId = device.id;
        hit.setStrokeStyle(3, COLORS.yellow, 0.95);
        this.game.canvas.style.cursor = 'grabbing';
      });
      hit.on('drag', (_pointer: Phaser.Input.Pointer, dragX: number, dragY: number) => {
        dragged = true;
        const nextX = Phaser.Math.Clamp(dragX, layout.x + 62, layout.x + layout.w - 62);
        const nextY = Phaser.Math.Clamp(dragY, layout.y + 62, layout.y + layout.h - 62);
        device.x = (nextX - layout.x) / layout.w;
        device.y = (nextY - layout.y) / layout.h;
        hit.setPosition(nextX, nextY);
        container.setPosition(nextX, nextY);
        this.updatePortPointsForDevice(device, nextX, nextY);
        this.redrawConnectionsForDevice(device.id, layout);
      });
      hit.on('dragend', () => {
        this.game.canvas.style.cursor = 'default';
        this.logs.unshift(`${device.name} moved; attached cable anchors recalculated.`);
        this.render();
      });
    }
    this.drawPorts(device, container);
    this.drawVlanAttachmentBadge(device, container);
    if (selected && this.isRemovableDevice(device.id) && this.phase === 'build') {
      this.drawRemoveDeviceButton(device, container);
    }
  }

  private drawPorts(device: NetworkDevice, container: Phaser.GameObjects.Container): void {
    device.ports.forEach((port, index) => {
      const local = portOffset(device.ports.length, index);
      const point = { x: container.x + local.x, y: container.y + local.y };
      this.portPoints.set(port.id, point);
      const connected = Boolean(this.simulator.connectionForPort(port.id));
      const circle = this.add.circle(local.x, local.y, 8, port.enabled ? (connected ? COLORS.green : COLORS.blue) : COLORS.red, 0.95)
        .setStrokeStyle(2, 0xffffff, 0.75).setDepth(4)
        .setInteractive(new Phaser.Geom.Circle(0, 0, 18), Phaser.Geom.Circle.Contains);
      const number = this.add.text(local.x, local.y, String(index + 1), {
        fontFamily: 'Arial Black, Arial', fontSize: '7px', color: '#07131d',
      }).setOrigin(0.5).setDepth(5);
      container.add([circle, number]);
      if (this.phase === 'build' && (this.definition.kind === 'redundancy' || this.definition.kind === 'mesh')) {
        circle.on('pointerdown', () => this.beginCable(port));
        circle.on('pointerup', () => this.finishCable(port));
      }
    });
  }

  private updatePortPointsForDevice(device: NetworkDevice, x: number, y: number): void {
    device.ports.forEach((port, index) => {
      this.portPoints.set(port.id, this.portPositionForDevice(device, index, x, y));
    });
  }

  private vlanBindingForDevice(device: NetworkDevice): VlanBinding | undefined {
    if (this.definition.kind !== 'vlan' || device.id === 'managed-switch') return undefined;
    const endpointPort = device.ports[0];
    if (!endpointPort) return undefined;
    const connection = this.simulator.connectionForPort(endpointPort.id);
    if (!connection) return undefined;
    const switchPortId = connection.fromPortId === endpointPort.id ? connection.toPortId : connection.fromPortId;
    const switchPort = this.simulator.findPort(switchPortId);
    const managedSwitch = this.simulator.device('managed-switch');
    if (!switchPort || switchPort.deviceId !== managedSwitch?.id) return undefined;
    return {
      switchPort,
      switchPortNumber: managedSwitch.ports.findIndex((port) => port.id === switchPort.id) + 1,
      vlan: switchPort.vlan,
    };
  }

  private expectedVlanForDevice(deviceId: string): number {
    if (deviceId.startsWith('finance-')) return 10;
    if (deviceId.startsWith('engineering-')) return 20;
    return deviceId === 'guest' ? 30 : 0;
  }

  private drawVlanAttachmentBadge(device: NetworkDevice, container: Phaser.GameObjects.Container): void {
    const binding = this.vlanBindingForDevice(device);
    if (!binding) return;
    const expected = this.expectedVlanForDevice(device.id);
    const correct = binding.vlan === expected;
    const onLeft = device.x < 0.5;
    const badge = this.add.text(onLeft ? 58 : -58, -28, `SW P${binding.switchPortNumber}  ·  VLAN ${binding.vlan}`, {
      fontFamily: 'Arial Black, Arial',
      fontSize: '8px',
      color: correct ? '#62e6a7' : '#ffb56f',
      backgroundColor: '#081822',
      padding: { x: 5, y: 3 },
    }).setOrigin(onLeft ? 0 : 1, 0.5).setDepth(8);
    container.add(badge);
  }

  private redrawConnectionsForDevice(
    deviceId: string,
    layout: ReturnType<NetworkConceptLab['layout']>,
  ): void {
    for (const connection of this.simulator.getState().connections) {
      const fromPort = this.simulator.findPort(connection.fromPortId);
      const toPort = this.simulator.findPort(connection.toPortId);
      if (fromPort?.deviceId !== deviceId && toPort?.deviceId !== deviceId) continue;
      const graphics = this.connectionGraphics.get(connection.id);
      const from = this.portPosition(connection.fromPortId, layout);
      const to = this.portPosition(connection.toPortId, layout);
      if (!graphics || !from || !to) continue;
      const failed = connection.status === 'down';
      graphics.clear();
      graphics.lineStyle(failed ? 5 : 4, failed ? COLORS.red : COLORS.blue, failed ? 0.75 : 0.82)
        .lineBetween(from.x, from.y, to.x, to.y);
    }
  }

  private isRemovableDevice(deviceId: string): boolean {
    return this.definition.availableDeviceIds.includes(deviceId) && this.placed.has(deviceId);
  }

  private drawRemoveDeviceButton(device: NetworkDevice, container: Phaser.GameObjects.Container): void {
    const button = this.add.circle(54, -46, 12, 0x311923, 1)
      .setStrokeStyle(2, COLORS.red, 1)
      .setInteractive({ useHandCursor: true })
      .setDepth(12);
    const label = this.add.text(54, -47, '×', {
      fontFamily: 'Arial', fontSize: '18px', fontStyle: 'bold', color: '#ffd8dc',
    }).setOrigin(0.5).setDepth(13);
    container.add([button, label]);
    button.on('pointerdown', (
      _pointer: Phaser.Input.Pointer,
      _localX: number,
      _localY: number,
      event: Phaser.Types.Input.EventData,
    ) => event.stopPropagation());
    button.on('pointerup', (
      _pointer: Phaser.Input.Pointer,
      _localX: number,
      _localY: number,
      event: Phaser.Types.Input.EventData,
    ) => {
      event.stopPropagation();
      this.removePlacedDevice(device.id);
    });
  }

  private removePlacedDevice(deviceId: string): void {
    if (!this.isRemovableDevice(deviceId)) return;
    const device = this.simulator.device(deviceId);
    if (!device) return;
    const portIds = new Set(device.ports.map((port) => port.id));
    const attached = this.simulator.getState().connections.filter((connection) => (
      portIds.has(connection.fromPortId) || portIds.has(connection.toPortId)
    ));
    attached.forEach((connection) => this.simulator.removeConnection(connection.id));
    this.placed.delete(deviceId);
    this.completed.delete(this.definition.objectives[0] ?? '');
    this.selectedDeviceId = '';
    this.pendingPortId = '';
    this.instruction = `${device.name} returned to the device rack.`;
    const cableSummary = attached.length > 0
      ? ` with ${attached.length} attached cable${attached.length === 1 ? '' : 's'}`
      : '';
    this.logs.unshift(`${device.name} removed${cableSummary}.`);
    this.render();
  }

  private portPositionForDevice(device: NetworkDevice, index: number, x: number, y: number): Point {
    const offsetPoint = portOffset(device.ports.length, index);
    return { x: x + offsetPoint.x, y: y + offsetPoint.y };
  }

  private portPosition(portId: string, layout: ReturnType<NetworkConceptLab['layout']>): Point | undefined {
    const port = this.simulator.findPort(portId);
    const device = this.simulator.device(port?.deviceId ?? '');
    if (!port || !device || !this.placed.has(device.id)) return undefined;
    return portCanvasPoint(device, device.ports.findIndex((candidate) => candidate.id === port.id), layout);
  }

  private beginCable(port: NetworkPort): void {
    if (this.simulator.connectionForPort(port.id)) {
      this.logs.unshift('That port is occupied. Remove its cable first.');
      this.render();
      return;
    }
    this.pendingPortId = port.id;
    this.cablePreview = this.add.graphics().setDepth(125);
  }

  private finishCable(port: NetworkPort): void {
    if (!this.pendingPortId || this.pendingPortId === port.id) return;
    const start = this.simulator.findPort(this.pendingPortId);
    if (!start || start.deviceId === port.deviceId || this.simulator.connectionForPort(port.id)) {
      this.logs.unshift('Invalid cable: use a free port on another device.');
      this.clearCable();
      this.render();
      return;
    }
    const result = this.simulator.addConnection({
      id: `concept-link-${this.linkCounter += 1}`,
      fromPortId: start.id,
      toPortId: port.id,
      status: 'up',
      latencyMs: [start.deviceId, port.deviceId].includes('backup-switch') ? 3 : 2,
      capacityMbps: 1000,
      cost: 25,
    });
    this.logs.unshift(result.reason);
    this.clearCable();
    this.updateBuildReadiness();
    this.render();
  }

  private updateCablePreview(pointer: Phaser.Input.Pointer): void {
    if (!this.pendingPortId || !this.cablePreview) return;
    const start = this.portPoints.get(this.pendingPortId);
    if (!start) return;
    this.cablePreview.clear().lineStyle(4, COLORS.yellow, 0.8).lineBetween(start.x, start.y, pointer.x, pointer.y);
  }

  private finishCableNearPointer(pointer: Phaser.Input.Pointer): void {
    this.time.delayedCall(0, () => {
      if (!this.pendingPortId) return;
      const nearest = [...this.portPoints.entries()]
        .map(([id, point]) => ({ id, distance: Phaser.Math.Distance.Between(pointer.x, pointer.y, point.x, point.y) }))
        .filter((candidate) => candidate.distance <= 30)
        .sort((left, right) => left.distance - right.distance)[0];
      const port = nearest ? this.simulator.findPort(nearest.id) : undefined;
      if (port) this.finishCable(port);
      else {
        this.logs.unshift('Cable released away from a valid port.');
        this.clearCable();
        this.render();
      }
    });
  }

  private clearCable(): void {
    this.pendingPortId = '';
    this.cablePreview?.destroy();
    this.cablePreview = undefined;
  }

  private updateBuildReadiness(): void {
    const state = this.simulator.getState();
    if (this.definition.kind === 'redundancy' && this.placed.has('backup-switch')) {
      const assessment = assessBackupBuild(state, this.definition.budget);
      if (assessment.valid) {
        this.completed.add(this.definition.objectives[1] ?? '');
        this.phase = 'test';
        this.instruction = 'Independent primary and backup routes confirmed. Send a baseline packet.';
      } else {
        this.instruction = assessment.reasons[0] ?? 'Connect both endpoints through the separate Backup Switch.';
      }
    }
    if (this.definition.kind === 'mesh') {
      const assessment = assessMeshBuild(state, this.definition.budget);
      if (assessment.valid) {
        this.completed.add(this.definition.objectives[0] ?? '');
        this.phase = 'test';
        this.instruction = 'Four-link partial mesh confirmed. Test Node A → Node D.';
      } else if (state.connections.length >= 4) {
        this.instruction = assessment.reasons[0] ?? 'Build the A–B, A–C, B–D, and C–D links.';
      }
    }
  }

  private drawRight(layout: ReturnType<NetworkConceptLab['layout']>): void {
    const x = layout.x + layout.w;
    this.add.rectangle(x, layout.top, layout.right, layout.h, COLORS.panel, 0.99).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.add.text(x + 14, layout.top + 14, 'SELECTED DEVICE', { fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#8da7b6' });
    const selected = this.simulator.device(this.selectedDeviceId);
    if (!selected) {
      this.add.text(x + 14, layout.top + 43, 'Select a device to inspect or configure it.', {
        fontFamily: 'Arial', fontSize: '11px', color: '#7894a1', wordWrap: { width: layout.right - 28 },
      });
    } else {
      this.drawSelectedConfig(selected, x + 14, layout.top + 42, layout.right - 28);
    }
    this.drawLabAction(x + 14, layout.top + layout.h - 116, layout.right - 28);
  }

  private drawSelectedConfig(device: NetworkDevice, x: number, y: number, width: number): void {
    this.add.text(x, y, device.name, { fontFamily: 'Arial Black, Arial', fontSize: '14px', color: '#f2f8fb' });
    this.add.text(x + width, y, device.status.toUpperCase(), {
      fontFamily: 'Arial Black, Arial', fontSize: '9px', color: device.status === 'online' ? '#62e6a7' : '#ff5f6d',
    }).setOrigin(1, 0);
    this.add.text(x, y + 27, `IP: ${device.config.ipAddress || 'Not assigned'}\nMask: ${device.config.subnetMask}\nGateway: ${device.config.defaultGateway || 'Not set'}\nPorts: ${device.ports.length}`, {
      fontFamily: 'Arial', fontSize: '10px', color: '#a9bfca', lineSpacing: 5,
    });

    if (this.definition.kind === 'subnet' && device.kind === 'computer') {
      const correctIp = device.id === 'subnet-a' ? '192.168.10.10' : device.id === 'subnet-b' ? '192.168.10.12' : '192.168.10.13';
      this.add.text(x, y + 105, 'ADDRESS CONFIGURATION', { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#8da7b6' });
      this.button(x, y + 126, width, 38, `SET ${correctIp} /24`, () => {
        this.simulator.configureDeviceNetwork(device.id, correctIp, '255.255.255.0');
        this.logs.unshift(`${device.name} configured as ${correctIp}/24.`);
        this.render();
      }, 'primary');
      this.button(x, y + 170, width, 36, 'TRY /16 MASK', () => {
        this.simulator.configureDeviceNetwork(device.id, device.config.ipAddress, '255.255.0.0');
        this.logs.unshift(`${device.name} mask changed to /16. Validate the result.`);
        this.render();
      }, 'quiet');
    } else if (this.definition.kind === 'vlan' && device.id === 'managed-switch') {
      this.add.text(x, y + 105, 'ACCESS PORT / CONNECTED DEVICE / VLAN', { fontFamily: 'Arial Black, Arial', fontSize: '8px', color: '#8da7b6' });
      const labelWidth = Math.max(88, Math.min(116, width * 0.42));
      const gap = 4;
      const buttonWidth = Math.max(38, (width - labelWidth - gap * 2) / 3);
      device.ports.slice(0, 5).forEach((port, index) => {
        const rowY = y + 126 + index * 42;
        const connection = this.simulator.connectionForPort(port.id);
        const peerPortId = connection
          ? (connection.fromPortId === port.id ? connection.toPortId : connection.fromPortId)
          : '';
        const peer = this.simulator.device(this.simulator.findPort(peerPortId)?.deviceId ?? '');
        this.add.text(x, rowY + 11, `P${index + 1} · ${peer?.name ?? 'Unused'}`, {
          fontFamily: 'Arial Black, Arial', fontSize: '7px', color: '#c7d8e0',
        });
        [10, 20, 30].forEach((vlan, vlanIndex) => {
          this.button(
            x + labelWidth + vlanIndex * (buttonWidth + gap),
            rowY,
            buttonWidth,
            34,
            String(vlan),
            () => this.assignPortVlan(port.id, vlan),
            port.vlan === vlan ? 'primary' : 'quiet',
          );
        });
      });
    } else if (this.definition.kind === 'vlan' && device.kind === 'computer') {
      const binding = this.vlanBindingForDevice(device);
      this.add.text(x, y + 105, 'PHYSICAL ACCESS MAPPING', { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#8da7b6' });
      this.add.text(x, y + 128, binding
        ? `Local NIC 1  →  Managed Switch P${binding.switchPortNumber}\nCurrent access VLAN: ${binding.vlan}\nRequired VLAN: ${this.expectedVlanForDevice(device.id)}`
        : 'No managed-switch connection found.', {
        fontFamily: 'Arial', fontSize: '10px', color: '#c7d8e0', lineSpacing: 5,
      });
      if (binding) {
        this.button(x, y + 190, width, 38, `CONFIGURE SWITCH PORT P${binding.switchPortNumber}`, () => {
          this.selectedDeviceId = 'managed-switch';
          this.instruction = `${device.name} is physically connected to Managed Switch port P${binding.switchPortNumber}.`;
          this.render();
        }, 'primary');
      }
    } else if (this.definition.kind === 'routing') {
      if (device.id === 'route-a' || device.id === 'route-b') {
        const gateway = device.id === 'route-a' ? '192.168.10.1' : '192.168.20.1';
        this.add.text(x, y + 105, 'DEFAULT GATEWAY', { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#8da7b6' });
        this.button(x, y + 126, width, 38, `SET ${gateway}`, () => {
          this.simulator.configureDeviceNetwork(device.id, device.config.ipAddress, device.config.subnetMask, gateway);
          this.logs.unshift(`${device.name} gateway set to ${gateway}.`);
          this.render();
        }, 'primary');
      } else if (device.id === 'edge-router') {
        this.add.text(x, y + 105, `INTERFACE 1  ${device.ports[0]?.ipAddress}/24\nINTERFACE 2  ${device.ports[1]?.ipAddress}/24`, {
          fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#5eead4', lineSpacing: 8,
        });
      }
    }
  }

  private assignPortVlan(portId: string, vlan: number): void {
    this.simulator.configurePortVlan(portId, vlan);
    const connection = this.simulator.connectionForPort(portId);
    if (connection) {
      const endpointPortId = connection.fromPortId === portId ? connection.toPortId : connection.fromPortId;
      const endpointPort = this.simulator.findPort(endpointPortId);
      if (endpointPort) {
        this.simulator.configurePortVlan(endpointPort.id, vlan);
        const endpoint = this.simulator.device(endpointPort.deviceId);
        if (endpoint) endpoint.config.accessVlan = vlan;
      }
    }
    this.logs.unshift(`${portId} assigned to VLAN ${vlan}.`);
    this.render();
  }

  private drawLabAction(x: number, y: number, width: number): void {
    if (this.phase === 'failure' || this.phase === 'verify') {
      this.button(x, y, width, 42, 'VERIFY ALTERNATE PATH', () => this.runValidation(), 'primary');
      return;
    }
    if (this.phase === 'test') {
      this.button(x, y, width, 42, this.definition.kind === 'subnet' || this.definition.kind === 'vlan' || this.definition.kind === 'routing'
        ? 'RUN CONFIGURATION TESTS'
        : 'SEND BASELINE PACKET', () => this.runValidation(), 'primary');
      return;
    }
    if (this.phase === 'build') {
      this.add.text(x, y, 'Complete the physical topology before testing.', {
        fontFamily: 'Arial', fontSize: '11px', color: '#8da7b6', wordWrap: { width },
      });
    }
  }

  private runValidation(): void {
    if (this.definition.kind === 'subnet') {
      const results = this.definition.packetPairs.map(([source, destination], index) => this.simulatePair(source, destination, `SUBNET-${index + 1}`));
      this.lastResult = results.at(-1);
      this.logs.unshift(...results.map((result) => result.reason));
      if (results.every((result) => result.disposition === 'delivered')) {
        this.definition.objectives.forEach((objective) => this.completed.add(objective));
        this.finishLevel(true, Math.max(...results.map((result) => result.totalLatencyMs)));
      } else {
        this.instruction = 'Validation failed. Inspect the exact IP and duplicate-address reason in the terminal.';
        this.render();
      }
      return;
    }
    if (this.definition.kind === 'vlan') {
      const finance = this.simulatePair('finance-a', 'finance-b', 'FINANCE');
      const engineering = this.simulatePair('engineering-a', 'engineering-b', 'ENGINEERING');
      const guest = this.simulatePair('guest', 'finance-a', 'GUEST-BLOCK');
      this.lastResult = guest;
      this.logs.unshift(finance.reason, engineering.reason, guest.reason);
      const success = finance.disposition === 'delivered' && engineering.disposition === 'delivered' && guest.disposition === 'dropped';
      if (success) {
        this.definition.objectives.forEach((objective) => this.completed.add(objective));
        this.finishLevel(true, finance.totalLatencyMs + engineering.totalLatencyMs);
      } else {
        this.instruction = 'VLAN validation failed. Same-department ports must match; Guest must remain isolated.';
        this.render();
      }
      return;
    }
    if (this.definition.kind === 'routing') {
      const forward = this.simulatePair('route-a', 'route-b', 'ROUTE-FORWARD');
      const reply = this.simulatePair('route-b', 'route-a', 'ROUTE-REPLY');
      this.lastResult = forward.disposition === 'delivered' ? reply : forward;
      this.logs.unshift(`TRACEROUTE: ${forward.path.map((id) => this.simulator.device(id)?.name ?? id).join(' → ')}`, forward.reason, reply.reason);
      if (forward.disposition === 'delivered' && reply.disposition === 'delivered') {
        this.definition.objectives.forEach((objective) => this.completed.add(objective));
        this.animatePacket(forward, () => this.finishLevel(true, forward.totalLatencyMs + reply.totalLatencyMs));
      } else {
        this.instruction = 'Routing failed. Each host needs a gateway inside its own subnet.';
        this.animatePacket(this.lastResult, () => this.render());
      }
      return;
    }

    const [source, destination] = this.definition.packetPairs[0] ?? [];
    if (!source || !destination) return;
    const result = this.simulatePair(source, destination, 'PATH-TEST');
    this.lastResult = result;
    this.logs.unshift(result.reason);
    if (this.phase === 'test') {
      if (result.disposition !== 'delivered') {
        this.instruction = 'No valid baseline path exists. Add links without exceeding available ports.';
        this.animatePacket(result, () => this.render());
        return;
      }
      const expectedBaseline = this.definition.kind === 'mesh'
        ? ['mesh-a', 'mesh-b', 'mesh-d']
        : ['backup-a', 'primary-switch', 'backup-b'];
      if (result.path.join('|') !== expectedBaseline.join('|')) {
        this.instruction = `Baseline used ${result.path.map((deviceId) => this.simulator.device(deviceId)?.name ?? deviceId).join(' → ')}. Rebuild so the primary route is preferred.`;
        this.logs.unshift('BASELINE REJECTED · The expected primary route was not active.');
        this.animatePacket(result, () => this.render());
        return;
      }
      this.completed.add(this.definition.kind === 'mesh' ? this.definition.objectives[1] ?? '' : this.definition.objectives[2] ?? '');
      this.baselineResult = structuredClone(result);
      this.animatePacket(result, () => {
        this.phase = 'failure';
        this.instruction = 'Baseline recorded. Fail one active cable and observe path recalculation.';
        this.failActiveConnection(result);
      });
      return;
    }
    const assessment = assessReroute(
      this.definition.kind === 'mesh' ? 'mesh' : 'redundancy',
      this.simulator.getState(),
      this.baselineResult,
      result,
      this.failedConnectionId,
      this.definition.budget,
    );
    if (assessment.valid) {
      this.completed.add(this.definition.kind === 'mesh' ? this.definition.objectives[3] ?? '' : this.definition.objectives[4] ?? '');
      if (this.simulator.getState().connections.length * 25 <= this.definition.budget) {
        this.completed.add(this.definition.objectives.at(-1) ?? '');
      }
      this.animatePacket(result, () => this.finishLevel(true, result.totalLatencyMs));
    } else {
      this.instruction = assessment.reasons[0] ?? 'The failed link had no independent alternative. Rebuild and test again.';
      this.logs.unshift(...assessment.reasons.map((reason) => `VERIFY · ${reason}`));
      this.phase = 'build';
      this.simulator.setConnectionStatus(this.failedConnectionId, 'up');
      this.failedConnectionId = '';
      this.animatePacket(result, () => this.render());
    }
  }

  private failActiveConnection(result: SimulationResult): void {
    const expectedPair = this.definition.kind === 'mesh' ? ['mesh-b', 'mesh-d'] : ['primary-switch', 'backup-b'];
    const connectionId = result.connectionPath.find((candidateId) => {
      const connection = this.simulator.getState().connections.find((candidate) => candidate.id === candidateId);
      if (!connection) return false;
      const fromDeviceId = this.simulator.findPort(connection.fromPortId)?.deviceId;
      const toDeviceId = this.simulator.findPort(connection.toPortId)?.deviceId;
      return expectedPair.every((deviceId) => fromDeviceId === deviceId || toDeviceId === deviceId);
    });
    if (!connectionId) {
      this.phase = 'build';
      this.render();
      return;
    }
    this.failedConnectionId = connectionId;
    this.simulator.setConnectionStatus(connectionId, 'down');
    this.completed.add(this.definition.kind === 'mesh' ? this.definition.objectives[2] ?? '' : this.definition.objectives[3] ?? '');
    this.logs.unshift(`FAILURE · ${connectionId} disconnected while traffic was active.`);
    this.phase = 'verify';
    this.cameras.main.shake(130, 0.0025);
    this.render();
  }

  private simulatePair(sourceId: string, destinationId: string, label: string): SimulationResult {
    const source = this.simulator.device(sourceId);
    const destination = this.simulator.device(destinationId);
    const sourceVlan = source?.ports[0]?.vlan ?? source?.config.accessVlan ?? 10;
    const packet: NetworkPacket = {
      id: `${label.toLowerCase()}-${Date.now()}`,
      sourceDeviceId: sourceId,
      destinationDeviceId: destinationId,
      sourceIp: source?.config.ipAddress ?? '',
      destinationIp: destination?.config.ipAddress ?? '',
      protocol: 'icmp',
      destinationPort: 0,
      vlan: sourceVlan,
      trafficClass: 'legitimate',
      label,
    };
    return this.simulator.simulate(packet);
  }

  private animatePacket(result: SimulationResult, done: () => void): void {
    if (result.path.length < 2) {
      this.cameras.main.shake(100, 0.002);
      this.time.delayedCall(250, done);
      return;
    }
    const layout = this.layout();
    const point = (deviceId: string): Point | undefined => {
      const device = this.simulator.device(deviceId);
      return device ? { x: layout.x + device.x * layout.w, y: layout.y + device.y * layout.h } : undefined;
    };
    const start = point(result.path[0] ?? '');
    if (!start) {
      done();
      return;
    }
    const color = result.disposition === 'delivered' ? COLORS.green : COLORS.orange;
    const packet = this.add.container(start.x, start.y, [
      this.add.circle(0, 0, 12, color, 0.18),
      this.add.circle(0, 0, 6, color).setStrokeStyle(2, 0xffffff, 0.8),
      this.add.text(0, 18, result.packet.label, { fontFamily: 'Arial Black, Arial', fontSize: '8px', color: '#f2f8fb' }).setOrigin(0.5),
    ]).setDepth(600);
    const travel = (index: number): void => {
      const next = point(result.path[index + 1] ?? '');
      if (!next) {
        packet.destroy();
        done();
        return;
      }
      this.tweens.add({
        targets: packet,
        x: next.x,
        y: next.y,
        duration: 520 / this.simulationSpeed,
        onComplete: () => {
          if (index + 1 >= result.path.length - 1) {
            if (result.disposition !== 'delivered') packet.list.forEach((child) => {
              if (child instanceof Phaser.GameObjects.Arc) child.setFillStyle(COLORS.red);
            });
            this.time.delayedCall(280 / this.simulationSpeed, () => {
              packet.destroy();
              done();
            });
          } else travel(index + 1);
        },
      });
    };
    travel(0);
  }

  private finishLevel(delivered: boolean, latency: number): void {
    this.score = calculateScore({
      legitimateDelivered: delivered,
      maliciousBlocked: this.definition.kind === 'vlan' || this.definition.kind === 'subnet',
      detectedCorrectly: true,
      redundantPathAvailable: this.definition.kind === 'redundancy' || this.definition.kind === 'mesh',
      totalLatencyMs: latency,
      cableCost: this.simulator.getState().connections.length,
      responseSeconds: Math.round((Date.now() - this.startedAt) / 1000),
      unnecessaryChanges: this.unnecessaryChanges + this.hintsUsed,
      falsePositives: 0,
    });
    const previous = saveMissionProgress(this.missionId, scoreToProgress(this.score));
    this.score = { ...this.score, total: previous.bestScore };
    this.clearDraft();
    this.phase = 'review';
    this.instruction = 'Lab complete. Review how the configuration changed actual packet behavior.';
    this.render();
  }

  private drawBottom(layout: ReturnType<NetworkConceptLab['layout']>): void {
    const y = this.scale.height - layout.bottom;
    this.add.rectangle(0, y, this.scale.width, layout.bottom, COLORS.panel, 0.99).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.add.text(14, y + 12, 'TERMINAL / EVENT HISTORY', { fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#5eead4' });
    this.add.text(14, y + 36, this.logs.slice(0, 5).join('\n') || 'No events yet.', {
      fontFamily: 'Consolas, monospace', fontSize: '10px', color: '#a9bfca', lineSpacing: 5,
      wordWrap: { width: this.scale.width * 0.56 },
    });
    const inspectorX = this.scale.width * 0.59;
    this.add.text(inspectorX, y + 12, 'PACKET INSPECTOR', { fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#5eead4' });
    this.add.text(inspectorX, y + 36, this.lastResult
      ? `ID: ${this.lastResult.packet.id}\nPath: ${this.lastResult.path.map((id) => this.simulator.device(id)?.name ?? id).join(' → ')}\nResult: ${this.lastResult.disposition.toUpperCase()} · ${this.lastResult.totalLatencyMs}ms\nReason: ${this.lastResult.reason}`
      : 'No packet selected. Run a validation test.', {
        fontFamily: 'Arial', fontSize: '10px', color: '#a9bfca', lineSpacing: 5,
        wordWrap: { width: this.scale.width * 0.39 - 20 },
      });
  }

  private drawReview(layout: ReturnType<NetworkConceptLab['layout']>): void {
    const score = this.score;
    if (!score) return;
    const width = Math.min(900, layout.w - 30);
    const height = Math.min(540, layout.h - 24);
    const x = layout.x + (layout.w - width) / 2;
    const y = layout.y + (layout.h - height) / 2;
    this.add.rectangle(x, y, width, height, 0x07131d, 0.99).setOrigin(0).setStrokeStyle(2, COLORS.green, 0.9).setDepth(900);
    this.add.text(x + 28, y + 24, 'LAB COMPLETE', { fontFamily: 'Arial Black, Arial', fontSize: '21px', color: '#62e6a7' }).setDepth(901);
    this.add.text(x + 28, y + 58, this.definition.title, { fontFamily: 'Arial Black, Arial', fontSize: '17px', color: '#f2f8fb' }).setDepth(901);
    this.add.text(x + width - 28, y + 20, String(score.total), { fontFamily: 'Arial Black, Arial', fontSize: '42px', color: '#f4cf66' }).setOrigin(1, 0).setDepth(901);
    this.add.text(x + 28, y + 100, this.definition.lesson, {
      fontFamily: 'Arial', fontSize: '13px', color: '#b8cbd5', wordWrap: { width: width - 56 }, lineSpacing: 5,
    }).setDepth(901);
    const metrics: Array<[string, number]> = [
      ['Security', score.security], ['Availability', score.availability], ['Performance', score.performance],
      ['Cost', score.cost], ['Detection', score.detectionAccuracy], ['Resilience', score.resilience],
    ];
    metrics.forEach(([label, value], index) => {
      const rowY = y + 176 + index * 38;
      this.add.text(x + 28, rowY, label, { fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#8da7b6' }).setDepth(901);
      this.add.rectangle(x + 128, rowY + 3, width - 200, 9, 0x173342).setOrigin(0).setDepth(901);
      this.add.rectangle(x + 128, rowY + 3, (width - 200) * value / 100, 9, value >= 70 ? COLORS.green : COLORS.orange).setOrigin(0).setDepth(902);
      this.add.text(x + width - 28, rowY - 3, String(value), { fontFamily: 'Arial Black, Arial', fontSize: '11px', color: '#f2f8fb' }).setOrigin(1, 0).setDepth(902);
    });
    this.button(x + 28, y + height - 58, 160, 40, 'REPLAY LAB', () => {
      this.resetLevel();
      this.render();
    }, 'quiet').setDepth(902);
    const nextNumber = Number(this.missionId.split('-')[1] ?? '2') + 1;
    this.button(x + 198, y + height - 58, 190, 40, nextNumber <= 6 ? 'NEXT PLAYABLE LAB' : 'RETURN TO LABS', () => {
      if (nextNumber <= 6) this.scene.start('NetworkConceptLab', { missionId: `easy-${nextNumber}` });
      else this.scene.start('CampaignBrowser', { difficulty: 'easy' });
    }, 'primary').setDepth(902);
    this.button(x + 398, y + height - 58, 170, 40, 'BACK TO LABS', () => this.scene.start('CampaignBrowser', { difficulty: 'easy' }), 'quiet').setDepth(902);
  }

  private showHint(): void {
    this.hintsUsed += 1;
    this.instruction = `HINT · ${this.definition.hints[Math.min(this.hintsUsed - 1, this.definition.hints.length - 1)] ?? this.definition.lesson}`;
    this.render();
  }

  private cycleSpeed(): void {
    this.simulationSpeed = this.simulationSpeed === 0.5 ? 1 : this.simulationSpeed === 1 ? 2 : 0.5;
    this.tweens.timeScale = this.simulationSpeed;
    this.render();
  }

  private openPause(): void {
    this.tweens.pauseAll();
    this.modal = 'pause';
    this.drawModal();
  }

  private requestExit(): void {
    this.tweens.pauseAll();
    this.modal = 'leave';
    this.drawModal();
  }

  private closeModal(): void {
    this.modalLayer?.destroy(true);
    this.modalLayer = undefined;
    this.modal = 'none';
    this.tweens.resumeAll();
  }

  private drawModal(): void {
    this.modalLayer?.destroy(true);
    const layer = this.add.container(0, 0).setDepth(2000);
    this.modalLayer = layer;
    const shade = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0x02070a, 0.8).setOrigin(0).setInteractive();
    const width = Math.min(460, this.scale.width - 40);
    const height = this.modal === 'pause' ? 360 : this.modal === 'settings' ? 270 : 260;
    const x = (this.scale.width - width) / 2;
    const y = (this.scale.height - height) / 2;
    layer.add([shade, this.add.rectangle(x, y, width, height, COLORS.panel, 1).setOrigin(0).setStrokeStyle(2, COLORS.cyan, 0.8)]);
    const title = this.modal === 'pause' ? 'LAB PAUSED' : this.modal === 'leave' ? 'LEAVE THIS LAB?' : this.modal === 'restart' ? 'RESTART LEVEL?' : 'SETTINGS';
    layer.add(this.add.text(x + 25, y + 22, title, { fontFamily: 'Arial Black, Arial', fontSize: '20px', color: '#f2f8fb' }));
    if (this.modal === 'pause') {
      layer.add(this.button(x + 25, y + 65, width - 50, 42, 'RESUME', () => this.closeModal(), 'primary'));
      layer.add(this.button(x + 25, y + 115, width - 50, 42, 'RESTART LEVEL', () => { this.modal = 'restart'; this.drawModal(); }, 'quiet'));
      layer.add(this.button(x + 25, y + 165, width - 50, 42, 'SAVE AND EXIT', () => this.saveDraftAndExit(), 'safe'));
      layer.add(this.button(x + 25, y + 215, width - 50, 42, 'RETURN TO LABS', () => { this.modal = 'leave'; this.drawModal(); }, 'quiet'));
      layer.add(this.button(x + 25, y + 265, width - 50, 42, 'SETTINGS', () => { this.modal = 'settings'; this.drawModal(); }, 'quiet'));
    } else if (this.modal === 'leave') {
      layer.add(this.add.text(x + 25, y + 60, 'Your current progress will be lost unless you save it.', {
        fontFamily: 'Arial', fontSize: '13px', color: '#a9bfca', wordWrap: { width: width - 50 },
      }));
      layer.add(this.button(x + 25, y + 105, width - 50, 40, 'STAY', () => this.closeModal(), 'primary'));
      layer.add(this.button(x + 25, y + 151, width - 50, 40, 'SAVE AND EXIT', () => this.saveDraftAndExit(), 'safe'));
      layer.add(this.button(x + 25, y + 197, width - 50, 40, 'EXIT WITHOUT SAVING', () => {
        this.clearDraft();
        this.scene.start('CampaignBrowser', { difficulty: 'easy' });
      }, 'danger'));
    } else if (this.modal === 'restart') {
      layer.add(this.add.text(x + 25, y + 62, 'All current configuration, links, and test evidence will be reset.', {
        fontFamily: 'Arial', fontSize: '13px', color: '#a9bfca', wordWrap: { width: width - 50 },
      }));
      layer.add(this.button(x + 25, y + 118, width - 50, 42, 'KEEP WORKING', () => this.closeModal(), 'quiet'));
      layer.add(this.button(x + 25, y + 170, width - 50, 42, 'RESTART LEVEL', () => {
        this.clearDraft();
        this.resetLevel();
        this.render();
      }, 'danger'));
    } else {
      layer.add(this.add.text(x + 25, y + 66, 'Simulation speed changes packet animation without changing topology results.', {
        fontFamily: 'Arial', fontSize: '12px', color: '#a9bfca', wordWrap: { width: width - 50 },
      }));
      [0.5, 1, 2].forEach((speed, index) => {
        layer.add(this.button(x + 25 + index * 132, y + 112, 120, 42, `${speed}x`, () => {
          this.simulationSpeed = speed;
          this.tweens.timeScale = speed;
          this.drawModal();
        }, this.simulationSpeed === speed ? 'primary' : 'quiet'));
      });
      layer.add(this.button(x + 25, y + 184, width - 50, 42, 'DONE', () => this.closeModal(), 'primary'));
    }
  }

  private draftKey(): string {
    return `network-architect-draft-${this.missionId}`;
  }

  private saveDraftAndExit(): void {
    const draft: ConceptDraft = {
      version: 1,
      missionId: this.missionId,
      state: structuredClone(this.simulator.getState()),
      placed: [...this.placed],
      phase: this.phase,
      failedConnectionId: this.failedConnectionId,
      completed: [...this.completed],
      logs: this.logs,
      hintsUsed: this.hintsUsed,
      startedAt: this.startedAt,
      baselineResult: this.baselineResult ? structuredClone(this.baselineResult) : undefined,
    };
    try {
      localStorage.setItem(this.draftKey(), JSON.stringify(draft));
    } catch {
      this.logs.unshift('Save unavailable in this embedded browser.');
      this.closeModal();
      this.render();
      return;
    }
    this.scene.start('CampaignBrowser', { difficulty: 'easy' });
  }

  private restoreDraft(): void {
    try {
      const parsed = JSON.parse(localStorage.getItem(this.draftKey()) ?? 'null') as Partial<ConceptDraft> | null;
      if (!parsed || parsed.version !== 1 || parsed.missionId !== this.missionId || !parsed.state) return;
      this.simulator = new NetworkSimulator(structuredClone(parsed.state));
      this.placed = new Set(parsed.placed ?? []);
      this.phase = parsed.phase ?? this.phase;
      this.failedConnectionId = parsed.failedConnectionId ?? '';
      this.completed = new Set(parsed.completed ?? []);
      this.logs = parsed.logs ?? this.logs;
      this.hintsUsed = parsed.hintsUsed ?? 0;
      this.startedAt = parsed.startedAt ?? Date.now();
      this.baselineResult = parsed.baselineResult ? structuredClone(parsed.baselineResult) : undefined;
      this.instruction = 'Saved lab resumed. Continue the active objective.';
    } catch {
      this.clearDraft();
    }
  }

  private clearDraft(): void {
    try {
      localStorage.removeItem(this.draftKey());
    } catch {
      // Draft cleanup is best-effort inside embedded browsers.
    }
  }

  private button(
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    onClick: () => void,
    variant: 'primary' | 'quiet' | 'safe' | 'danger',
  ): Phaser.GameObjects.Container {
    const color = variant === 'primary' ? COLORS.cyan : variant === 'safe' ? COLORS.green : variant === 'danger' ? COLORS.red : COLORS.line;
    const container = this.add.container(x + width / 2, y + height / 2).setDepth(500);
    const background = this.add.rectangle(0, 0, width, height, color, variant === 'primary' ? 0.95 : 0.18).setStrokeStyle(1, color, 0.9);
    const text = this.add.text(0, 0, label, {
      fontFamily: 'Arial Black, Arial', fontSize: width < 80 ? '8px' : '9px',
      color: variant === 'primary' ? '#07131d' : '#f2f8fb', align: 'center', wordWrap: { width: width - 8 },
    }).setOrigin(0.5);
    container.add([background, text]).setSize(Math.max(44, width), Math.max(44, height)).setInteractive({ useHandCursor: true });
    container.on('pointerover', () => background.setFillStyle(color, variant === 'primary' ? 0.78 : 0.3));
    container.on('pointerout', () => background.setFillStyle(color, variant === 'primary' ? 0.95 : 0.18));
    container.on('pointerup', onClick);
    return container;
  }
}
