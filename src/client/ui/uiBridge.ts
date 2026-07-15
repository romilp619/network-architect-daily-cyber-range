export type UiAction = {
  type: string;
  value?: string | number;
  x?: number;
  y?: number;
};

export type CampaignCard = {
  id: string;
  number: number;
  title: string;
  concept: string;
  description: string;
  skills: string[];
  status: 'completed' | 'playable' | 'locked' | 'coming-soon';
  lockReason?: string;
  bestScore?: number;
  stars?: number;
};

export type CampaignUiState = {
  screen: 'campaign';
  difficulty: 'easy' | 'medium' | 'hard';
  completion: number;
  completed: number;
  total: number;
  cards: CampaignCard[];
  notice: string;
};

export type ObjectiveItem = { id: string; label: string; complete: boolean };
export type DetailItem = { label: string; value: string; mono?: boolean };

export type StarUiState = {
  screen: 'star';
  view: 'mode' | 'lab';
  mode: 'guided' | 'challenge' | 'sandbox';
  phase: string;
  title: string;
  instruction: string;
  speed: number;
  rackDevice?: { id: string; name: string; ports: number; cost: number };
  cableCount: number;
  cableCost: number;
  objectives: ObjectiveItem[];
  selected?: {
    name: string;
    status: string;
    details: DetailItem[];
    vlan?: number;
  };
  alert: string;
  action?: { label: string; type: string; disabled?: boolean };
  bottomTab: 'terminal' | 'timeline' | 'history' | 'inspector';
  bottomCollapsed: boolean;
  bottomContent: string;
  tools: Array<{ label: string; type: string }>;
  modal: 'none' | 'introduction';
};

export type SandboxUiState = {
  screen: 'sandbox';
  speed: number;
  category: string;
  categories: Array<{ id: string; label: string }>;
  devices: Array<{ id: string; name: string; description: string; category: string; ports: number; cost: number }>;
  deviceCount: number;
  linkCount: number;
  rightTab: 'configure' | 'scenarios';
  scenarioTab: 'failures' | 'attacks';
  selected?: {
    id: string;
    name: string;
    kind: string;
    status: string;
    ipAddress: string;
    subnetMask: string;
    defaultGateway: string;
    vlan: number;
    interfaceEnabled: boolean;
    source: boolean;
    target: boolean;
    capabilities: { routing: boolean; filtering: boolean; endpoint: boolean; monitoring: boolean };
    monitoringEnabled: boolean;
    hasRoutes: boolean;
    firewallDefault: 'allow' | 'block' | 'rate-limit';
    firewallRuleCount: number;
    services: number[];
  };
  logs: string[];
  packetSummary: string;
};

export type NetworkUiState = { screen: 'none' } | CampaignUiState | StarUiState | SandboxUiState;

let state: NetworkUiState = { screen: 'none' };
let actionHandler: ((action: UiAction) => void) | undefined;
const listeners = new Set<() => void>();

export const getNetworkUiState = (): NetworkUiState => state;

export const subscribeNetworkUi = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const publishNetworkUi = (next: NetworkUiState): void => {
  state = next;
  listeners.forEach((listener) => listener());
};

export const registerNetworkUiActions = (handler: (action: UiAction) => void): void => {
  actionHandler = handler;
};

export const dispatchNetworkUiAction = (action: UiAction): void => actionHandler?.(action);

export const clearNetworkUi = (): void => {
  actionHandler = undefined;
  publishNetworkUi({ screen: 'none' });
};
