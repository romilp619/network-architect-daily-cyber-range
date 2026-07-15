import type { NetworkDevice, NetworkState, SimulationResult } from './models.ts';

export type CanvasLayout = { x: number; y: number; w: number; h: number };
export type CanvasPoint = { x: number; y: number };

export type KeyboardPlacementState = {
  selectedDeviceId: string;
  x: number;
  y: number;
};

export type KeyboardPlacementResult = KeyboardPlacementState & { commit: boolean };

export type TopologyAssessment = {
  valid: boolean;
  reasons: string[];
};

export const isRackDeviceVisible = (placedDeviceIds: ReadonlySet<string>, deviceId: string): boolean => (
  !placedDeviceIds.has(deviceId)
);

const clamp = (value: number, minimum: number, maximum: number): number => Math.max(minimum, Math.min(maximum, value));

export const portOffset = (portCount: number, index: number): CanvasPoint => {
  if (portCount <= 1) return { x: 52, y: 0 };
  if (portCount === 2) return index === 0 ? { x: 52, y: 0 } : { x: -52, y: 0 };
  if (portCount === 3) {
    return [
      { x: 52, y: 0 },
      { x: -42, y: 28 },
      { x: -42, y: -28 },
    ][index] ?? { x: 0, y: 0 };
  }
  if (portCount === 4) {
    return [
      { x: 52, y: -16 },
      { x: 52, y: 16 },
      { x: -52, y: 16 },
      { x: -52, y: -16 },
    ][index] ?? { x: 0, y: 0 };
  }
  const angle = (Math.PI * 2 * index) / portCount;
  return { x: Math.cos(angle) * 52, y: Math.sin(angle) * 34 };
};

export const portCanvasPoint = (
  device: NetworkDevice,
  portIndex: number,
  layout: CanvasLayout,
): CanvasPoint => {
  const centerX = layout.x + device.x * layout.w;
  const centerY = layout.y + device.y * layout.h;
  const offset = portOffset(device.ports.length, portIndex);
  return { x: centerX + offset.x, y: centerY + offset.y };
};

export const applyKeyboardPlacementKey = (
  state: KeyboardPlacementState,
  key: string,
  firstAvailableDeviceId: string,
): KeyboardPlacementResult => {
  if ((key === 'Enter' || key === ' ') && !state.selectedDeviceId) {
    return { selectedDeviceId: firstAvailableDeviceId, x: state.x, y: state.y, commit: false };
  }
  if ((key === 'Enter' || key === ' ') && state.selectedDeviceId) return { ...state, commit: true };
  const movement = 0.04;
  const next = { ...state, commit: false };
  if (key === 'ArrowLeft') next.x = clamp(next.x - movement, 0.08, 0.92);
  if (key === 'ArrowRight') next.x = clamp(next.x + movement, 0.08, 0.92);
  if (key === 'ArrowUp') next.y = clamp(next.y - movement, 0.1, 0.9);
  if (key === 'ArrowDown') next.y = clamp(next.y + movement, 0.1, 0.9);
  return next;
};

const deviceIdForPort = (state: NetworkState, portId: string): string => (
  state.devices.flatMap((device) => device.ports).find((port) => port.id === portId)?.deviceId ?? ''
);

const devicePair = (state: NetworkState, connectionId: string): [string, string] | undefined => {
  const connection = state.connections.find((candidate) => candidate.id === connectionId);
  if (!connection) return undefined;
  const from = deviceIdForPort(state, connection.fromPortId);
  const to = deviceIdForPort(state, connection.toPortId);
  return from && to ? [from, to] : undefined;
};

const pairKey = (left: string, right: string): string => [left, right].sort().join('|');

const physicalPairKeys = (state: NetworkState): Set<string> => new Set(
  state.connections
    .map((connection) => devicePair(state, connection.id))
    .filter((pair): pair is [string, string] => Boolean(pair))
    .map(([left, right]) => pairKey(left, right)),
);

const includesPath = (path: string[], expected: string[]): boolean => (
  path.length === expected.length && path.every((deviceId, index) => deviceId === expected[index])
);

export const assessBackupBuild = (state: NetworkState, budget: number): TopologyAssessment => {
  const pairs = physicalPairKeys(state);
  const required = [
    ['backup-a', 'primary-switch'],
    ['primary-switch', 'backup-b'],
    ['backup-a', 'backup-switch'],
    ['backup-switch', 'backup-b'],
  ] as const;
  const reasons = required
    .filter(([left, right]) => !pairs.has(pairKey(left, right)))
    .map(([left, right]) => `Missing independent link ${left} ↔ ${right}.`);
  const cost = state.connections.reduce((total, connection) => total + connection.cost, 0);
  if (cost > budget) reasons.push(`Cable cost $${cost} exceeds the $${budget} budget.`);
  return { valid: reasons.length === 0, reasons };
};

export const assessMeshBuild = (state: NetworkState, budget: number): TopologyAssessment => {
  const pairs = physicalPairKeys(state);
  const required = [
    ['mesh-a', 'mesh-b'],
    ['mesh-a', 'mesh-c'],
    ['mesh-b', 'mesh-d'],
    ['mesh-c', 'mesh-d'],
  ] as const;
  const reasons = required
    .filter(([left, right]) => !pairs.has(pairKey(left, right)))
    .map(([left, right]) => `Missing mesh link ${left} ↔ ${right}.`);
  const cost = state.connections.reduce((total, connection) => total + connection.cost, 0);
  if (cost > budget) reasons.push(`Cable cost $${cost} exceeds the $${budget} budget.`);
  return { valid: reasons.length === 0, reasons };
};

export const assessReroute = (
  kind: 'redundancy' | 'mesh',
  state: NetworkState,
  baseline: SimulationResult | undefined,
  afterFailure: SimulationResult,
  failedConnectionId: string,
  budget: number,
): TopologyAssessment => {
  const reasons: string[] = [];
  const build = kind === 'mesh' ? assessMeshBuild(state, budget) : assessBackupBuild(state, budget);
  reasons.push(...build.reasons);
  if (!baseline || baseline.disposition !== 'delivered') reasons.push('A delivered baseline route was not recorded.');
  if (afterFailure.disposition !== 'delivered') reasons.push('Traffic was not delivered after the active link failed.');
  if (!failedConnectionId || state.connections.find((connection) => connection.id === failedConnectionId)?.status !== 'down') {
    reasons.push('The recorded active link is not failed.');
  }
  if (afterFailure.connectionPath.includes(failedConnectionId)) reasons.push('The recovery route still uses the failed link.');
  if (baseline && baseline.connectionPath.join('|') === afterFailure.connectionPath.join('|')) reasons.push('Traffic did not change to an alternate route.');
  if (kind === 'mesh') {
    if (baseline && !includesPath(baseline.path, ['mesh-a', 'mesh-b', 'mesh-d'])) reasons.push('Baseline must use Node A → Node B → Node D.');
    if (!includesPath(afterFailure.path, ['mesh-a', 'mesh-c', 'mesh-d'])) reasons.push('Recovery must reroute Node A → Node C → Node D.');
    const failedPair = devicePair(state, failedConnectionId);
    if (!failedPair || pairKey(...failedPair) !== pairKey('mesh-b', 'mesh-d')) reasons.push('The active Node B ↔ Node D link must be the failed link.');
  } else {
    if (baseline && !baseline.path.includes('primary-switch')) reasons.push('Baseline traffic must use the Primary Switch.');
    if (!afterFailure.path.includes('backup-switch')) reasons.push('Recovery traffic must use the Backup Switch.');
    const baselineMiddle = baseline?.path.slice(1, -1) ?? [];
    const recoveryMiddle = afterFailure.path.slice(1, -1);
    if (baselineMiddle.some((deviceId) => recoveryMiddle.includes(deviceId))) reasons.push('Primary and backup routes share a forwarding device.');
  }
  return { valid: reasons.length === 0, reasons };
};
