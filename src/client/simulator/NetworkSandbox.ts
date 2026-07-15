import { Scene } from 'phaser';
import * as Phaser from 'phaser';
import { NetworkSimulator } from './engine.ts';
import { createDevice } from './levels.ts';
import { drawDeviceVisual } from './deviceVisuals.ts';
import { portOffsets } from './devicePresentation.ts';
import { SANDBOX_CATEGORIES, sandboxDevicesFor } from './sandboxCatalog.ts';
import {
  clearNetworkUi,
  publishNetworkUi,
  registerNetworkUiActions,
  type SandboxUiState,
  type UiAction,
} from '../ui/uiBridge.ts';
import type {
  FirewallRule,
  NetworkConnection,
  NetworkDevice,
  NetworkPacket,
  NetworkPort,
  NetworkState,
  SimulationResult,
} from './models.ts';
import type { SandboxCategory, SandboxDeviceTemplate } from './sandboxCatalog.ts';

type Point = { x: number; y: number };
type PortVisual = { circle: Phaser.GameObjects.Arc; label: Phaser.GameObjects.Text };
type SandboxTab = 'configure' | 'scenarios';
type ScenarioTab = 'failures' | 'attacks';
type SandboxModal = 'none' | 'pause' | 'leave' | 'reset' | 'settings';

type SandboxSave = {
  version: 1;
  state: NetworkState;
  sourceDeviceId: string;
  destinationDeviceId: string;
  logs: string[];
  deviceCounter: number;
  connectionCounter: number;
};

const SAVE_KEY = 'network-architect-sandbox-v1';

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

export class NetworkSandbox extends Scene {
  private simulator = new NetworkSimulator({ devices: [], connections: [] });
  private category: SandboxCategory = 'all';
  private rightTab: SandboxTab = 'configure';
  private scenarioTab: ScenarioTab = 'failures';
  private selectedDeviceId = '';
  private sourceDeviceId = '';
  private destinationDeviceId = '';
  private pendingPortId = '';
  private portPoints = new Map<string, Point>();
  private devicePortVisuals = new Map<string, PortVisual[]>();
  private connectionVisuals = new Map<string, Phaser.GameObjects.Graphics>();
  private cablePreview: Phaser.GameObjects.Graphics | undefined;
  private deviceCounter = 0;
  private connectionCounter = 0;
  private logs: string[] = ['SANDBOX READY · Add devices, connect ports, then send a packet.'];
  private lastResult: SimulationResult | undefined;
  private modal: SandboxModal = 'none';
  private modalLayer: Phaser.GameObjects.Container | undefined;
  private simulationSpeed = 1;
  private rackPage = 0;

  constructor() {
    super('NetworkSandbox');
  }

  create(): void {
    registerNetworkUiActions((action) => this.handleUiAction(action));
    this.scale.on('resize', this.render, this);
    this.input.on('pointermove', this.updateCablePreview, this);
    this.input.on('pointerup', this.finishCableNearPointer, this);
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.modal === 'none') this.openPause();
      else this.closeModal();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off('resize', this.render, this);
      clearNetworkUi();
    });
    this.render();
  }

  private layout(): { top: number; left: number; right: number; bottom: number; x: number; y: number; w: number; h: number } {
    const top = 108;
    const left = this.scale.width < 1250 ? 220 : 260;
    const right = this.scale.width < 1250 ? 290 : 340;
    const bottom = 168;
    return { top, left, right, bottom, x: left, y: top, w: this.scale.width - left - right, h: this.scale.height - top - bottom };
  }

  private render(): void {
    this.children.removeAll(true);
    this.tweens.killAll();
    this.modalLayer = undefined;
    this.portPoints.clear();
    this.devicePortVisuals.clear();
    this.connectionVisuals.clear();
    this.cablePreview = undefined;
    const layout = this.layout();
    this.drawBackground(layout);
    this.publishUi();
    const legacyUi = false;
    if (legacyUi) {
      this.drawTop(layout);
      this.drawRack(layout);
      this.drawRight(layout);
      this.drawBottom(layout);
    }
    this.drawCanvas(layout);
    if (this.modal !== 'none') this.drawModal();
  }

  private publishUi(): void {
    const state = this.simulator.getState();
    const selected = this.simulator.device(this.selectedDeviceId);
    const result = this.lastResult;
    const packetSummary = result
      ? `${result.packet.label} / ${result.disposition.toUpperCase()} / ${result.totalLatencyMs}ms\nPath: ${result.path.join(' -> ') || 'none'}\nReason: ${result.reason}\nAlerts: ${result.alerts.length}`
      : 'No packet selected. Choose source and target devices, then run Ping, Trace, TCP, or UDP.';
    const uiState: SandboxUiState = {
      screen: 'sandbox',
      speed: this.simulationSpeed,
      category: this.category,
      categories: SANDBOX_CATEGORIES.map((category) => ({ id: category.id, label: category.label })),
      devices: sandboxDevicesFor(this.category).map((template) => ({
        id: template.id, name: template.name, description: template.description,
        category: template.category, ports: template.ports, cost: this.deviceCost(template),
      })),
      deviceCount: state.devices.length,
      linkCount: state.connections.length,
      rightTab: this.rightTab,
      scenarioTab: this.scenarioTab,
      logs: this.logs,
      packetSummary,
    };
    if (selected) {
      uiState.selected = {
        id: selected.id,
        name: selected.name,
        kind: selected.kind,
        status: selected.status,
        ipAddress: selected.config.ipAddress,
        subnetMask: selected.config.subnetMask,
        defaultGateway: selected.config.defaultGateway,
        vlan: selected.config.accessVlan,
        interfaceEnabled: selected.ports[0]?.enabled ?? false,
        source: selected.id === this.sourceDeviceId,
        target: selected.id === this.destinationDeviceId,
        capabilities: {
          routing: selected.capabilities.routing,
          filtering: selected.capabilities.filtering,
          endpoint: selected.capabilities.endpoint,
          monitoring: selected.capabilities.monitoring,
        },
        monitoringEnabled: selected.config.monitoringEnabled,
        hasRoutes: selected.config.routes.length > 0,
        firewallDefault: selected.config.defaultFirewallAction,
        firewallRuleCount: selected.config.firewallRules.length,
        services: selected.config.enabledServices ?? [],
      };
    }
    publishNetworkUi(uiState);
  }

  private handleUiAction(action: UiAction): void {
    if (action.type === 'sandbox-exit') this.requestExit();
    else if (action.type === 'sandbox-pause') this.openPause();
    else if (action.type === 'sandbox-speed') this.cycleSpeed();
    else if (action.type === 'sandbox-save') this.saveTopology();
    else if (action.type === 'sandbox-load') this.loadTopology();
    else if (action.type === 'sandbox-reset') { this.modal = 'reset'; this.drawModal(); }
    else if (action.type === 'sandbox-category' && typeof action.value === 'string') {
      const category = SANDBOX_CATEGORIES.find((candidate) => candidate.id === action.value);
      if (category) { this.category = category.id; this.rackPage = 0; this.render(); }
    } else if (action.type === 'sandbox-place' && typeof action.value === 'string') {
      const template = sandboxDevicesFor('all').find((candidate) => candidate.id === action.value);
      if (!template) return;
      const layout = this.layout();
      const bounds = this.game.canvas.getBoundingClientRect();
      const x = action.x === undefined ? layout.x + layout.w / 2 : (action.x - bounds.left) * (this.scale.width / bounds.width);
      const y = action.y === undefined ? layout.y + layout.h / 2 : (action.y - bounds.top) * (this.scale.height / bounds.height);
      this.addTemplate(template, x, y, layout);
    } else if (action.type === 'sandbox-right-tab' && (action.value === 'configure' || action.value === 'scenarios')) {
      this.rightTab = action.value; this.render();
    } else if (action.type === 'sandbox-scenario-tab' && (action.value === 'failures' || action.value === 'attacks')) {
      this.scenarioTab = action.value; this.render();
    } else if (action.type === 'sandbox-source') { this.sourceDeviceId = this.selectedDeviceId; this.render(); }
    else if (action.type === 'sandbox-target') { this.destinationDeviceId = this.selectedDeviceId; this.render(); }
    else if (action.type === 'sandbox-apply-config' && typeof action.value === 'string') this.applyUiConfiguration(action.value);
    else if (action.type === 'sandbox-config-reset') this.render();
    else if (action.type === 'sandbox-route') this.withSelected((device) => this.toggleRoute(device));
    else if (action.type === 'sandbox-firewall-default') this.withSelected((device) => this.toggleFirewallDefault(device));
    else if (action.type === 'sandbox-firewall-rules') this.withSelected((device) => this.installFirewallRules(device));
    else if (action.type === 'sandbox-services') this.withSelected((device) => this.cycleServices(device));
    else if (action.type === 'sandbox-monitoring') this.withSelected((device) => {
      device.config.monitoringEnabled = !device.config.monitoringEnabled;
      this.logs.unshift(`MONITOR / ${device.name} ${device.config.monitoringEnabled ? 'enabled' : 'disabled'}.`);
      this.render();
    });
    else if (action.type === 'sandbox-delete') this.deleteSelected();
    else if (action.type === 'sandbox-failure' && typeof action.value === 'string') this.injectFailure(action.value);
    else if (action.type === 'sandbox-attack' && typeof action.value === 'string') this.injectAttack(action.value);
    else if (action.type === 'sandbox-restore') this.restoreAll();
    else if (action.type === 'sandbox-ping') this.runDiagnostic('ping');
    else if (action.type === 'sandbox-trace') this.runDiagnostic('trace');
    else if (action.type === 'sandbox-tcp') this.sendPacket('tcp', 443, 'legitimate', 'HTTPS');
    else if (action.type === 'sandbox-udp') this.sendPacket('udp', 53, 'legitimate', 'DNS');
    else if (action.type === 'sandbox-inspect') this.inspectLast();
  }

  private withSelected(callback: (device: NetworkDevice) => void): void {
    const selected = this.simulator.device(this.selectedDeviceId);
    if (selected) callback(selected);
  }

  private applyUiConfiguration(value: string): void {
    const device = this.simulator.device(this.selectedDeviceId);
    if (!device) return;
    try {
      const config = JSON.parse(value) as { ipAddress: string; subnetMask: string; defaultGateway: string; vlan: number; interfaceEnabled: boolean };
      this.simulator.configureDeviceNetwork(device.id, config.ipAddress.trim(), config.subnetMask, config.defaultGateway.trim());
      device.config.accessVlan = config.vlan;
      device.ports.forEach((port) => { port.vlan = config.vlan; });
      const firstPort = device.ports[0];
      if (firstPort) this.simulator.setPortEnabled(firstPort.id, config.interfaceEnabled);
      this.logs.unshift(`CONFIG / ${device.name} network settings applied.`);
    } catch {
      this.logs.unshift('CONFIG ERROR / The supplied network settings are invalid.');
    }
    this.render();
  }

  private drawBackground(layout: ReturnType<NetworkSandbox['layout']>): void {
    this.cameras.main.setBackgroundColor(COLORS.ink);
    const graphics = this.add.graphics().setDepth(-20);
    graphics.fillStyle(0x061018, 1).fillRect(0, 0, this.scale.width, this.scale.height);
    graphics.lineStyle(1, COLORS.line, 0.14);
    for (let x = layout.x; x < layout.x + layout.w; x += 38) graphics.lineBetween(x, layout.y, x, layout.y + layout.h);
    for (let y = layout.y; y < layout.y + layout.h; y += 38) graphics.lineBetween(layout.x, y, layout.x + layout.w, y);
  }

  private drawTop(layout: ReturnType<NetworkSandbox['layout']>): void {
    this.add.rectangle(0, 0, this.scale.width, layout.top, COLORS.ink, 0.99).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.button(14, 9, 124, 34, '← RETURN TO LABS', () => this.requestExit(), 'quiet');
    this.button(146, 9, 62, 34, 'HOME', () => this.requestExit(), 'quiet');
    this.add.text(222, 19, 'Home / Sandbox / Free Build', { fontFamily: 'Arial', fontSize: '10px', color: '#7894a1' });
    this.add.text(16, 55, 'NETWORK SANDBOX', {
      fontFamily: 'Arial Black, Arial', fontSize: this.scale.width < 1180 ? '17px' : '21px', color: '#f2f8fb',
    });
    this.add.text(16, 84, 'FREE BUILD  ·  LIVE SIMULATION', { fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#5eead4' });
    this.add.text(Math.min(330, this.scale.width * 0.27), 62, 'Build any topology. Every cable, address, rule, service, and injected event affects packet delivery.', {
      fontFamily: 'Arial', fontSize: '12px', color: '#c4d4dc', wordWrap: { width: Math.max(260, this.scale.width - 790) },
    });
    const controlsX = this.scale.width - 376;
    this.button(controlsX, 58, 62, 38, 'PAUSE', () => this.openPause(), 'quiet');
    this.button(controlsX + 68, 58, 68, 38, `${this.simulationSpeed}x`, () => this.cycleSpeed(), 'quiet');
    this.button(controlsX + 142, 58, 62, 38, 'SAVE', () => this.saveTopology(), 'safe');
    this.button(controlsX + 210, 58, 62, 38, 'LOAD', () => this.loadTopology(), 'quiet');
    this.button(controlsX + 278, 58, 86, 38, 'RESET', () => { this.modal = 'reset'; this.drawModal(); }, 'danger');
  }

  private drawRack(layout: ReturnType<NetworkSandbox['layout']>): void {
    this.add.rectangle(0, layout.top, layout.left, layout.h, COLORS.panel, 0.99).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.add.text(14, layout.top + 14, 'DEVICE RACK', { fontFamily: 'Arial Black, Arial', fontSize: '11px', color: '#f2f8fb' });
    const tabWidth = (layout.left - 28) / 3;
    SANDBOX_CATEGORIES.forEach((category, index) => {
      const row = Math.floor(index / 3);
      const column = index % 3;
      this.button(14 + column * tabWidth, layout.top + 38 + row * 40, tabWidth - 4, 34, category.label, () => {
        this.category = category.id;
        this.rackPage = 0;
        this.render();
      }, this.category === category.id ? 'primary' : 'quiet');
    });
    const devices = sandboxDevicesFor(this.category);
    const perPage = 4;
    const pages = Math.max(1, Math.ceil(devices.length / perPage));
    this.rackPage = Phaser.Math.Clamp(this.rackPage, 0, pages - 1);
    devices.slice(this.rackPage * perPage, this.rackPage * perPage + perPage).forEach((template, index) => {
      this.drawRackCard(template, 14, layout.top + 128 + index * 76, layout.left - 28, layout);
    });
    if (pages > 1) {
      this.button(14, layout.top + layout.h - 90, 44, 34, '←', () => { this.rackPage = Math.max(0, this.rackPage - 1); this.render(); }, 'quiet');
      this.add.text(layout.left / 2, layout.top + layout.h - 73, `${this.rackPage + 1} / ${pages}`, { fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#8da7b6' }).setOrigin(0.5);
      this.button(layout.left - 58, layout.top + layout.h - 90, 44, 34, '→', () => { this.rackPage = Math.min(pages - 1, this.rackPage + 1); this.render(); }, 'quiet');
    }
    this.add.text(14, layout.top + layout.h - 44, `${this.simulator.getState().devices.length} DEVICES  ·  ${this.simulator.getState().connections.length} LINKS`, {
      fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#f4cf66',
    });
  }

  private drawRackCard(template: SandboxDeviceTemplate, x: number, y: number, width: number, layout: ReturnType<NetworkSandbox['layout']>): void {
    const card = this.add.rectangle(x, y, width, 64, COLORS.panel2, 0.96).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    const rackVisual = drawDeviceVisual(this, { id: template.id, name: template.name, kind: template.kind, status: 'online' }, x + 35, y + 29, { label: '' });
    rackVisual.container.setScale(0.38).setDepth(22);
    this.add.text(x + 70, y + 8, template.name.toUpperCase(), { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#f2f8fb' });
    this.add.text(x + 70, y + 25, template.description, { fontFamily: 'Arial', fontSize: '8px', color: '#8da7b6', wordWrap: { width: width - 126 } });
    this.add.text(x + width - 48, y + 12, `${template.ports}P`, { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#5eead4' });
    this.add.text(x + width - 48, y + 32, `$${this.deviceCost(template)}`, { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#f4cf66' });
    card.setInteractive({ useHandCursor: true });
    this.input.setDraggable(card);
    let dragged = false;
    card.on('dragstart', () => { dragged = true; });
    card.on('pointerup', () => {
      if (!dragged) this.addTemplate(template, layout.x + layout.w * 0.5, layout.y + layout.h * 0.5, layout);
    });
    card.on('dragend', (_pointer: Phaser.Input.Pointer, dragX: number, dragY: number) => {
      this.addTemplate(template, dragX, dragY, layout);
      this.time.delayedCall(0, () => { dragged = false; });
    });
  }

  private addTemplate(template: SandboxDeviceTemplate, x: number, y: number, layout: ReturnType<NetworkSandbox['layout']>): void {
    const inside = x > layout.x + 40 && x < layout.x + layout.w - 40 && y > layout.y + 40 && y < layout.y + layout.h - 40;
    const targetX = inside ? x : layout.x + layout.w * (0.38 + (this.deviceCounter % 4) * 0.08);
    const targetY = inside ? y : layout.y + layout.h * (0.36 + (this.deviceCounter % 3) * 0.13);
    const id = `${template.id}-${this.deviceCounter += 1}`;
    const typeIndex = this.simulator.getState().devices.filter((device) => device.id.startsWith(`${template.id}-`)).length + 1;
    const base = template.kind === 'attacker' ? '198.51.100' : '10.0.10';
    const device = createDevice(id, `${template.name} ${typeIndex}`, template.kind,
      Phaser.Math.Clamp((targetX - layout.x) / layout.w, 0.08, 0.92),
      Phaser.Math.Clamp((targetY - layout.y) / layout.h, 0.1, 0.9), template.ports, `${base}.${10 + this.deviceCounter}`);
    if (template.defaultServices) device.config.enabledServices = [...template.defaultServices];
    this.simulator.addDevice(device);
    this.selectedDeviceId = id;
    if (!this.sourceDeviceId && device.capabilities.endpoint) this.sourceDeviceId = id;
    else if (!this.destinationDeviceId && device.capabilities.endpoint) this.destinationDeviceId = id;
    this.logs.unshift(`PLACED · ${device.name} with ${template.ports} available ports.`);
    this.render();
  }

  private deviceCost(template: SandboxDeviceTemplate): number {
    if (template.category === 'endpoints') return template.kind === 'attacker' ? 0 : 5;
    if (template.kind === 'firewall' || template.kind === 'vpn') return 25;
    if (template.kind === 'router' || template.kind === 'monitor') return 20;
    if (template.kind === 'cloud') return 30;
    if (template.kind === 'server') return 15;
    return 10;
  }

  private drawCanvas(layout: ReturnType<NetworkSandbox['layout']>): void {
    this.add.rectangle(layout.x, layout.y, layout.w, layout.h, 0x081822, 0.76).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.drawConnections(layout);
    this.simulator.getState().devices.forEach((device) => this.drawDevice(device, layout));
  }

  private drawConnections(layout: ReturnType<NetworkSandbox['layout']>): void {
    this.simulator.getState().connections.forEach((connection) => {
      const from = this.portPosition(connection.fromPortId, layout);
      const to = this.portPosition(connection.toPortId, layout);
      if (!from || !to) return;
      const graphics = this.add.graphics().setDepth(10);
      const down = connection.status === 'down';
      graphics.lineStyle(down ? 5 : 4, down ? COLORS.red : COLORS.blue, down ? 0.72 : 0.78).lineBetween(from.x, from.y, to.x, to.y);
      this.connectionVisuals.set(connection.id, graphics);
      if (down) this.tweens.add({ targets: graphics, alpha: 0.18, duration: 380, yoyo: true, repeat: -1 });
      const midX = (from.x + to.x) / 2;
      const midY = (from.y + to.y) / 2;
      const remove = this.add.circle(midX, midY, 9, COLORS.ink, 0.96).setStrokeStyle(1, COLORS.red, 0.9).setDepth(115).setInteractive({ useHandCursor: true });
      this.add.text(midX, midY, '×', { fontFamily: 'Arial Black, Arial', fontSize: '11px', color: '#ff5f6d' }).setOrigin(0.5).setDepth(116);
      remove.on('pointerup', () => {
        this.simulator.removeConnection(connection.id);
        this.logs.unshift(`REMOVED LINK · ${connection.id}`);
        this.render();
      });
    });
  }

  private drawDevice(device: NetworkDevice, layout: ReturnType<NetworkSandbox['layout']>): void {
    const x = layout.x + device.x * layout.w;
    const y = layout.y + device.y * layout.h;
    const selected = device.id === this.selectedDeviceId;
    const visual = drawDeviceVisual(this, device, x, y, { selected });
    if (device.id === this.sourceDeviceId) visual.container.add(this.add.text(-38, -42, 'SRC', { fontFamily: 'Arial Black, Arial', fontSize: '8px', color: '#62e6a7' }).setOrigin(0.5));
    if (device.id === this.destinationDeviceId) visual.container.add(this.add.text(38, -42, 'DST', { fontFamily: 'Arial Black, Arial', fontSize: '8px', color: '#f4cf66' }).setOrigin(0.5));
    const hit = this.add.circle(x, y, visual.hitRadius, 0xffffff, 0).setStrokeStyle(selected ? 2 : 0, COLORS.cyan, selected ? 0.65 : 0)
      .setDepth(45).setInteractive({ useHandCursor: true });
    this.input.setDraggable(hit);
    let dragged = false;
    hit.on('dragstart', () => {
      dragged = true;
      this.selectedDeviceId = device.id;
      this.clearCable();
      visual.container.setAlpha(0.86);
      hit.setStrokeStyle(2, COLORS.cyan, 0.9);
    });
    hit.on('drag', (_pointer: Phaser.Input.Pointer, dragX: number, dragY: number) => {
      const nextX = Phaser.Math.Snap.To(Phaser.Math.Clamp(dragX, layout.x + 62, layout.x + layout.w - 62), 10);
      const nextY = Phaser.Math.Snap.To(Phaser.Math.Clamp(dragY, layout.y + 62, layout.y + layout.h - 72), 10);
      device.x = (nextX - layout.x) / layout.w;
      device.y = (nextY - layout.y) / layout.h;
      visual.container.setPosition(nextX, nextY);
      hit.setPosition(nextX, nextY);
      this.moveDevicePorts(device, nextX, nextY);
      this.redrawConnections(layout);
    });
    hit.on('dragend', () => {
      visual.container.setAlpha(1);
      this.logs.unshift(`MOVED · ${device.name}; connected interfaces followed the device.`);
      this.render();
    });
    hit.on('pointerup', () => {
      if (!dragged) {
        this.selectedDeviceId = device.id;
        this.render();
      }
    });
    if (selected) this.drawSelectedDeviceRemove(visual.container, visual.hitRadius);
    this.drawPorts(device, x, y);
  }

  private drawSelectedDeviceRemove(container: Phaser.GameObjects.Container, hitRadius: number): void {
    const offset = Math.max(42, hitRadius - 4);
    const button = this.add.circle(offset, -offset, 12, 0x311923, 1)
      .setStrokeStyle(2, COLORS.red, 1)
      .setInteractive({ useHandCursor: true })
      .setDepth(20);
    const label = this.add.text(offset, -offset - 1, '×', {
      fontFamily: 'Inter Variable, Inter, Arial', fontSize: '18px', fontStyle: '700', color: '#ffffff',
    }).setOrigin(0.5).setDepth(21);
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
      this.deleteSelected();
    });
  }

  private drawPorts(device: NetworkDevice, x: number, y: number): void {
    const visuals: PortVisual[] = [];
    device.ports.forEach((port, index) => {
      const point = this.portPositionForDevice(device, index, x, y);
      this.portPoints.set(port.id, point);
      const connected = Boolean(this.simulator.connectionForPort(port.id));
      const circle = this.add.circle(point.x, point.y, 4, !port.enabled ? COLORS.red : connected ? COLORS.green : COLORS.blue, 0.96)
        .setStrokeStyle(1, 0xffffff, 0.55).setDepth(130)
        .setInteractive(new Phaser.Geom.Circle(0, 0, 18), Phaser.Geom.Circle.Contains);
      const label = this.add.text(point.x, point.y, String(index + 1), {
        fontFamily: 'Inter Variable, Inter, Arial', fontSize: '8px', fontStyle: '600', color: '#07131d',
        resolution: Math.min(window.devicePixelRatio || 1, 2),
      }).setOrigin(0.5).setDepth(131).setAlpha(0);
      visuals.push({ circle, label });
      circle.on('pointerover', () => {
        circle.setScale(1.5).setStrokeStyle(2, connected ? COLORS.green : COLORS.cyan, 1);
        label.setAlpha(1);
      });
      circle.on('pointerout', () => {
        circle.setScale(1).setStrokeStyle(1, 0xffffff, 0.55);
        label.setAlpha(0);
      });
      circle.on('pointerdown', () => this.beginCable(port));
      circle.on('pointerup', () => this.finishCable(port));
    });
    this.devicePortVisuals.set(device.id, visuals);
  }

  private portPositionForDevice(device: NetworkDevice, index: number, x: number, y: number): Point {
    const offset = portOffsets(device)[index] ?? { x: 0, y: 0 };
    if (device.ports.length === 1 && device.x >= 0.5) return { x: x - Math.abs(offset.x), y: y + offset.y };
    return { x: x + offset.x, y: y + offset.y };
  }

  private moveDevicePorts(device: NetworkDevice, x: number, y: number): void {
    const visuals = this.devicePortVisuals.get(device.id) ?? [];
    device.ports.forEach((port, index) => {
      const point = this.portPositionForDevice(device, index, x, y);
      this.portPoints.set(port.id, point);
      visuals[index]?.circle.setPosition(point.x, point.y);
      visuals[index]?.label.setPosition(point.x, point.y);
    });
  }

  private redrawConnections(layout: ReturnType<NetworkSandbox['layout']>): void {
    for (const connection of this.simulator.getState().connections) {
      const graphics = this.connectionVisuals.get(connection.id);
      const from = this.portPosition(connection.fromPortId, layout);
      const to = this.portPosition(connection.toPortId, layout);
      if (!graphics || !from || !to) continue;
      const down = connection.status === 'down';
      graphics.clear().lineStyle(down ? 5 : 4, down ? COLORS.red : COLORS.blue, down ? 0.72 : 0.78)
        .lineBetween(from.x, from.y, to.x, to.y);
    }
  }

  private portPosition(portId: string, layout: ReturnType<NetworkSandbox['layout']>): Point | undefined {
    const port = this.simulator.findPort(portId);
    const device = this.simulator.device(port?.deviceId ?? '');
    if (!port || !device) return undefined;
    return this.portPositionForDevice(device, device.ports.findIndex((candidate) => candidate.id === port.id), layout.x + device.x * layout.w, layout.y + device.y * layout.h);
  }

  private beginCable(port: NetworkPort): void {
    if (this.simulator.connectionForPort(port.id)) {
      this.logs.unshift('PORT OCCUPIED · Remove the existing link before reconnecting.');
      this.render();
      return;
    }
    if (!port.enabled) {
      this.logs.unshift('PORT DISABLED · Enable this interface before cabling.');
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
      this.logs.unshift('INVALID CABLE · Connect free ports on two different devices.');
      this.clearCable();
      this.render();
      return;
    }
    const connection: NetworkConnection = {
      id: `sandbox-link-${this.connectionCounter += 1}`,
      fromPortId: start.id,
      toPortId: port.id,
      status: 'up', latencyMs: 4 + (this.connectionCounter % 4) * 2, capacityMbps: 1000, cost: 25,
    };
    const result = this.simulator.addConnection(connection);
    this.logs.unshift(`${result.ok ? 'CONNECTED' : 'REJECTED'} · ${result.reason}`);
    this.clearCable();
    this.render();
  }

  private finishCableNearPointer(pointer: Phaser.Input.Pointer): void {
    if (!this.pendingPortId) return;
    const target = [...this.portPoints.entries()].find(([portId, point]) => portId !== this.pendingPortId && Phaser.Math.Distance.Between(pointer.x, pointer.y, point.x, point.y) < 22);
    if (target) {
      const port = this.simulator.findPort(target[0]);
      if (port) this.finishCable(port);
    } else {
      this.clearCable();
      this.render();
    }
  }

  private updateCablePreview(pointer: Phaser.Input.Pointer): void {
    if (!this.pendingPortId || !this.cablePreview) return;
    const start = this.portPoints.get(this.pendingPortId);
    if (!start) return;
    this.cablePreview.clear().lineStyle(3, COLORS.cyan, 0.75).lineBetween(start.x, start.y, pointer.x, pointer.y);
  }

  private clearCable(): void {
    this.pendingPortId = '';
    this.cablePreview?.destroy();
    this.cablePreview = undefined;
  }

  private drawRight(layout: ReturnType<NetworkSandbox['layout']>): void {
    const x = layout.x + layout.w;
    this.add.rectangle(x, layout.top, layout.right, layout.h, COLORS.panel, 0.99).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.button(x + 12, layout.top + 12, (layout.right - 30) / 2, 36, 'CONFIGURE', () => { this.rightTab = 'configure'; this.render(); }, this.rightTab === 'configure' ? 'primary' : 'quiet');
    this.button(x + 18 + (layout.right - 30) / 2, layout.top + 12, (layout.right - 30) / 2, 36, 'SCENARIOS', () => { this.rightTab = 'scenarios'; this.render(); }, this.rightTab === 'scenarios' ? 'primary' : 'quiet');
    if (this.rightTab === 'configure') this.drawConfiguration(x + 14, layout.top + 62, layout.right - 28, layout);
    else this.drawScenarios(x + 14, layout.top + 62, layout.right - 28, layout);
  }

  private drawConfiguration(x: number, y: number, width: number, layout: ReturnType<NetworkSandbox['layout']>): void {
    const device = this.simulator.device(this.selectedDeviceId);
    if (!device) {
      this.add.text(x, y, 'NO DEVICE SELECTED', { fontFamily: 'Arial Black, Arial', fontSize: '11px', color: '#8da7b6' });
      this.add.text(x, y + 28, 'Select a device on the canvas to configure its interfaces and policy.', {
        fontFamily: 'Arial', fontSize: '10px', color: '#7894a1', wordWrap: { width },
      });
      return;
    }
    this.add.text(x, y, device.name.toUpperCase(), { fontFamily: 'Arial Black, Arial', fontSize: '13px', color: '#f2f8fb' });
    this.add.text(x + width, y, device.status.toUpperCase(), { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: device.status === 'online' ? '#62e6a7' : '#ff5f6d' }).setOrigin(1, 0);
    this.add.text(x, y + 24, `${device.kind.toUpperCase()}  ·  ${device.config.ipAddress || 'NO IP'} / ${this.maskLabel(device.config.subnetMask)}`, {
      fontFamily: 'Arial', fontSize: '10px', color: '#8da7b6',
    });
    this.add.text(x, y + 43, `Gateway: ${device.config.defaultGateway || 'none'}  ·  VLAN ${device.config.accessVlan}`, {
      fontFamily: 'Arial', fontSize: '10px', color: '#8da7b6',
    });
    this.button(x, y + 67, (width - 8) / 2, 34, 'SET SOURCE', () => { this.sourceDeviceId = device.id; this.render(); }, this.sourceDeviceId === device.id ? 'safe' : 'quiet');
    this.button(x + (width + 8) / 2, y + 67, (width - 8) / 2, 34, 'SET TARGET', () => { this.destinationDeviceId = device.id; this.render(); }, this.destinationDeviceId === device.id ? 'safe' : 'quiet');
    this.add.text(x, y + 113, 'NETWORK', { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#8da7b6' });
    this.button(x, y + 132, (width - 8) / 2, 34, 'IP +1', () => this.changeIp(device), 'quiet');
    this.button(x + (width + 8) / 2, y + 132, (width - 8) / 2, 34, this.maskLabel(device.config.subnetMask), () => this.cycleMask(device), 'quiet');
    this.button(x, y + 172, (width - 8) / 2, 34, 'SET GATEWAY', () => this.setGateway(device), 'quiet');
    this.button(x + (width + 8) / 2, y + 172, (width - 8) / 2, 34, `VLAN ${device.config.accessVlan}`, () => this.cycleVlan(device), 'quiet');
    if (device.capabilities.routing) {
      this.button(x, y + 212, width, 34, device.config.routes.length ? 'CLEAR ROUTES' : 'ADD DEFAULT ROUTE', () => this.toggleRoute(device), 'quiet');
    }
    let cursor = device.capabilities.routing ? y + 260 : y + 220;
    if (device.capabilities.filtering) {
      this.add.text(x, cursor, 'FIREWALL POLICY', { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#8da7b6' });
      this.button(x, cursor + 20, width, 34, device.config.defaultFirewallAction === 'allow' ? 'DEFAULT ALLOW' : 'DEFAULT BLOCK', () => this.toggleFirewallDefault(device), device.config.defaultFirewallAction === 'block' ? 'safe' : 'danger');
      this.button(x, cursor + 60, width, 34, 'INSTALL HTTPS + DB RULES', () => this.installFirewallRules(device), 'quiet');
      cursor += 108;
    }
    if (device.capabilities.endpoint) {
      this.add.text(x, cursor, 'SERVICES', { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#8da7b6' });
      const services = device.config.enabledServices ?? [];
      this.button(x, cursor + 20, width, 34, services.length ? `OPEN ${services.join(', ')}` : 'NO LISTENERS', () => this.cycleServices(device), 'quiet');
      cursor += 64;
    }
    if (device.capabilities.monitoring) {
      this.button(x, cursor, width, 34, device.config.monitoringEnabled ? 'MONITORING ON' : 'MONITORING OFF', () => {
        device.config.monitoringEnabled = !device.config.monitoringEnabled;
        this.logs.unshift(`MONITOR · ${device.name} ${device.config.monitoringEnabled ? 'enabled' : 'disabled'}.`);
        this.render();
      }, device.config.monitoringEnabled ? 'safe' : 'quiet');
      cursor += 42;
    }
    const firstPort = device.ports[0];
    if (firstPort && cursor < layout.top + layout.h - 100) {
      this.button(x, cursor, width, 34, `PORT 1 ${firstPort.enabled ? 'ENABLED' : 'DISABLED'}`, () => {
        this.simulator.setPortEnabled(firstPort.id, !firstPort.enabled);
        this.logs.unshift(`INTERFACE · ${device.name} port 1 ${firstPort.enabled ? 'enabled' : 'disabled'}.`);
        this.render();
      }, firstPort.enabled ? 'safe' : 'danger');
      cursor += 42;
    }
    this.button(x, Math.min(cursor + 6, layout.top + layout.h - 44), width, 36, 'DELETE DEVICE', () => this.deleteSelected(), 'danger');
  }

  private drawScenarios(x: number, y: number, width: number, layout: ReturnType<NetworkSandbox['layout']>): void {
    this.add.text(x, y, 'SCENARIO CONTROLS', { fontFamily: 'Arial Black, Arial', fontSize: '12px', color: '#f2f8fb' });
    this.add.text(x, y + 22, 'Events mutate the live topology. Select a device or link context first.', {
      fontFamily: 'Arial', fontSize: '9px', color: '#8da7b6', wordWrap: { width },
    });
    this.button(x, y + 58, (width - 8) / 2, 34, 'FAILURES', () => { this.scenarioTab = 'failures'; this.render(); }, this.scenarioTab === 'failures' ? 'primary' : 'quiet');
    this.button(x + (width + 8) / 2, y + 58, (width - 8) / 2, 34, 'ATTACKS', () => { this.scenarioTab = 'attacks'; this.render(); }, this.scenarioTab === 'attacks' ? 'danger' : 'quiet');
    const failures: Array<[string, () => void]> = [
      ['DISCONNECT CABLE', () => this.injectFailure('cable')],
      ['DISABLE PORT', () => this.injectFailure('port')],
      ['POWER OFF DEVICE', () => this.injectFailure('power')],
      ['OVERHEAT SWITCH', () => this.injectFailure('overheat')],
      ['FAIL ROUTER', () => this.injectFailure('router')],
      ['CREATE PACKET LOSS', () => this.injectFailure('loss')],
      ['ADD LATENCY', () => this.injectFailure('latency')],
      ['CREATE ROUTING LOOP', () => this.injectFailure('loop')],
      ['DUPLICATE IP', () => this.injectFailure('duplicate')],
      ['CAUSE DNS FAILURE', () => this.injectFailure('dns')],
    ];
    const attacks: Array<[string, () => void]> = [
      ['PORT SCAN', () => this.injectAttack('scan')],
      ['BRUTE-FORCE LOGIN', () => this.injectAttack('brute')],
      ['DDoS', () => this.injectAttack('ddos')],
      ['MALWARE BEACON', () => this.injectAttack('beacon')],
      ['DATABASE ACCESS', () => this.injectAttack('database')],
      ['DATA EXFILTRATION', () => this.injectAttack('exfil')],
      ['RANSOMWARE', () => this.injectAttack('ransomware')],
    ];
    const actions = this.scenarioTab === 'failures' ? failures : attacks;
    actions.forEach(([label, action], index) => {
      this.button(x, y + 104 + index * 39, width, 33, label, action, this.scenarioTab === 'failures' ? 'quiet' : 'danger');
    });
    this.button(x, layout.top + layout.h - 44, width, 34, 'RESTORE ALL', () => this.restoreAll(), 'safe');
  }

  private drawBottom(layout: ReturnType<NetworkSandbox['layout']>): void {
    const y = layout.y + layout.h;
    this.add.rectangle(0, y, this.scale.width, layout.bottom, COLORS.panel, 1).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.95);
    const toolWidth = layout.left - 20;
    this.add.text(12, y + 10, 'PACKET TOOLS', { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#8da7b6' });
    this.button(12, y + 30, (toolWidth - 6) / 2, 34, 'PING', () => this.runDiagnostic('ping'), 'primary');
    this.button(18 + (toolWidth - 6) / 2, y + 30, (toolWidth - 6) / 2, 34, 'TRACE', () => this.runDiagnostic('trace'), 'quiet');
    this.button(12, y + 70, (toolWidth - 6) / 2, 34, 'TCP 443', () => this.sendPacket('tcp', 443, 'legitimate', 'HTTPS'), 'quiet');
    this.button(18 + (toolWidth - 6) / 2, y + 70, (toolWidth - 6) / 2, 34, 'UDP 53', () => this.sendPacket('udp', 53, 'legitimate', 'DNS'), 'quiet');
    this.button(12, y + 110, toolWidth, 34, 'INSPECT LAST PACKET', () => this.inspectLast(), 'quiet');
    const terminalX = layout.left;
    const terminalW = Math.max(260, this.scale.width * 0.42);
    this.add.text(terminalX + 12, y + 10, 'TERMINAL / EVENT HISTORY', { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#5eead4' });
    this.add.rectangle(terminalX + 10, y + 28, terminalW - 20, 126, 0x040b10, 0.96).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.7);
    this.add.text(terminalX + 20, y + 38, this.logs.slice(0, 6).join('\n') || 'No events yet.', {
      fontFamily: 'Courier New', fontSize: '9px', color: '#a9bfca', lineSpacing: 5, wordWrap: { width: terminalW - 40 },
    });
    const packetX = terminalX + terminalW;
    this.add.text(packetX + 12, y + 10, 'PACKET INSPECTOR', { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#5eead4' });
    const result = this.lastResult;
    const summary = result
      ? `${result.packet.label} · ${result.disposition.toUpperCase()} · ${result.totalLatencyMs}ms\nPATH  ${result.path.join(' → ') || 'none'}\nREASON  ${result.reason}\nALERTS  ${result.alerts.length}`
      : 'No packet selected. Choose source and target devices, then run Ping, Trace, TCP, or UDP.';
    this.add.text(packetX + 12, y + 34, summary, {
      fontFamily: 'Arial', fontSize: '9px', color: result?.disposition === 'delivered' ? '#62e6a7' : result ? '#ff9d58' : '#7894a1',
      lineSpacing: 6, wordWrap: { width: this.scale.width - packetX - 24 },
    });
  }

  private changeIp(device: NetworkDevice): void {
    const octets = device.config.ipAddress.split('.').map(Number);
    const next = octets.length === 4 && octets.every(Number.isFinite)
      ? `${octets[0]}.${octets[1]}.${octets[2]}.${Math.min(254, (octets[3] || 10) + 1)}`
      : `10.0.10.${10 + this.deviceCounter}`;
    this.simulator.configureDeviceNetwork(device.id, next, device.config.subnetMask, device.config.defaultGateway);
    this.logs.unshift(`CONFIG · ${device.name} IP changed to ${next}.`);
    this.render();
  }

  private cycleMask(device: NetworkDevice): void {
    const masks = ['255.255.255.0', '255.255.0.0', '255.255.255.128'];
    const next = masks[(masks.indexOf(device.config.subnetMask) + 1) % masks.length] ?? masks[0]!;
    this.simulator.configureDeviceNetwork(device.id, device.config.ipAddress, next, device.config.defaultGateway);
    this.logs.unshift(`CONFIG · ${device.name} mask changed to ${next}.`);
    this.render();
  }

  private setGateway(device: NetworkDevice): void {
    const router = this.simulator.getState().devices.find((candidate) => candidate.id !== device.id && candidate.capabilities.routing && candidate.status === 'online');
    const gateway = router?.ports.find((port) => port.ipAddress)?.ipAddress ?? router?.config.ipAddress ?? '';
    this.simulator.configureDeviceNetwork(device.id, device.config.ipAddress, device.config.subnetMask, gateway);
    this.logs.unshift(gateway ? `CONFIG · ${device.name} gateway set to ${gateway}.` : 'CONFIG FAILED · Add an online router or firewall first.');
    this.render();
  }

  private cycleVlan(device: NetworkDevice): void {
    const vlans = [10, 20, 30, 99];
    const next = vlans[(vlans.indexOf(device.config.accessVlan) + 1) % vlans.length] ?? vlans[0]!;
    device.config.accessVlan = next;
    device.ports.forEach((port) => { port.vlan = next; });
    this.logs.unshift(`CONFIG · ${device.name} access VLAN changed to ${next}.`);
    this.render();
  }

  private toggleRoute(device: NetworkDevice): void {
    device.config.routes = device.config.routes.length ? [] : [{ network: '0.0.0.0', prefix: 0, nextHopDeviceId: '', metric: 10 }];
    this.logs.unshift(`ROUTING · ${device.name} ${device.config.routes.length ? 'installed a default route' : 'cleared its route table'}.`);
    this.render();
  }

  private toggleFirewallDefault(device: NetworkDevice): void {
    const next = device.config.defaultFirewallAction === 'allow' ? 'block' : 'allow';
    this.simulator.setFirewallRules(device.id, device.config.firewallRules, next);
    this.logs.unshift(`FIREWALL · ${device.name} default policy is now ${next.toUpperCase()}.`);
    this.render();
  }

  private installFirewallRules(device: NetworkDevice): void {
    const rules: FirewallRule[] = [
      { id: 'allow-https', order: 10, source: 'any', destination: 'any', protocol: 'tcp', port: 443, action: 'allow', enabled: true },
      { id: 'allow-app-db', order: 20, source: 'any', destination: 'any', protocol: 'tcp', port: 5432, action: 'allow', enabled: true },
      { id: 'block-rest', order: 100, source: 'any', destination: 'any', protocol: 'any', port: 'any', action: 'block', enabled: true },
    ];
    this.simulator.setFirewallRules(device.id, rules, 'block');
    this.logs.unshift(`FIREWALL · ${device.name} installed ordered HTTPS and database rules.`);
    this.render();
  }

  private cycleServices(device: NetworkDevice): void {
    const current = device.config.enabledServices ?? [];
    const options = [[], [443], [53], [5432], [22, 443]];
    const index = options.findIndex((candidate) => candidate.join(',') === current.join(','));
    const next = options[(index + 1) % options.length] ?? [];
    this.simulator.setEnabledServices(device.id, next);
    this.logs.unshift(`SERVICES · ${device.name} now listens on ${next.join(', ') || 'no ports'}.`);
    this.render();
  }

  private deleteSelected(): void {
    const state = this.simulator.getState();
    const device = this.simulator.device(this.selectedDeviceId);
    if (!device) return;
    state.connections = state.connections.filter((connection) => {
      const from = this.simulator.findPort(connection.fromPortId);
      const to = this.simulator.findPort(connection.toPortId);
      return from?.deviceId !== device.id && to?.deviceId !== device.id;
    });
    state.devices = state.devices.filter((candidate) => candidate.id !== device.id);
    this.simulator.setState(state);
    if (this.sourceDeviceId === device.id) this.sourceDeviceId = '';
    if (this.destinationDeviceId === device.id) this.destinationDeviceId = '';
    this.logs.unshift(`DELETED · ${device.name} and its attached links.`);
    this.selectedDeviceId = '';
    this.render();
  }

  private runDiagnostic(command: 'ping' | 'trace'): void {
    if (!this.requireEndpoints()) return;
    if (command === 'ping') {
      const diagnostic = this.simulator.ping(this.sourceDeviceId, this.destinationDeviceId, `sandbox-ping-${Date.now()}`);
      this.logs.unshift(...diagnostic.lines.reverse());
      this.sendPacket('icmp', 0, 'legitimate', 'PING');
    } else {
      const diagnostic = this.simulator.traceroute(this.sourceDeviceId, this.destinationDeviceId);
      this.logs.unshift(...diagnostic.lines.reverse());
      this.sendPacket('icmp', 0, 'legitimate', 'TRACE');
    }
  }

  private sendPacket(protocol: string, port: number, trafficClass: NetworkPacket['trafficClass'], label: string): SimulationResult | undefined {
    if (!this.requireEndpoints()) return undefined;
    const source = this.simulator.device(this.sourceDeviceId);
    const destination = this.simulator.device(this.destinationDeviceId);
    if (!source || !destination) return undefined;
    const packet: NetworkPacket = {
      id: `sandbox-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      sourceDeviceId: source.id, destinationDeviceId: destination.id,
      sourceIp: source.config.ipAddress, destinationIp: destination.config.ipAddress,
      protocol, destinationPort: port, vlan: source.config.accessVlan, trafficClass, label,
    };
    const result = this.simulator.simulate(packet);
    this.lastResult = result;
    this.logs.unshift(`${result.disposition.toUpperCase()} · ${label}: ${result.reason}`);
    this.render();
    this.animatePacket(result);
    return result;
  }

  private requireEndpoints(): boolean {
    if (this.sourceDeviceId && this.destinationDeviceId && this.sourceDeviceId !== this.destinationDeviceId) return true;
    this.logs.unshift('PACKET ERROR · Set different source and target devices first.');
    this.render();
    return false;
  }

  private animatePacket(result: SimulationResult): void {
    const layout = this.layout();
    const points = result.path.map((deviceId) => {
      const device = this.simulator.device(deviceId);
      return device ? { x: layout.x + device.x * layout.w, y: layout.y + device.y * layout.h } : undefined;
    }).filter((point): point is Point => Boolean(point));
    if (points.length < 2) return;
    const first = points[0]!;
    const last = points[points.length - 1]!;
    const dot = this.add.circle(first.x, first.y, 7, result.disposition === 'delivered' ? COLORS.green : COLORS.red, 1).setDepth(700);
    this.tweens.add({ targets: dot, duration: 280 / this.simulationSpeed, x: last.x, y: last.y, onComplete: () => dot.destroy() });
  }

  private inspectLast(): void {
    if (!this.lastResult) {
      this.logs.unshift('INSPECTOR · No packet has been simulated yet.');
    } else {
      this.lastResult.events.slice().reverse().forEach((event) => this.logs.unshift(`${event.kind.toUpperCase()} · ${event.message}`));
    }
    this.render();
  }

  private injectFailure(kind: string): void {
    const state = this.simulator.getState();
    const selected = this.simulator.device(this.selectedDeviceId);
    const firstConnection = state.connections.find((connection) => connection.status === 'up');
    if (kind === 'cable' || kind === 'loss') {
      if (firstConnection) this.simulator.setConnectionStatus(firstConnection.id, 'down');
      this.logs.unshift(firstConnection ? `${kind === 'loss' ? 'PACKET LOSS' : 'CABLE FAILURE'} · ${firstConnection.id} is down.` : 'SCENARIO NEEDS · Add a cable first.');
    } else if (kind === 'latency') {
      if (firstConnection) firstConnection.latencyMs += 80;
      this.logs.unshift(firstConnection ? `LATENCY · ${firstConnection.id} increased to ${firstConnection.latencyMs}ms.` : 'SCENARIO NEEDS · Add a cable first.');
    } else if (kind === 'port') {
      const port = selected?.ports.find((candidate) => candidate.enabled);
      if (port) this.simulator.setPortEnabled(port.id, false);
      this.logs.unshift(port ? `PORT FAILURE · ${selected?.name} ${port.name} disabled.` : 'SCENARIO NEEDS · Select a device with an enabled port.');
    } else if (kind === 'power') {
      if (selected) this.simulator.setDeviceStatus(selected.id, 'offline');
      this.logs.unshift(selected ? `POWER LOSS · ${selected.name} is offline.` : 'SCENARIO NEEDS · Select a device first.');
    } else if (kind === 'overheat') {
      const target = selected?.kind === 'switch' ? selected : state.devices.find((device) => device.kind === 'switch');
      if (target) this.simulator.setDeviceStatus(target.id, 'degraded');
      this.logs.unshift(target ? `OVERHEAT · ${target.name} stopped forwarding.` : 'SCENARIO NEEDS · Add a switch first.');
    } else if (kind === 'router') {
      const target = selected?.capabilities.routing ? selected : state.devices.find((device) => device.capabilities.routing);
      if (target) this.simulator.setDeviceStatus(target.id, 'offline');
      this.logs.unshift(target ? `ROUTER FAILURE · ${target.name} is offline.` : 'SCENARIO NEEDS · Add a router first.');
    } else if (kind === 'loop') {
      const routers = state.devices.filter((device) => device.capabilities.routing);
      routers.slice(0, 2).forEach((router, index) => { router.config.routes = [{ network: '0.0.0.0', prefix: 0, nextHopDeviceId: routers[1 - index]?.id ?? '', metric: 1 }]; });
      this.logs.unshift(routers.length >= 2 ? 'ROUTING LOOP · Two default routes now point at each other.' : 'SCENARIO NEEDS · Add two routers first.');
    } else if (kind === 'duplicate') {
      const endpoint = selected ?? state.devices[0];
      const other = state.devices.find((device) => device.id !== endpoint?.id && device.config.ipAddress);
      if (endpoint && other) endpoint.config.ipAddress = other.config.ipAddress;
      this.logs.unshift(endpoint && other ? `DUPLICATE IP · ${endpoint.name} now conflicts with ${other.name}.` : 'SCENARIO NEEDS · Add two addressed devices first.');
    } else if (kind === 'dns') {
      const dns = state.devices.find((device) => device.name.toLowerCase().includes('dns'));
      if (dns) this.simulator.setDeviceStatus(dns.id, 'offline');
      this.logs.unshift(dns ? `DNS FAILURE · ${dns.name} is offline.` : 'SCENARIO NEEDS · Add a DNS server first.');
    }
    this.render();
  }

  private injectAttack(kind: string): void {
    const state = this.simulator.getState();
    const attacker = state.devices.find((device) => device.kind === 'attacker');
    const selected = this.simulator.device(this.selectedDeviceId);
    const database = state.devices.find((device) => device.name.toLowerCase().includes('database'));
    const server = selected?.capabilities.endpoint ? selected : state.devices.find((device) => device.kind === 'server');
    if (!attacker) {
      this.logs.unshift('ATTACK NEEDS · Add an Attacker Workstation and connect it to the topology.');
      this.render();
      return;
    }
    let source = attacker;
    let target = kind === 'database' ? database : server;
    let protocol = 'tcp';
    let port = kind === 'scan' ? 23 : kind === 'brute' ? 22 : kind === 'database' ? 5432 : 443;
    let label = kind.toUpperCase();
    if (kind === 'exfil') {
      source = server ?? attacker;
      target = attacker;
      port = 443;
      label = 'DATA EXFIL';
    }
    if (!target || source.id === target.id) {
      this.logs.unshift('ATTACK NEEDS · Add and select a valid target server.');
      this.render();
      return;
    }
    this.sourceDeviceId = source.id;
    this.destinationDeviceId = target.id;
    if (kind === 'beacon') { protocol = 'udp'; port = 53; }
    const result = this.sendPacket(protocol, port, 'malicious', label);
    if (kind === 'ddos') {
      state.connections.forEach((connection) => { if (result?.connectionPath.includes(connection.id)) connection.latencyMs += 35; });
      this.logs.unshift('DDoS IMPACT · Saturated path latency increased by 35ms.');
    }
    if (kind === 'ransomware' && result?.disposition === 'delivered') {
      this.simulator.setDeviceStatus(target.id, 'degraded');
      this.logs.unshift(`RANSOMWARE · ${target.name} is degraded after malicious delivery.`);
    }
    this.render();
  }

  private restoreAll(): void {
    const state = this.simulator.getState();
    state.devices.forEach((device) => {
      device.status = 'online';
      device.ports.forEach((port) => { port.enabled = true; });
    });
    state.connections.forEach((connection) => { connection.status = 'up'; connection.latencyMs = Math.min(connection.latencyMs, 10); });
    this.logs.unshift('RECOVERY · Devices, ports, and links restored. Configuration remains unchanged.');
    this.render();
  }

  private saveTopology(): void {
    const data: SandboxSave = {
      version: 1, state: structuredClone(this.simulator.getState()), sourceDeviceId: this.sourceDeviceId,
      destinationDeviceId: this.destinationDeviceId, logs: this.logs.slice(0, 30),
      deviceCounter: this.deviceCounter, connectionCounter: this.connectionCounter,
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    this.logs.unshift('SAVED · Sandbox topology stored on this device.');
    this.render();
  }

  private loadTopology(): void {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) {
      this.logs.unshift('LOAD · No saved sandbox topology found.');
      this.render();
      return;
    }
    try {
      const data = JSON.parse(raw) as SandboxSave;
      if (data.version !== 1) throw new Error('Unsupported sandbox save.');
      this.simulator.setState(structuredClone(data.state));
      this.sourceDeviceId = data.sourceDeviceId;
      this.destinationDeviceId = data.destinationDeviceId;
      this.deviceCounter = data.deviceCounter;
      this.connectionCounter = data.connectionCounter;
      this.logs = ['LOADED · Saved topology restored.', ...data.logs].slice(0, 30);
      this.selectedDeviceId = '';
    } catch {
      this.logs.unshift('LOAD FAILED · Saved topology is invalid.');
    }
    this.render();
  }

  private resetSandbox(): void {
    this.simulator = new NetworkSimulator({ devices: [], connections: [] });
    this.selectedDeviceId = '';
    this.sourceDeviceId = '';
    this.destinationDeviceId = '';
    this.pendingPortId = '';
    this.lastResult = undefined;
    this.logs = ['RESET · Empty sandbox ready.'];
    this.modal = 'none';
    this.render();
  }

  private requestExit(): void {
    if (this.simulator.getState().devices.length > 0) {
      this.modal = 'leave';
      this.drawModal();
    } else this.scene.start('CampaignBrowser');
  }

  private openPause(): void {
    this.modal = 'pause';
    this.tweens.pauseAll();
    this.drawModal();
  }

  private closeModal(): void {
    this.modal = 'none';
    this.modalLayer?.destroy(true);
    this.modalLayer = undefined;
    this.tweens.resumeAll();
  }

  private drawModal(): void {
    this.modalLayer?.destroy(true);
    const layer = this.add.container(0, 0).setDepth(2000);
    this.modalLayer = layer;
    const shade = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0x02070a, 0.82).setOrigin(0).setInteractive();
    const width = Math.min(520, this.scale.width - 40);
    const height = this.modal === 'pause' ? 400 : this.modal === 'settings' ? 270 : 260;
    const x = (this.scale.width - width) / 2;
    const y = (this.scale.height - height) / 2;
    const panel = this.add.rectangle(x, y, width, height, COLORS.panel, 0.99).setOrigin(0).setStrokeStyle(2, COLORS.cyan, 0.9);
    layer.add([shade, panel]);
    const title = this.modal === 'pause' ? 'SANDBOX PAUSED' : this.modal === 'leave' ? 'LEAVE THIS SANDBOX?' : this.modal === 'reset' ? 'RESET SANDBOX?' : 'SETTINGS';
    const body = this.modal === 'leave' ? 'Your current unsaved topology will be lost.' : this.modal === 'reset' ? 'All devices, links, and event history will be removed.' : this.modal === 'settings' ? 'Adjust simulation speed. The interface automatically fits the current viewport.' : 'Simulation and editing are paused.';
    layer.add(this.add.text(x + width / 2, y + 34, title, { fontFamily: 'Arial Black, Arial', fontSize: '22px', color: '#f2f8fb' }).setOrigin(0.5));
    layer.add(this.add.text(x + width / 2, y + 76, body, { fontFamily: 'Arial', fontSize: '12px', color: '#a9bfca', align: 'center', wordWrap: { width: width - 60 } }).setOrigin(0.5));
    if (this.modal === 'pause') {
      this.modalButton(layer, x + 70, y + 110, width - 140, 42, 'RESUME', () => this.closeModal(), 'primary');
      this.modalButton(layer, x + 70, y + 160, width - 140, 42, 'SAVE TOPOLOGY', () => { this.closeModal(); this.saveTopology(); }, 'safe');
      this.modalButton(layer, x + 70, y + 210, width - 140, 42, 'RESET SANDBOX', () => { this.modal = 'reset'; this.drawModal(); }, 'danger');
      this.modalButton(layer, x + 70, y + 260, width - 140, 42, 'RETURN TO LABS', () => { this.modal = 'leave'; this.drawModal(); }, 'quiet');
      this.modalButton(layer, x + 70, y + 310, width - 140, 42, 'SETTINGS', () => { this.modal = 'settings'; this.drawModal(); }, 'quiet');
    } else if (this.modal === 'leave') {
      this.modalButton(layer, x + 30, y + 150, (width - 80) / 3, 44, 'STAY', () => this.closeModal(), 'quiet');
      this.modalButton(layer, x + 40 + (width - 80) / 3, y + 150, (width - 80) / 3, 44, 'SAVE + EXIT', () => { this.saveTopology(); this.scene.start('CampaignBrowser'); }, 'safe');
      this.modalButton(layer, x + 50 + ((width - 80) / 3) * 2, y + 150, (width - 80) / 3, 44, 'EXIT', () => this.scene.start('CampaignBrowser'), 'danger');
    } else if (this.modal === 'reset') {
      this.modalButton(layer, x + 70, y + 142, (width - 150) / 2, 44, 'CANCEL', () => this.closeModal(), 'quiet');
      this.modalButton(layer, x + 80 + (width - 150) / 2, y + 142, (width - 150) / 2, 44, 'RESET', () => this.resetSandbox(), 'danger');
    } else {
      this.modalButton(layer, x + 70, y + 126, 100, 44, '0.5x', () => { this.simulationSpeed = 0.5; this.closeModal(); this.render(); }, 'quiet');
      this.modalButton(layer, x + width / 2 - 50, y + 126, 100, 44, '1x', () => { this.simulationSpeed = 1; this.closeModal(); this.render(); }, 'primary');
      this.modalButton(layer, x + width - 170, y + 126, 100, 44, '2x', () => { this.simulationSpeed = 2; this.closeModal(); this.render(); }, 'quiet');
      this.modalButton(layer, x + 120, y + 190, width - 240, 42, 'DONE', () => this.closeModal(), 'safe');
    }
  }

  private modalButton(layer: Phaser.GameObjects.Container, x: number, y: number, width: number, height: number, label: string, onClick: () => void, variant: 'primary' | 'quiet' | 'safe' | 'danger'): void {
    const button = this.button(x, y, width, height, label, onClick, variant);
    layer.add(button);
  }

  private cycleSpeed(): void {
    this.simulationSpeed = this.simulationSpeed === 0.5 ? 1 : this.simulationSpeed === 1 ? 2 : 0.5;
    this.render();
  }

  private maskLabel(mask: string): string {
    return mask === '255.255.0.0' ? '/16' : mask === '255.255.255.128' ? '/25' : '/24';
  }

  private button(x: number, y: number, width: number, height: number, label: string, onClick: () => void, variant: 'primary' | 'quiet' | 'safe' | 'danger'): Phaser.GameObjects.Container {
    const container = this.add.container(x + width / 2, y + height / 2).setDepth(900);
    const fill = variant === 'primary' ? COLORS.cyan : variant === 'safe' ? 0x143c36 : variant === 'danger' ? 0x3b2028 : COLORS.panel2;
    const border = variant === 'primary' ? COLORS.cyan : variant === 'safe' ? COLORS.green : variant === 'danger' ? COLORS.red : COLORS.line;
    const background = this.add.rectangle(0, 0, width, height, fill, variant === 'primary' ? 1 : 0.94).setStrokeStyle(1, border, 1);
    const text = this.add.text(0, 0, label, {
      fontFamily: 'Arial Black, Arial', fontSize: width < 72 ? '8px' : '9px', color: variant === 'primary' ? '#07131d' : '#f2f8fb',
      align: 'center', wordWrap: { width: width - 8 },
    }).setOrigin(0.5);
    container.add([background, text]);
    container.setSize(Math.max(44, width), Math.max(44, height)).setInteractive({ useHandCursor: true });
    container.on('pointerdown', () => container.setScale(0.97));
    container.on('pointerout', () => container.setScale(1));
    container.on('pointerup', () => { container.setScale(1); onClick(); });
    return container;
  }
}
