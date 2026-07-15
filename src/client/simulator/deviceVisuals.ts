import * as Phaser from 'phaser';
import { devicePresentation, statusLabel, type DeviceArchetype } from './devicePresentation.ts';
import type { DeviceStatus, NetworkDevice } from './models.ts';

const COLORS = {
  ink: 0x07131d,
  panel: 0x102c3d,
  cyan: 0x5eead4,
  blue: 0x38bdf8,
  green: 0x62e6a7,
  yellow: 0xf4cf66,
  orange: 0xff9d58,
  red: 0xff5f6d,
  purple: 0xc084fc,
  muted: 0x8da7b6,
};

const DEVICE_FONT = 'Inter Variable, Inter, Arial, sans-serif';
const TEXT_RESOLUTION = Math.min(window.devicePixelRatio || 1, 2);

export type DeviceVisualOptions = {
  selected?: boolean;
  label?: string;
  statusOverride?: DeviceStatus | 'warning';
  alpha?: number;
};

export type DeviceVisual = {
  container: Phaser.GameObjects.Container;
  hitRadius: number;
  width: number;
  height: number;
};

const stateColor = (status: DeviceStatus | 'warning'): number => status === 'online'
  ? COLORS.green
  : status === 'offline' ? COLORS.red : COLORS.yellow;

const addEndpoint = (scene: Phaser.Scene, container: Phaser.GameObjects.Container, archetype: DeviceArchetype, color: number): void => {
  if (archetype === 'mobile') {
    container.add(scene.add.rectangle(0, -3, 28, 48, 0x102c3d).setStrokeStyle(2, color, 0.95));
    container.add(scene.add.rectangle(0, -5, 20, 34, COLORS.ink));
    container.add(scene.add.circle(0, 18, 2.5, color));
    return;
  }
  if (archetype === 'attacker') {
    container.add(scene.add.polygon(0, -2, [-30, 21, -24, -19, 0, -31, 24, -19, 30, 21], 0x4a1820, 1).setStrokeStyle(2, color, 0.95));
    container.add(scene.add.circle(0, -8, 11, 0x14090d).setStrokeStyle(1, COLORS.red, 0.8));
    container.add(scene.add.rectangle(-4, -8, 3, 2, COLORS.red));
    container.add(scene.add.rectangle(4, -8, 3, 2, COLORS.red));
    return;
  }
  const laptop = archetype === 'laptop';
  container.add(scene.add.rectangle(0, -7, laptop ? 62 : 68, 38, archetype === 'admin' ? 0x153b46 : 0x12394a).setStrokeStyle(2, color, 0.95));
  container.add(scene.add.rectangle(0, -7, laptop ? 50 : 54, 26, COLORS.ink));
  container.add(scene.add.circle(-19, -7, 3, color));
  if (laptop) {
    container.add(scene.add.rectangle(0, 19, 66, 8, 0x4b6571));
    container.add(scene.add.rectangle(0, 19, 18, 2, 0x78909c, 0.8));
  }
  else {
    container.add(scene.add.rectangle(0, 18, 6, 12, COLORS.muted));
    container.add(scene.add.rectangle(0, 25, 34, 5, COLORS.muted));
  }
  if (archetype === 'admin') {
    container.add(scene.add.polygon(24, 10, [0, -9, 8, -5, 7, 5, 0, 11, -7, 5, -8, -5], COLORS.blue, 0.95).setStrokeStyle(1, 0xffffff, 0.75));
  }
};

const addSwitch = (scene: Phaser.Scene, container: Phaser.GameObjects.Container, managed: boolean, color: number): void => {
  container.add(scene.add.rectangle(0, 0, 106, 42, managed ? 0x34265b : 0x1d5368).setStrokeStyle(2, color, 0.95));
  for (let index = 0; index < 6; index += 1) {
    container.add(scene.add.rectangle(-37 + index * 15, 8, 10, 8, COLORS.ink, 0.95));
    container.add(scene.add.circle(-37 + index * 15, -7, 2.4, index < 3 ? color : COLORS.muted));
  }
  if (managed) container.add(scene.add.text(0, -4, 'VLAN', { fontFamily: DEVICE_FONT, fontStyle: '600', fontSize: '8px', color: '#d8b4fe', resolution: TEXT_RESOLUTION }).setOrigin(0.5));
};

const addNetwork = (scene: Phaser.Scene, container: Phaser.GameObjects.Container, archetype: DeviceArchetype, color: number): void => {
  if (archetype === 'router') {
    container.add(scene.add.ellipse(0, 0, 76, 48, 0x24577a).setStrokeStyle(2, color, 0.95));
    container.add(scene.add.text(0, -1, '<->', { fontFamily: DEVICE_FONT, fontStyle: '600', fontSize: '14px', color: '#d9f5ff', resolution: TEXT_RESOLUTION }).setOrigin(0.5));
  } else if (archetype === 'wireless-ap') {
    container.add(scene.add.rectangle(0, 8, 64, 28, 0x24577a).setStrokeStyle(2, color, 0.95));
    container.add(scene.add.rectangle(-20, -12, 3, 26, COLORS.muted));
    container.add(scene.add.rectangle(20, -12, 3, 26, COLORS.muted));
    container.add(scene.add.arc(0, -7, 13, 200, 340, false, COLORS.blue, 0).setStrokeStyle(2, color, 0.85));
    container.add(scene.add.arc(0, -7, 23, 205, 335, false, COLORS.blue, 0).setStrokeStyle(2, color, 0.55));
  } else {
    container.add(scene.add.rectangle(0, 0, 88, 42, 0x24577a).setStrokeStyle(2, color, 0.95));
    container.add(scene.add.text(0, 0, archetype === 'load-balancer' ? '<  >' : 'NET', { fontFamily: DEVICE_FONT, fontStyle: '600', fontSize: '13px', color: '#d9f5ff', resolution: TEXT_RESOLUTION }).setOrigin(0.5));
  }
};

const addSecurity = (scene: Phaser.Scene, container: Phaser.GameObjects.Container, archetype: DeviceArchetype, color: number): void => {
  if (archetype === 'firewall') {
    for (let row = 0; row < 3; row += 1) {
      const offset = row % 2 ? -9 : 0;
      for (let column = 0; column < 4; column += 1) {
        container.add(scene.add.rectangle(-27 + offset + column * 18, -16 + row * 16, 16, 13, 0x813342).setStrokeStyle(1, 0xff8a65, 0.75));
      }
    }
    container.add(scene.add.text(0, 1, 'FW', { fontFamily: DEVICE_FONT, fontStyle: '600', fontSize: '12px', color: '#ffffff', resolution: TEXT_RESOLUTION }).setOrigin(0.5));
  } else if (archetype === 'vpn') {
    container.add(scene.add.arc(0, -7, 23, 190, 350, false, COLORS.cyan, 0).setStrokeStyle(5, color, 0.9));
    container.add(scene.add.rectangle(0, 10, 47, 34, 0x173f4b).setStrokeStyle(2, color, 0.95));
    container.add(scene.add.circle(0, 7, 5, COLORS.cyan));
    container.add(scene.add.rectangle(0, 15, 4, 10, COLORS.cyan));
  } else if (archetype === 'monitor') {
    container.add(scene.add.rectangle(0, -4, 76, 44, 0x12394a).setStrokeStyle(2, color, 0.95));
    const wave = scene.add.graphics();
    wave.lineStyle(2, COLORS.green, 0.95).beginPath().moveTo(-28, -2).lineTo(-18, -2).lineTo(-10, -14).lineTo(0, 10).lineTo(10, -8).lineTo(18, -2).lineTo(28, -2).strokePath();
    container.add(wave);
    container.add(scene.add.rectangle(0, 23, 30, 5, COLORS.muted));
  } else if (archetype === 'ids') {
    container.add(scene.add.ellipse(0, 0, 72, 44, 0x173f4b, 0.98).setStrokeStyle(2, color, 0.95));
    container.add(scene.add.circle(0, 0, 15, 0x243a5c).setStrokeStyle(2, COLORS.purple, 0.95));
    container.add(scene.add.circle(0, 0, 5, COLORS.cyan));
    const radar = scene.add.graphics();
    radar.lineStyle(1, COLORS.purple, 0.75).lineBetween(0, 0, 25, -13);
    container.add(radar);
  } else if (archetype === 'ips') {
    container.add(scene.add.polygon(0, 0, [0, -34, 28, -22, 25, 14, 0, 34, -25, 14, -28, -22], 0x5f202a, 0.98).setStrokeStyle(2, color, 0.95));
    container.add(scene.add.circle(0, 0, 13, 0x17090d).setStrokeStyle(2, COLORS.red, 0.95));
    container.add(scene.add.rectangle(0, 0, 23, 5, COLORS.red).setAngle(-38));
  } else {
    container.add(scene.add.circle(0, 0, 29, 0x173f4b, 0.98).setStrokeStyle(2, color, 0.95));
    container.add(scene.add.circle(0, 0, 14, 0x243a5c).setStrokeStyle(2, COLORS.purple, 0.95));
    container.add(scene.add.text(0, 0, archetype.toUpperCase(), { fontFamily: DEVICE_FONT, fontStyle: '600', fontSize: '9px', color: '#ffffff', resolution: TEXT_RESOLUTION }).setOrigin(0.5));
  }
};

const addServer = (scene: Phaser.Scene, container: Phaser.GameObjects.Container, archetype: DeviceArchetype, color: number, label: string): void => {
  if (archetype === 'database') {
    container.add(scene.add.ellipse(0, -20, 48, 18, 0x24577a).setStrokeStyle(2, color, 0.95));
    container.add(scene.add.rectangle(0, 0, 48, 42, 0x24577a).setStrokeStyle(2, color, 0.95));
    container.add(scene.add.ellipse(0, 20, 48, 18, 0x1a4058).setStrokeStyle(2, color, 0.95));
  } else {
    container.add(scene.add.rectangle(0, 0, 54, 60, 0x17384a).setStrokeStyle(2, color, 0.95));
    for (let row = 0; row < 3; row += 1) {
      container.add(scene.add.rectangle(0, -18 + row * 18, 42, 12, COLORS.ink, 0.9));
      container.add(scene.add.circle(-15, -18 + row * 18, 2.3, color));
    }
  }
  container.add(scene.add.text(0, 0, label, { fontFamily: DEVICE_FONT, fontStyle: '600', fontSize: label.length > 3 ? '8px' : '10px', color: '#d9f5ff', resolution: TEXT_RESOLUTION }).setOrigin(0.5));
};

const addCloud = (scene: Phaser.Scene, container: Phaser.GameObjects.Container, color: number, internet: boolean): void => {
  if (internet) {
    container.add(scene.add.circle(0, 0, 31, 0x173f4b, 0.98).setStrokeStyle(2, color, 0.95));
    container.add(scene.add.ellipse(0, 0, 16, 58, 0x173f4b, 0).setStrokeStyle(1, COLORS.blue, 0.8));
    container.add(scene.add.ellipse(0, 0, 58, 18, 0x173f4b, 0).setStrokeStyle(1, COLORS.blue, 0.8));
    container.add(scene.add.text(0, 0, 'WAN', { fontFamily: DEVICE_FONT, fontStyle: '600', fontSize: '9px', color: '#d9f5ff', resolution: TEXT_RESOLUTION }).setOrigin(0.5));
    return;
  }
  container.add(scene.add.circle(-24, 3, 18, 0x214763).setStrokeStyle(1, color, 0.65));
  container.add(scene.add.circle(0, -8, 24, 0x214763).setStrokeStyle(1, color, 0.7));
  container.add(scene.add.circle(25, 4, 18, 0x214763).setStrokeStyle(1, color, 0.65));
  container.add(scene.add.ellipse(0, 11, 78, 28, 0x214763).setStrokeStyle(2, color, 0.9));
  container.add(scene.add.text(0, 4, 'CLOUD', { fontFamily: DEVICE_FONT, fontStyle: '600', fontSize: '10px', color: '#d9f5ff', resolution: TEXT_RESOLUTION }).setOrigin(0.5));
};

const addZone = (scene: Phaser.Scene, container: Phaser.GameObjects.Container, color: number): void => {
  const width = 150;
  const height = 96;
  container.add(scene.add.rectangle(0, 0, width, height, 0x163446, 0.34));
  container.add(scene.add.rectangle(0, -height / 2 + 14, width, 28, 0x1a4053, 0.82));
  const boundary = scene.add.graphics();
  boundary.lineStyle(2, color, 0.72);
  const drawDashed = (x1: number, y1: number, x2: number, y2: number): void => {
    const distance = Phaser.Math.Distance.Between(x1, y1, x2, y2);
    const angle = Phaser.Math.Angle.Between(x1, y1, x2, y2);
    for (let start = 0; start < distance; start += 17) {
      const end = Math.min(start + 10, distance);
      boundary.lineBetween(
        x1 + Math.cos(angle) * start,
        y1 + Math.sin(angle) * start,
        x1 + Math.cos(angle) * end,
        y1 + Math.sin(angle) * end,
      );
    }
  };
  drawDashed(-width / 2, -height / 2, width / 2, -height / 2);
  drawDashed(width / 2, -height / 2, width / 2, height / 2);
  drawDashed(width / 2, height / 2, -width / 2, height / 2);
  drawDashed(-width / 2, height / 2, -width / 2, -height / 2);
  container.add(boundary);
  container.add(scene.add.text(-width / 2 + 12, -height / 2 + 14, 'TRUST BOUNDARY', {
    fontFamily: DEVICE_FONT, fontStyle: '600', fontSize: '9px', color: '#d7e5eb', resolution: TEXT_RESOLUTION,
  }).setOrigin(0, 0.5));
  container.add(scene.add.circle(width / 2 - 14, -height / 2 + 14, 3, color));
};

export const drawDeviceVisual = (
  scene: Phaser.Scene,
  device: Pick<NetworkDevice, 'id' | 'name' | 'kind' | 'status'>,
  x: number,
  y: number,
  options: DeviceVisualOptions = {},
): DeviceVisual => {
  const profile = devicePresentation(device);
  const status = options.statusOverride ?? device.status;
  const color = stateColor(status);
  const container = scene.add.container(x, y).setDepth(50).setAlpha(options.alpha ?? 1);
  if (profile.archetype !== 'zone') {
    const shadow = scene.add.ellipse(0, profile.height / 2 + 12, profile.width * 0.72, 14, 0x000000, 0.34);
    container.add(shadow);
  }
  if (options.selected) {
    const selection = scene.add.rectangle(0, 0, profile.width + 18, profile.height + 16, 0x5eead4, 0.035)
      .setStrokeStyle(2, 0x5eead4, 0.95);
    const handlePoints = [
      [-profile.width / 2 - 9, -profile.height / 2 - 8],
      [profile.width / 2 + 9, -profile.height / 2 - 8],
      [-profile.width / 2 - 9, profile.height / 2 + 8],
      [profile.width / 2 + 9, profile.height / 2 + 8],
    ];
    container.add(selection);
    handlePoints.forEach(([handleX, handleY]) => container.add(scene.add.rectangle(handleX, handleY, 5, 5, 0x5eead4)));
  }

  if (['desktop', 'laptop', 'mobile', 'admin', 'attacker'].includes(profile.archetype)) addEndpoint(scene, container, profile.archetype, color);
  else if (['switch', 'managed-switch'].includes(profile.archetype)) addSwitch(scene, container, profile.archetype === 'managed-switch', color);
  else if (['router', 'wireless-ap', 'load-balancer'].includes(profile.archetype)) addNetwork(scene, container, profile.archetype, color);
  else if (['firewall', 'vpn', 'ids', 'ips', 'monitor'].includes(profile.archetype)) addSecurity(scene, container, profile.archetype, color);
  else if (profile.archetype === 'zone') addZone(scene, container, color);
  else if (['internet', 'cloud'].includes(profile.archetype)) addCloud(scene, container, color, profile.archetype === 'internet');
  else addServer(scene, container, profile.archetype, color, profile.shortLabel);

  const state = status === 'warning' ? 'WARNING' : statusLabel(status);
  container.add(scene.add.text(0, profile.height / 2 + 22, options.label ?? device.name, {
    fontFamily: DEVICE_FONT, fontSize: '12px', fontStyle: '600', resolution: TEXT_RESOLUTION,
    color: '#d7e5eb', align: 'center', wordWrap: { width: Math.max(112, profile.width + 36) },
  }).setOrigin(0.5, 0));
  if (status !== 'online') {
    container.add(scene.add.text(0, -profile.height / 2 - 20, state, {
      fontFamily: DEVICE_FONT, fontSize: '10px', fontStyle: '600', resolution: TEXT_RESOLUTION,
      color: status === 'offline' ? '#ff5f6d' : '#f4cf66',
      backgroundColor: '#07131ddd', padding: { x: 5, y: 3 },
    }).setOrigin(0.5));
  }
  return { container, hitRadius: Math.max(42, Math.max(profile.width, profile.height) * 0.58), width: profile.width, height: profile.height };
};
