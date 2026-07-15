import { Scene } from 'phaser';
import * as Phaser from 'phaser';
import { calculateScore, NetworkSimulator } from './engine.ts';
import { securityLabById } from './securityLevels.ts';
import { missionAccess, saveMissionProgress } from './progress.ts';
import { scoreToProgress } from './campaign.ts';
import type {
  FirewallRule,
  NetworkDevice,
  NetworkPacket,
  ScoreDimensions,
  SecurityFlowTest,
  SecurityLabDefinition,
  SimulationResult,
} from './models.ts';

type InitData = { missionId?: string };
type PolicyPhase = 'configure' | 'review';
type PolicyModal = 'none' | 'pause' | 'leave' | 'restart' | 'settings';
type Point = { x: number; y: number };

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

export class SecurityPolicyLab extends Scene {
  private missionId = 'medium-1';
  private definition!: SecurityLabDefinition;
  private simulator = new NetworkSimulator({ devices: [], connections: [] });
  private installedOptionIds: string[] = [];
  private testResults = new Map<string, SimulationResult>();
  private logs: string[] = [];
  private lastResult: SimulationResult | undefined;
  private phase: PolicyPhase = 'configure';
  private modal: PolicyModal = 'none';
  private modalLayer: Phaser.GameObjects.Container | undefined;
  private selectedDeviceId = '';
  private hintsUsed = 0;
  private simulationSpeed = 1;
  private startedAt = 0;
  private score: ScoreDimensions | undefined;

  constructor() {
    super('SecurityPolicyLab');
  }

  init(data: InitData): void {
    this.missionId = data.missionId ?? 'medium-1';
  }

  create(): void {
    const access = missionAccess(this.missionId);
    if (!access.allowed) {
      this.scene.start('CampaignBrowser', { difficulty: 'medium', notice: access.reason });
      return;
    }
    const definition = securityLabById(this.missionId);
    if (!definition) {
      this.scene.start('CampaignBrowser');
      return;
    }
    this.definition = definition;
    this.resetLevel();
    this.restoreDraft();
    this.scale.on('resize', this.render, this);
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.modal === 'none') this.openPause();
      else this.closeModal();
    });
    this.render();
  }

  private resetLevel(): void {
    this.time.removeAllEvents();
    this.simulator = new NetworkSimulator({
      devices: structuredClone(this.definition.devices),
      connections: structuredClone(this.definition.connections),
    });
    const policy = this.simulator.device(this.definition.policyDeviceId);
    if (policy?.capabilities.filtering) this.simulator.setFirewallRules(policy.id, [], 'block');
    this.installedOptionIds = [];
    this.testResults.clear();
    this.logs = [`MISSION · ${this.definition.lesson}`];
    this.lastResult = undefined;
    this.phase = 'configure';
    this.modal = 'none';
    this.selectedDeviceId = this.definition.policyDeviceId;
    this.hintsUsed = 0;
    this.startedAt = Date.now();
    this.score = undefined;
  }

  private layout(): { top: number; left: number; right: number; bottom: number; x: number; y: number; w: number; h: number } {
    const top = 108;
    const left = this.scale.width < 1250 ? 230 : 270;
    const right = this.scale.width < 1250 ? 310 : 360;
    const bottom = this.phase === 'review' ? 0 : 154;
    return { top, left, right, bottom, x: left, y: top, w: this.scale.width - left - right, h: this.scale.height - top - bottom };
  }

  private render(): void {
    this.children.removeAll(true);
    this.tweens.killAll();
    this.modalLayer = undefined;
    const layout = this.layout();
    this.drawBackground(layout);
    this.drawTop(layout);
    if (this.phase === 'review') this.drawReview(layout);
    else {
      this.drawPolicyRack(layout);
      this.drawCanvas(layout);
      this.drawTestPanel(layout);
      this.drawBottom(layout);
    }
    if (this.modal !== 'none') this.drawModal();
  }

  private drawBackground(layout: ReturnType<SecurityPolicyLab['layout']>): void {
    this.cameras.main.setBackgroundColor(COLORS.ink);
    const graphics = this.add.graphics().setDepth(-20);
    graphics.fillStyle(0x061018, 1).fillRect(0, 0, this.scale.width, this.scale.height);
    graphics.lineStyle(1, COLORS.line, 0.14);
    for (let x = layout.x; x < layout.x + layout.w; x += 42) graphics.lineBetween(x, layout.y, x, layout.y + layout.h);
    for (let y = layout.y; y < layout.y + layout.h; y += 42) graphics.lineBetween(layout.x, y, layout.x + layout.w, y);
  }

  private drawTop(layout: ReturnType<SecurityPolicyLab['layout']>): void {
    this.add.rectangle(0, 0, this.scale.width, layout.top, COLORS.ink, 0.99).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.button(14, 9, 108, 34, '← BACK TO LABS', () => this.requestExit(), 'quiet');
    this.button(130, 9, 64, 34, 'HOME', () => this.requestExit(), 'quiet');
    this.add.text(208, 19, `Home / Medium Labs / ${this.definition.title}`, { fontFamily: 'Arial', fontSize: '10px', color: '#7894a1' });
    this.add.text(16, 55, this.definition.title.toUpperCase(), {
      fontFamily: 'Arial Black, Arial', fontSize: this.scale.width < 1180 ? '17px' : '21px', color: '#f2f8fb',
    });
    this.add.text(16, 84, `MEDIUM LAB ${this.missionId.split('-')[1]}  ·  ${this.definition.concept.toUpperCase()}  ·  ${this.phase.toUpperCase()}`, {
      fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#c084fc',
    });
    this.add.text(Math.min(380, this.scale.width * 0.3), 61, this.definition.kind === 'vpn'
      ? 'Build an authenticated, encrypted path that grants only the required administration service.'
      : 'Build a least-privilege policy, order it correctly, then prove both allowed and denied traffic.', {
      fontFamily: 'Arial', fontSize: '12px', color: '#c4d4dc', wordWrap: { width: Math.max(270, this.scale.width - 840) },
    });
    const controlsX = this.scale.width - 372;
    this.button(controlsX, 58, 62, 38, 'PAUSE', () => this.openPause(), 'quiet');
    this.button(controlsX + 68, 58, 66, 38, `${this.simulationSpeed}x`, () => this.cycleSpeed(), 'quiet');
    this.button(controlsX + 140, 58, 56, 38, 'HINT', () => this.showHint(), 'quiet');
    this.button(controlsX + 202, 58, 76, 38, 'RESTART', () => { this.modal = 'restart'; this.drawModal(); }, 'danger');
    this.button(controlsX + 284, 58, 76, 38, 'SETTINGS', () => { this.modal = 'settings'; this.drawModal(); }, 'quiet');
  }

  private drawPolicyRack(layout: ReturnType<SecurityPolicyLab['layout']>): void {
    this.add.rectangle(0, layout.top, layout.left, layout.h, COLORS.panel, 0.99).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.add.text(14, layout.top + 14, this.definition.kind === 'vpn' ? 'VPN CONFIGURATION' : 'POLICY OPTIONS', {
      fontFamily: 'Arial Black, Arial', fontSize: '11px', color: '#f2f8fb',
    });
    this.add.text(14, layout.top + 34, this.definition.kind === 'vpn'
      ? 'Apply every required tunnel control.'
      : 'Click rules to add them. Order matters.', {
      fontFamily: 'Arial', fontSize: '9px', color: '#8da7b6', wordWrap: { width: layout.left - 28 },
    });
    this.definition.policyOptions.forEach((option, index) => {
      const installed = this.installedOptionIds.includes(option.id);
      const y = layout.top + 65 + index * 68;
      const card = this.add.rectangle(14, y, layout.left - 28, 58, installed ? 0x143c36 : COLORS.panel2, 0.97)
        .setOrigin(0).setStrokeStyle(1, installed ? COLORS.green : option.id.includes('any') ? COLORS.red : COLORS.line, 0.95)
        .setInteractive({ useHandCursor: true });
      this.add.text(24, y + 9, `${installed ? '✓ ' : '+ '}${option.label.toUpperCase()}`, {
        fontFamily: 'Arial Black, Arial', fontSize: '9px', color: installed ? '#62e6a7' : option.id.includes('any') ? '#ff9d58' : '#f2f8fb',
      });
      this.add.text(24, y + 29, option.detail, { fontFamily: 'Arial', fontSize: '8px', color: '#8da7b6', wordWrap: { width: layout.left - 48 } });
      card.on('pointerup', () => this.togglePolicyOption(option.id));
    });
    this.add.text(14, layout.top + layout.h - 54, 'OBJECTIVE', { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#8da7b6' });
    this.add.text(14, layout.top + layout.h - 34, `${this.passedCount()} / ${this.definition.flowTests.length} traffic tests pass`, {
      fontFamily: 'Arial Black, Arial', fontSize: '10px', color: this.passedCount() === this.definition.flowTests.length ? '#62e6a7' : '#f4cf66',
    });
  }

  private drawCanvas(layout: ReturnType<SecurityPolicyLab['layout']>): void {
    this.add.rectangle(layout.x, layout.y, layout.w, layout.h, 0x081822, 0.76).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.simulator.getState().connections.forEach((connection) => {
      const fromPort = this.simulator.findPort(connection.fromPortId);
      const toPort = this.simulator.findPort(connection.toPortId);
      const from = this.simulator.device(fromPort?.deviceId ?? '');
      const to = this.simulator.device(toPort?.deviceId ?? '');
      if (!from || !to) return;
      const graphics = this.add.graphics().setDepth(5);
      const color = this.lastResult?.connectionPath.includes(connection.id) ? (this.lastResult.disposition === 'delivered' ? COLORS.green : COLORS.red) : COLORS.blue;
      graphics.lineStyle(this.lastResult?.connectionPath.includes(connection.id) ? 5 : 3, color, 0.72)
        .lineBetween(layout.x + from.x * layout.w, layout.y + from.y * layout.h, layout.x + to.x * layout.w, layout.y + to.y * layout.h);
    });
    this.simulator.getState().devices.forEach((device) => this.drawDevice(device, layout));
    if (this.lastResult) {
      this.add.text(layout.x + layout.w / 2, layout.y + 16, `${this.lastResult.packet.label} · ${this.lastResult.disposition.toUpperCase()}`, {
        fontFamily: 'Arial Black, Arial', fontSize: '12px', color: this.lastResult.disposition === 'delivered' ? '#62e6a7' : '#ff5f6d',
      }).setOrigin(0.5, 0);
    }
  }

  private drawDevice(device: NetworkDevice, layout: ReturnType<SecurityPolicyLab['layout']>): void {
    const x = layout.x + device.x * layout.w;
    const y = layout.y + device.y * layout.h;
    const selected = this.selectedDeviceId === device.id;
    const color = device.id === this.definition.policyDeviceId ? COLORS.purple : device.kind === 'attacker' ? COLORS.red : COLORS.cyan;
    const container = this.add.container(x, y).setDepth(40);
    if (device.capabilities.endpoint) {
      container.add(this.add.rectangle(0, -5, 68, 40, device.kind === 'attacker' ? 0x4b2028 : 0x12394a).setStrokeStyle(2, color, 0.9));
      container.add(this.add.rectangle(0, -5, 52, 26, 0x07131d));
      container.add(this.add.circle(-18, -5, 3, device.status === 'online' ? COLORS.green : COLORS.red));
      container.add(this.add.rectangle(0, 20, 32, 5, COLORS.muted));
    } else if (device.kind === 'cloud') {
      container.add(this.add.ellipse(0, 0, 82, 48, 0x214763, 0.98).setStrokeStyle(2, color, 0.9));
    } else {
      const fill = device.kind === 'firewall' ? 0x4b2948 : device.kind === 'vpn' ? 0x31335f : 0x1d5368;
      container.add(this.add.rectangle(0, 0, 94, 44, fill).setStrokeStyle(2, color, 0.9));
      for (let index = 0; index < Math.min(4, device.ports.length); index += 1) container.add(this.add.circle(-27 + index * 18, -7, 3, COLORS.green));
    }
    container.add(this.add.text(0, 36, device.name, { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#c7d8e0' }).setOrigin(0.5));
    const hit = this.add.circle(x, y, 50, 0xffffff, 0).setStrokeStyle(selected ? 3 : 1, selected ? COLORS.yellow : color, selected ? 0.95 : 0.18)
      .setInteractive({ useHandCursor: true }).setDepth(35);
    hit.on('pointerup', () => { this.selectedDeviceId = device.id; this.render(); });
  }

  private drawTestPanel(layout: ReturnType<SecurityPolicyLab['layout']>): void {
    const x = layout.x + layout.w;
    this.add.rectangle(x, layout.top, layout.right, layout.h, COLORS.panel, 0.99).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.add.text(x + 14, layout.top + 14, this.definition.kind === 'vpn' ? 'TUNNEL POLICY' : 'ORDERED RULE CHAIN', {
      fontFamily: 'Arial Black, Arial', fontSize: '11px', color: '#f2f8fb',
    });
    if (this.definition.kind === 'vpn') this.drawVpnStatus(x + 14, layout.top + 42, layout.right - 28);
    else this.drawRuleChain(x + 14, layout.top + 42, layout.right - 28);
    const testsY = this.definition.kind === 'vpn' ? layout.top + 220 : layout.top + 250;
    this.add.text(x + 14, testsY, 'TRAFFIC TESTS', { fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#8da7b6' });
    this.definition.flowTests.forEach((test, index) => this.drawFlowTest(test, x + 14, testsY + 24 + index * 58, layout.right - 28));
    this.button(x + 14, layout.top + layout.h - 48, layout.right - 28, 38, 'RUN ALL TESTS', () => this.runAllTests(), 'primary');
  }

  private drawRuleChain(x: number, y: number, width: number): void {
    const installed = this.installedOptionIds
      .map((id) => this.definition.policyOptions.find((option) => option.id === id))
      .filter((option) => Boolean(option?.rule));
    if (installed.length === 0) {
      this.add.text(x, y, 'No rules installed. Default policy blocks all traffic.', {
        fontFamily: 'Arial', fontSize: '9px', color: '#7894a1', wordWrap: { width },
      });
      return;
    }
    installed.slice(0, 5).forEach((option, index) => {
      if (!option?.rule) return;
      const rowY = y + index * 38;
      this.add.rectangle(x, rowY, width, 32, COLORS.panel2, 0.96).setOrigin(0).setStrokeStyle(1, option.rule.action === 'block' ? COLORS.red : COLORS.green, 0.7);
      this.add.text(x + 7, rowY + 7, `${index + 1}. ${option.label}`, { fontFamily: 'Arial Black, Arial', fontSize: '8px', color: '#f2f8fb' });
      this.smallButton(x + width - 75, rowY + 4, 21, 24, '↑', () => this.moveRule(option.id, -1));
      this.smallButton(x + width - 50, rowY + 4, 21, 24, '↓', () => this.moveRule(option.id, 1));
      this.smallButton(x + width - 25, rowY + 4, 21, 24, '×', () => this.togglePolicyOption(option.id), true);
    });
  }

  private drawVpnStatus(x: number, y: number, width: number): void {
    const vpn = this.simulator.device(this.definition.policyDeviceId);
    const rows = [
      ['Termination', vpn?.config.vpnEnabled ? 'ENABLED' : 'DISABLED'],
      ['Identity', vpn?.config.vpnAuthenticatedDeviceIds?.length ? 'VERIFIED' : 'NOT VERIFIED'],
      ['Address pool', vpn?.config.vpnAddressPool || 'NOT ASSIGNED'],
      ['Access', vpn?.config.vpnAllowedDestinationPorts?.length ? `TCP/${vpn.config.vpnAllowedDestinationPorts.join(',')}` : 'UNRESTRICTED'],
    ];
    rows.forEach(([label, value], index) => {
      this.add.text(x, y + index * 34, label ?? '', { fontFamily: 'Arial', fontSize: '9px', color: '#8da7b6' });
      this.add.text(x + width, y + index * 34, value ?? '', {
        fontFamily: 'Arial Black, Arial', fontSize: '9px', color: value && !value.includes('NOT') && value !== 'DISABLED' && value !== 'UNRESTRICTED' ? '#62e6a7' : '#ff9d58',
      }).setOrigin(1, 0);
    });
  }

  private drawFlowTest(test: SecurityFlowTest, x: number, y: number, width: number): void {
    const result = this.testResults.get(test.id);
    const passed = result?.disposition === test.expected;
    const background = this.add.rectangle(x, y, width, 50, COLORS.panel2, 0.96).setOrigin(0)
      .setStrokeStyle(1, result ? passed ? COLORS.green : COLORS.red : COLORS.line, 0.9).setInteractive({ useHandCursor: true });
    this.add.text(x + 9, y + 7, test.label.toUpperCase(), { fontFamily: 'Arial Black, Arial', fontSize: '8px', color: '#f2f8fb' });
    this.add.text(x + 9, y + 26, `EXPECT ${test.expected.toUpperCase()}  ${result ? `· GOT ${result.disposition.toUpperCase()}` : ''}`, {
      fontFamily: 'Arial', fontSize: '8px', color: result ? passed ? '#62e6a7' : '#ff5f6d' : '#8da7b6',
    });
    background.on('pointerup', () => this.runFlowTest(test));
  }

  private drawBottom(layout: ReturnType<SecurityPolicyLab['layout']>): void {
    const y = layout.y + layout.h;
    this.add.rectangle(0, y, this.scale.width, layout.bottom, COLORS.panel, 1).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.95);
    this.add.text(14, y + 12, 'OBJECTIVES', { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#8da7b6' });
    this.definition.objectives.forEach((objective, index) => {
      const done = index < this.passedCount() || (this.definition.kind === 'vpn' && index < this.installedOptionIds.length);
      this.add.text(14, y + 34 + index * 25, `${done ? '✓' : '○'} ${objective}`, {
        fontFamily: 'Arial', fontSize: '9px', color: done ? '#62e6a7' : '#a9bfca', wordWrap: { width: layout.left - 28 },
      });
    });
    const terminalX = layout.left;
    const terminalW = Math.max(320, this.scale.width * 0.45);
    this.add.text(terminalX + 12, y + 12, 'EVENT HISTORY', { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#5eead4' });
    this.add.rectangle(terminalX + 10, y + 30, terminalW - 20, 110, 0x040b10, 0.96).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.7);
    this.add.text(terminalX + 20, y + 40, this.logs.slice(0, 5).join('\n'), {
      fontFamily: 'Courier New', fontSize: '9px', color: '#a9bfca', lineSpacing: 5, wordWrap: { width: terminalW - 40 },
    });
    const inspectX = terminalX + terminalW;
    this.add.text(inspectX + 12, y + 12, 'PACKET INSPECTOR', { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#5eead4' });
    this.add.text(inspectX + 12, y + 36, this.lastResult
      ? `PATH  ${this.lastResult.path.join(' → ')}\n${this.lastResult.reason}\n${this.lastResult.events.filter((event) => event.kind === 'allowed' || event.kind === 'blocked').map((event) => event.message).join('\n')}`
      : 'Run a traffic test to inspect the real packet path and matched policy.', {
      fontFamily: 'Arial', fontSize: '9px', color: this.lastResult?.disposition === 'delivered' ? '#62e6a7' : '#8da7b6', lineSpacing: 5,
      wordWrap: { width: this.scale.width - inspectX - 24 },
    });
  }

  private togglePolicyOption(optionId: string): void {
    const option = this.definition.policyOptions.find((candidate) => candidate.id === optionId);
    if (!option) return;
    const existing = this.installedOptionIds.indexOf(optionId);
    if (existing >= 0) this.installedOptionIds.splice(existing, 1);
    else this.installedOptionIds.push(optionId);
    if (this.definition.kind === 'vpn') this.applyVpnConfiguration();
    else this.applyFirewallRules();
    this.testResults.clear();
    this.lastResult = undefined;
    this.logs.unshift(`${existing >= 0 ? 'REMOVED' : 'APPLIED'} · ${option.label}`);
    this.render();
  }

  private moveRule(optionId: string, delta: number): void {
    const index = this.installedOptionIds.indexOf(optionId);
    const target = Phaser.Math.Clamp(index + delta, 0, this.installedOptionIds.length - 1);
    if (index < 0 || index === target) return;
    const [moved] = this.installedOptionIds.splice(index, 1);
    if (moved) this.installedOptionIds.splice(target, 0, moved);
    this.applyFirewallRules();
    this.testResults.clear();
    this.logs.unshift(`REORDERED · ${optionId} moved to position ${target + 1}.`);
    this.render();
  }

  private applyFirewallRules(): void {
    const rules = this.installedOptionIds.map((id, index) => {
      const option = this.definition.policyOptions.find((candidate) => candidate.id === id);
      return option?.rule ? { ...option.rule, order: (index + 1) * 10 } : undefined;
    }).filter((candidate): candidate is FirewallRule => Boolean(candidate));
    this.simulator.setFirewallRules(this.definition.policyDeviceId, rules, 'block');
  }

  private applyVpnConfiguration(): void {
    const vpn = this.simulator.device(this.definition.policyDeviceId);
    if (!vpn) return;
    vpn.config.vpnEnabled = this.installedOptionIds.includes('vpn-enable');
    vpn.config.vpnAuthenticatedDeviceIds = this.installedOptionIds.includes('vpn-auth') ? ['remote-admin'] : [];
    vpn.config.vpnAddressPool = this.installedOptionIds.includes('vpn-address') ? '10.99.0.0/24' : '';
    vpn.config.vpnAllowedDestinationPorts = this.installedOptionIds.includes('vpn-restrict') ? [22] : [];
  }

  private runFlowTest(test: SecurityFlowTest): SimulationResult | undefined {
    const source = this.simulator.device(test.sourceDeviceId);
    const destination = this.simulator.device(test.destinationDeviceId);
    if (!source || !destination) return undefined;
    const packet: NetworkPacket = {
      id: `${test.id}-${Date.now()}`, sourceDeviceId: source.id, destinationDeviceId: destination.id,
      sourceIp: source.config.ipAddress, destinationIp: destination.config.ipAddress,
      protocol: test.protocol, destinationPort: test.destinationPort, vlan: source.config.accessVlan,
      trafficClass: test.trafficClass, label: test.label,
    };
    const result = this.simulator.simulate(packet);
    this.testResults.set(test.id, result);
    this.lastResult = result;
    const passed = result.disposition === test.expected;
    this.logs.unshift(`${passed ? 'PASS' : 'FAIL'} · ${test.label}: ${result.reason}`);
    this.render();
    this.animatePacket(result);
    return result;
  }

  private runAllTests(): void {
    this.definition.flowTests.forEach((test) => this.runFlowTest(test));
    const allPass = this.passedCount() === this.definition.flowTests.length;
    const unsafe = this.installedOptionIds.some((id) => id.includes('any'));
    const vpnComplete = this.definition.kind !== 'vpn' || this.definition.policyOptions.every((option) => this.installedOptionIds.includes(option.id));
    if (allPass && !unsafe && vpnComplete) {
      this.finishLevel();
      return;
    }
    if (unsafe) this.logs.unshift('SECURITY PENALTY · Allow-any policy bypasses least privilege.');
    else if (!vpnComplete) this.logs.unshift('TUNNEL INCOMPLETE · Apply all identity, addressing, and restriction controls.');
    else this.logs.unshift('VALIDATION FAILED · Inspect the failed packet and reorder or replace policy.');
    this.render();
  }

  private passedCount(): number {
    return this.definition.flowTests.filter((test) => this.testResults.get(test.id)?.disposition === test.expected).length;
  }

  private finishLevel(): void {
    const unsafe = this.installedOptionIds.some((id) => id.includes('any'));
    this.score = calculateScore({
      legitimateDelivered: true, maliciousBlocked: true, detectedCorrectly: true,
      redundantPathAvailable: this.definition.kind !== 'vpn',
      totalLatencyMs: this.lastResult?.totalLatencyMs ?? 10,
      cableCost: this.simulator.getState().connections.reduce((sum, connection) => sum + connection.cost, 0),
      responseSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
      unnecessaryChanges: Math.max(0, this.installedOptionIds.length - this.definition.objectives.length),
      falsePositives: unsafe ? 1 : 0,
    });
    saveMissionProgress(this.missionId, scoreToProgress(this.score));
    localStorage.removeItem(`network-architect-policy-draft-${this.missionId}`);
    this.phase = 'review';
    this.render();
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
    const dot = this.add.circle(first.x, first.y, 7, result.disposition === 'delivered' ? COLORS.green : COLORS.red, 1).setDepth(800);
    this.tweens.add({ targets: dot, x: last.x, y: last.y, duration: 350 / this.simulationSpeed, onComplete: () => dot.destroy() });
  }

  private drawReview(layout: ReturnType<SecurityPolicyLab['layout']>): void {
    const score = this.score;
    this.add.rectangle(0, layout.top, this.scale.width, this.scale.height - layout.top, 0x061018, 0.96).setOrigin(0);
    const width = Math.min(820, this.scale.width - 40);
    const x = (this.scale.width - width) / 2;
    const y = layout.top + 35;
    this.add.rectangle(x, y, width, Math.min(540, this.scale.height - y - 30), COLORS.panel, 0.99).setOrigin(0).setStrokeStyle(2, COLORS.green, 0.9);
    this.add.text(x + width / 2, y + 44, 'POLICY VERIFIED', { fontFamily: 'Arial Black, Arial', fontSize: '27px', color: '#62e6a7' }).setOrigin(0.5);
    this.add.text(x + width / 2, y + 82, `${this.definition.title} completed with real allowed and denied packet tests.`, {
      fontFamily: 'Arial', fontSize: '13px', color: '#c4d4dc', align: 'center', wordWrap: { width: width - 100 },
    }).setOrigin(0.5);
    const cards = [
      ['TOTAL', score?.total ?? 0], ['SECURITY', score?.security ?? 0], ['AVAILABILITY', score?.availability ?? 0], ['COST', score?.cost ?? 0],
    ];
    cards.forEach(([label, value], index) => {
      const cardWidth = (width - 80) / 4;
      const cardX = x + 28 + index * (cardWidth + 8);
      this.add.rectangle(cardX, y + 124, cardWidth, 86, COLORS.panel2, 0.98).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
      this.add.text(cardX + cardWidth / 2, y + 146, String(value), { fontFamily: 'Arial Black, Arial', fontSize: '22px', color: '#f4cf66' }).setOrigin(0.5);
      this.add.text(cardX + cardWidth / 2, y + 184, String(label), { fontFamily: 'Arial Black, Arial', fontSize: '9px', color: '#8da7b6' }).setOrigin(0.5);
    });
    this.add.text(x + 34, y + 240, 'WHAT THE SIMULATOR PROVED', { fontFamily: 'Arial Black, Arial', fontSize: '11px', color: '#5eead4' });
    this.definition.flowTests.forEach((test, index) => {
      const result = this.testResults.get(test.id);
      this.add.text(x + 34, y + 270 + index * 32, `✓ ${test.label}: ${result?.disposition.toUpperCase()} — ${result?.reason}`, {
        fontFamily: 'Arial', fontSize: '10px', color: '#a9bfca', wordWrap: { width: width - 68 },
      });
    });
    const nextNumber = Number(this.missionId.split('-')[1]) + 1;
    this.button(x + 34, y + 390, (width - 84) / 2, 46, 'BACK TO LABS', () => this.scene.start('CampaignBrowser', { difficulty: 'medium' }), 'quiet');
    this.button(x + 50 + (width - 84) / 2, y + 390, (width - 84) / 2, 46, nextNumber <= 3 ? 'NEXT SECURITY LAB →' : 'RETURN TO CAMPAIGN', () => {
      if (nextNumber <= 3) this.scene.restart({ missionId: `medium-${nextNumber}` });
      else this.scene.start('CampaignBrowser', { difficulty: 'medium' });
    }, 'primary');
  }

  private showHint(): void {
    const hint = this.definition.hints[this.hintsUsed % this.definition.hints.length];
    this.hintsUsed += 1;
    this.logs.unshift(`HINT · ${hint ?? 'Run a traffic test and inspect the first failed policy decision.'}`);
    this.render();
  }

  private requestExit(): void {
    if (this.installedOptionIds.length > 0 || this.testResults.size > 0) {
      this.modal = 'leave';
      this.drawModal();
    } else this.scene.start('CampaignBrowser', { difficulty: 'medium' });
  }

  private saveDraft(): void {
    localStorage.setItem(`network-architect-policy-draft-${this.missionId}`, JSON.stringify({ installedOptionIds: this.installedOptionIds }));
  }

  private restoreDraft(): void {
    const raw = localStorage.getItem(`network-architect-policy-draft-${this.missionId}`);
    if (!raw) return;
    try {
      const data = JSON.parse(raw) as { installedOptionIds?: string[] };
      const validIds = new Set(this.definition.policyOptions.map((option) => option.id));
      this.installedOptionIds = (data.installedOptionIds ?? []).filter((id) => validIds.has(id));
      if (this.definition.kind === 'vpn') this.applyVpnConfiguration();
      else this.applyFirewallRules();
      this.logs.unshift('RESUMED · Saved policy configuration restored.');
    } catch {
      localStorage.removeItem(`network-architect-policy-draft-${this.missionId}`);
      this.logs.unshift('DRAFT RESET · Saved policy data could not be read.');
    }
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
    const height = this.modal === 'pause' ? 400 : 270;
    const x = (this.scale.width - width) / 2;
    const y = (this.scale.height - height) / 2;
    const panel = this.add.rectangle(x, y, width, height, COLORS.panel, 0.99).setOrigin(0).setStrokeStyle(2, COLORS.cyan, 0.9);
    layer.add([shade, panel]);
    const title = this.modal === 'pause' ? 'LAB PAUSED' : this.modal === 'leave' ? 'LEAVE THIS LAB?' : this.modal === 'restart' ? 'RESTART LEVEL?' : 'SETTINGS';
    const body = this.modal === 'leave' ? 'Your current progress will be lost.' : this.modal === 'restart' ? 'Installed policy and test evidence will be reset.' : this.modal === 'settings' ? 'Adjust packet animation speed.' : 'Policy editing and packet simulation are paused.';
    layer.add(this.add.text(x + width / 2, y + 36, title, { fontFamily: 'Arial Black, Arial', fontSize: '22px', color: '#f2f8fb' }).setOrigin(0.5));
    layer.add(this.add.text(x + width / 2, y + 78, body, { fontFamily: 'Arial', fontSize: '12px', color: '#a9bfca', align: 'center', wordWrap: { width: width - 60 } }).setOrigin(0.5));
    if (this.modal === 'pause') {
      this.modalButton(layer, x + 70, y + 112, width - 140, 42, 'RESUME', () => this.closeModal(), 'primary');
      this.modalButton(layer, x + 70, y + 162, width - 140, 42, 'RESTART LEVEL', () => { this.modal = 'restart'; this.drawModal(); }, 'danger');
      this.modalButton(layer, x + 70, y + 212, width - 140, 42, 'SAVE AND EXIT', () => { this.saveDraft(); this.scene.start('CampaignBrowser', { difficulty: 'medium' }); }, 'safe');
      this.modalButton(layer, x + 70, y + 262, width - 140, 42, 'RETURN TO LABS', () => { this.modal = 'leave'; this.drawModal(); }, 'quiet');
      this.modalButton(layer, x + 70, y + 312, width - 140, 42, 'SETTINGS', () => { this.modal = 'settings'; this.drawModal(); }, 'quiet');
    } else if (this.modal === 'leave') {
      this.modalButton(layer, x + 30, y + 150, (width - 80) / 3, 44, 'STAY', () => this.closeModal(), 'quiet');
      this.modalButton(layer, x + 40 + (width - 80) / 3, y + 150, (width - 80) / 3, 44, 'SAVE + EXIT', () => { this.saveDraft(); this.scene.start('CampaignBrowser', { difficulty: 'medium' }); }, 'safe');
      this.modalButton(layer, x + 50 + ((width - 80) / 3) * 2, y + 150, (width - 80) / 3, 44, 'EXIT', () => this.scene.start('CampaignBrowser', { difficulty: 'medium' }), 'danger');
    } else if (this.modal === 'restart') {
      this.modalButton(layer, x + 70, y + 150, (width - 150) / 2, 44, 'CANCEL', () => this.closeModal(), 'quiet');
      this.modalButton(layer, x + 80 + (width - 150) / 2, y + 150, (width - 150) / 2, 44, 'RESTART', () => { this.resetLevel(); this.render(); }, 'danger');
    } else {
      this.modalButton(layer, x + 70, y + 138, 100, 44, '0.5x', () => { this.simulationSpeed = 0.5; this.closeModal(); this.render(); }, 'quiet');
      this.modalButton(layer, x + width / 2 - 50, y + 138, 100, 44, '1x', () => { this.simulationSpeed = 1; this.closeModal(); this.render(); }, 'primary');
      this.modalButton(layer, x + width - 170, y + 138, 100, 44, '2x', () => { this.simulationSpeed = 2; this.closeModal(); this.render(); }, 'quiet');
    }
  }

  private modalButton(layer: Phaser.GameObjects.Container, x: number, y: number, width: number, height: number, label: string, onClick: () => void, variant: 'primary' | 'quiet' | 'safe' | 'danger'): void {
    layer.add(this.button(x, y, width, height, label, onClick, variant));
  }

  private cycleSpeed(): void {
    this.simulationSpeed = this.simulationSpeed === 0.5 ? 1 : this.simulationSpeed === 1 ? 2 : 0.5;
    this.render();
  }

  private smallButton(x: number, y: number, width: number, height: number, label: string, onClick: () => void, danger = false): void {
    const background = this.add.rectangle(x, y, width, height, danger ? 0x3b2028 : 0x163344, 0.98).setOrigin(0)
      .setStrokeStyle(1, danger ? COLORS.red : COLORS.line, 0.9).setInteractive({ useHandCursor: true }).setDepth(900);
    this.add.text(x + width / 2, y + height / 2, label, { fontFamily: 'Arial Black, Arial', fontSize: '10px', color: danger ? '#ff5f6d' : '#f2f8fb' }).setOrigin(0.5).setDepth(901);
    background.on('pointerup', onClick);
  }

  private button(x: number, y: number, width: number, height: number, label: string, onClick: () => void, variant: 'primary' | 'quiet' | 'safe' | 'danger'): Phaser.GameObjects.Container {
    const container = this.add.container(x + width / 2, y + height / 2).setDepth(900);
    const fill = variant === 'primary' ? COLORS.cyan : variant === 'safe' ? 0x143c36 : variant === 'danger' ? 0x3b2028 : COLORS.panel2;
    const border = variant === 'primary' ? COLORS.cyan : variant === 'safe' ? COLORS.green : variant === 'danger' ? COLORS.red : COLORS.line;
    const background = this.add.rectangle(0, 0, width, height, fill, variant === 'primary' ? 1 : 0.94).setStrokeStyle(1, border, 1);
    const text = this.add.text(0, 0, label, {
      fontFamily: 'Arial Black, Arial', fontSize: width < 70 ? '8px' : '9px', color: variant === 'primary' ? '#07131d' : '#f2f8fb',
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
