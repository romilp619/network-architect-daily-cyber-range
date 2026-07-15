import { useEffect, useState, useSyncExternalStore, type DragEvent, type ReactNode } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Gauge,
  Home,
  FolderOpen,
  Pause,
  Play,
  Redo2,
  RefreshCcw,
  Search,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
  Undo2,
  Wrench,
} from 'lucide-react';
import { DeviceIcon } from './DeviceIcon.tsx';
import {
  dispatchNetworkUiAction,
  getNetworkUiState,
  subscribeNetworkUi,
  type CampaignUiState,
  type SandboxUiState,
  type StarUiState,
} from './uiBridge.ts';

const action = (type: string, value?: string | number) => () => {
  if (value === undefined) dispatchNetworkUiAction({ type });
  else dispatchNetworkUiAction({ type, value });
};

const IconButton = ({ label, icon, type, danger = false }: {
  label: string;
  icon: ReactNode;
  type: string;
  danger?: boolean;
}) => (
  <button className={`icon-button${danger ? ' danger' : ''}`} onClick={action(type)} title={label} type="button">
    {icon}<span>{label}</span>
  </button>
);

const Campaign = ({ state }: { state: CampaignUiState }) => (
  <main className="campaign-ui">
    <header className="campaign-header">
      <div>
        <p className="eyebrow">Campaign labs</p>
        <h1>Network Architect</h1>
        <p className="campaign-subtitle">Build, test, diagnose, and recover real network paths.</p>
      </div>
      <div className="completion" aria-label={`Campaign completion ${state.completion}%`}>
        <div><span>Campaign completion</span><strong>{state.completion}%</strong></div>
        <div className="progress-track"><i style={{ width: `${state.completion}%` }} /></div>
        <small>{state.completed} of {state.total} playable labs complete</small>
      </div>
    </header>
    <nav className="campaign-tabs" aria-label="Difficulty">
      {(['easy', 'medium', 'hard'] as const).map((difficulty) => (
        <button key={difficulty} className={state.difficulty === difficulty ? 'active' : ''} onClick={action('campaign-difficulty', difficulty)} type="button">
          {difficulty}
        </button>
      ))}
      <button className="sandbox-link" onClick={action('campaign-sandbox')} type="button"><Wrench size={16} /> Free-build sandbox</button>
    </nav>
    {state.notice && <div className="ui-notice" role="status">{state.notice}</div>}
    <section className="mission-grid">
      {state.cards.map((card) => (
        <article key={card.id} className={`mission-card ${card.status}`}>
          <div className="mission-meta"><span>Lab {card.number}</span><b>{card.status.replace('-', ' ')}</b></div>
          <h2>{card.title}</h2>
          <p className="mission-concept">{card.concept}</p>
          <p className="mission-description">{card.description}</p>
          <ul>{card.skills.slice(0, 3).map((skill) => <li key={skill}>{skill}</li>)}</ul>
          <footer>
            <span className="score-row">{card.bestScore === undefined ? 'No score yet' : `${card.stars ?? 1}/3 stars / Best ${card.bestScore}`}</span>
            {card.status === 'locked' || card.status === 'coming-soon'
              ? <small>{card.lockReason ?? 'In development'}</small>
              : <button onClick={action('campaign-launch', card.id)} type="button">{card.status === 'completed' ? 'Replay' : 'Start lab'}</button>}
          </footer>
        </article>
      ))}
    </section>
  </main>
);

const ModeMenu = () => (
  <main className="mode-ui">
    <button className="back-campaign" onClick={action('star-back')} type="button"><ArrowLeft size={16} /> Campaign</button>
    <header><p className="eyebrow">Interactive network lab</p><h1>Network Architect Simulator</h1><p>Build it. Break it. Diagnose it. Restore it.</p></header>
    <section className="mode-grid">
      <button onClick={action('star-mode', 'guided')} type="button"><span className="mode-orb guided"><ShieldCheck /></span><strong>Guided learning</strong><small>Hints, highlighted ports, and explanations after each action.</small></button>
      <button onClick={action('star-mode', 'challenge')} type="button"><span className="mode-orb challenge"><Gauge /></span><strong>Challenge mode</strong><small>Limited hints. Score rewards quick diagnosis and fewer changes.</small></button>
      <button onClick={action('star-mode', 'sandbox')} type="button"><span className="mode-orb sandbox"><Wrench /></span><strong>Incident sandbox</strong><small>Free cabling, tests, switch failures, ping, and traceroute.</small></button>
    </section>
  </main>
);

const StarTopBar = ({ state }: { state: StarUiState }) => (
  <header className="lab-topbar">
    <div className="lab-navigation">
      <button onClick={action('star-back')} title="Back to labs" type="button"><ArrowLeft size={17} /></button>
      <button onClick={action('star-home')} title="Home" type="button"><Home size={17} /></button>
      <div><small>Easy labs / The Central Connection</small><h1>{state.title}</h1><p>{state.mode} / {state.phase}</p></div>
    </div>
    <p className="lab-instruction">{state.instruction}</p>
    <div className="lab-toolbar">
      <IconButton label="Pause" icon={state.phase === 'paused' ? <Play size={16} /> : <Pause size={16} />} type="star-pause" />
      <button className="speed-button" onClick={action('star-speed')} title="Simulation speed" type="button"><Gauge size={16} /><span>{state.speed}x</span></button>
      <IconButton label="Hint" icon={<CircleHelp size={16} />} type="star-hint" />
      <IconButton label="Undo" icon={<Undo2 size={16} />} type="star-undo" />
      <IconButton label="Redo" icon={<Redo2 size={16} />} type="star-redo" />
      <IconButton label="Restart" icon={<RefreshCcw size={16} />} type="star-restart" danger />
      <IconButton label="Settings" icon={<Settings size={16} />} type="star-settings" />
    </div>
  </header>
);

const Rack = ({ state }: { state: StarUiState }) => (
  <aside className="lab-rack ui-panel">
    <div className="panel-heading"><span>Device rack</span><Search size={14} /></div>
    {state.rackDevice ? (
      <button className="rack-device" onClick={action('star-place-rack', state.rackDevice.id)} type="button">
        <DeviceIcon />
        <span><strong>{state.rackDevice.name}</strong><small>{state.rackDevice.ports} ports · ${state.rackDevice.cost}</small></span>
        <b>Place</b>
      </button>
    ) : <div className="rack-empty"><ShieldCheck size={22} /><span>Equipment placed</span></div>}
    <section className="rack-help"><h2>Cables</h2><p>Drag between highlighted ports. Select the × on a cable to remove it.</p></section>
    <section className="rack-cost"><span>Link cost</span><strong>{state.cableCount} cables · ${state.cableCost}</strong></section>
  </aside>
);

const Inspector = ({ state }: { state: StarUiState }) => (
  <aside className="lab-inspector ui-panel">
    <section><h2>Objectives</h2><ul className="objective-list">{state.objectives.map((item) => <li key={item.id} className={item.complete ? 'complete' : ''}><i>{item.complete ? '✓' : ''}</i>{item.label}</li>)}</ul></section>
    <section className="selected-panel"><h2>Selected device</h2>{state.selected ? <>
      <div className="selected-title"><strong>{state.selected.name}</strong><span className={`status ${state.selected.status.toLowerCase()}`}>{state.selected.status}</span></div>
      <dl>{state.selected.details.map((detail) => <div key={detail.label}><dt>{detail.label}</dt><dd className={detail.mono ? 'mono' : ''}>{detail.value}</dd></div>)}</dl>
      {state.selected.vlan !== undefined && <label className="field-label">Access VLAN<select value={state.selected.vlan} onChange={(event) => dispatchNetworkUiAction({ type: 'star-vlan', value: Number(event.target.value) })}><option value={10}>VLAN 10</option><option value={20}>VLAN 20</option></select></label>}
    </> : <p className="empty-copy">Select a computer or switch to inspect its state.</p>}</section>
    <section className="alert-panel"><h2>Alerts</h2><p className={state.alert ? 'active' : ''}>{state.alert || 'No active alerts.'}</p>{state.action && <button disabled={state.action.disabled} onClick={action(state.action.type)} type="button">{state.action.label}</button>}</section>
  </aside>
);

const BottomPanel = ({ state }: { state: StarUiState }) => (
  <section className={`lab-bottom ui-panel${state.bottomCollapsed ? ' collapsed' : ''}`}>
    <div className="troubleshooting">
      <div className="panel-heading"><span>Troubleshooting</span></div>
      <div className="tool-row">{state.tools.map((tool) => <button key={tool.type} onClick={action(tool.type)} type="button">{tool.label}</button>)}</div>
      <small>{state.tools.length ? 'Collect evidence before replacing equipment.' : 'Tools unlock when the phase needs them.'}</small>
    </div>
    <div className="console-panel">
      <nav>{(['terminal', 'timeline', 'history', 'inspector'] as const).map((tab) => <button key={tab} className={state.bottomTab === tab ? 'active' : ''} onClick={action('star-bottom-tab', tab)} type="button">{tab === 'history' ? 'Event history' : tab === 'inspector' ? 'Packet inspector' : tab === 'timeline' ? 'Packet timeline' : 'Terminal'}</button>)}</nav>
      <pre>{state.bottomContent}</pre>
    </div>
    <button className="collapse-bottom" onClick={action('star-bottom-collapse')} title="Collapse panel" type="button">{state.bottomCollapsed ? <ChevronUp /> : <ChevronDown />}</button>
  </section>
);

const Introduction = () => (
  <div className="ui-modal-backdrop"><section className="ui-modal"><p className="eyebrow">Learn · Star topology</p><h2>The central connection</h2><p>Every computer connects to one central switch. The switch forwards local frames to the correct port.</p><p className="secondary">Build the star, prove communication, diagnose a switch outage, and restore service.</p><button onClick={action('star-begin')} type="button">Begin construction</button></section></div>
);

const StarLab = ({ state }: { state: StarUiState }) => state.view === 'mode' ? <ModeMenu /> : <>
  <StarTopBar state={state} />
  <Rack state={state} />
  <Inspector state={state} />
  <BottomPanel state={state} />
  {state.modal === 'introduction' && <Introduction />}
</>;

const sandboxIconKind = (device: SandboxUiState['devices'][number]) => {
  if (device.category === 'endpoints') return 'endpoint';
  if (device.category === 'security' || /firewall|ips|vpn/i.test(device.name)) return 'security';
  if (device.category === 'servers') return 'server';
  if (device.category === 'infrastructure') return 'infrastructure';
  return 'network';
};

const SandboxTopBar = ({ state }: { state: SandboxUiState }) => (
  <header className="sandbox-topbar">
    <div className="sandbox-brand">
      <button onClick={action('sandbox-exit')} title="Back to labs" type="button"><ArrowLeft size={17} /></button>
      <div><small>Free-build laboratory</small><h1>Network Sandbox</h1><p>Build, configure, test, and break any topology.</p></div>
    </div>
    <div className="sandbox-stats"><span><strong>{state.deviceCount}</strong> devices</span><span><strong>{state.linkCount}</strong> links</span></div>
    <div className="lab-toolbar">
      <IconButton label="Pause" icon={<Pause size={16} />} type="sandbox-pause" />
      <button className="speed-button" onClick={action('sandbox-speed')} title="Simulation speed" type="button"><Gauge size={16} /><span>{state.speed}x</span></button>
      <IconButton label="Save" icon={<Save size={16} />} type="sandbox-save" />
      <IconButton label="Load" icon={<FolderOpen size={16} />} type="sandbox-load" />
      <IconButton label="Reset" icon={<RefreshCcw size={16} />} type="sandbox-reset" danger />
    </div>
  </header>
);

const SandboxRack = ({ state }: { state: SandboxUiState }) => {
  const [query, setQuery] = useState('');
  const visible = state.devices.filter((device) => `${device.name} ${device.description}`.toLowerCase().includes(query.toLowerCase()));
  const place = (deviceId: string, event?: DragEvent<HTMLButtonElement>) => {
    dispatchNetworkUiAction(event
      ? { type: 'sandbox-place', value: deviceId, x: event.clientX, y: event.clientY }
      : { type: 'sandbox-place', value: deviceId });
  };
  return <aside className="sandbox-rack ui-panel">
    <div className="panel-heading"><span>Device library</span><span>{visible.length}</span></div>
    <label className="rack-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search devices" /></label>
    <nav className="rack-tabs">{state.categories.map((category) => <button className={state.category === category.id ? 'active' : ''} key={category.id} onClick={action('sandbox-category', category.id)} type="button">{category.label}</button>)}</nav>
    <div className="sandbox-device-grid">{visible.map((device) => <button
      className="sandbox-device-card" draggable key={device.id} onClick={() => place(device.id)}
      onDragStart={(event) => { event.dataTransfer.effectAllowed = 'copy'; event.dataTransfer.setData('text/plain', device.id); }}
      onDragEnd={(event) => place(device.id, event)} type="button"
    >
      <DeviceIcon kind={sandboxIconKind(device)} />
      <span><strong>{device.name}</strong><small>{device.ports} ports / ${device.cost}</small></span>
    </button>)}</div>
    <footer><span>{state.deviceCount} devices</span><span>{state.linkCount} links</span></footer>
  </aside>;
};

const SandboxConfiguration = ({ state }: { state: SandboxUiState }) => {
  const selected = state.selected;
  const [form, setForm] = useState({ ipAddress: '', subnetMask: '255.255.255.0', defaultGateway: '', vlan: 10, interfaceEnabled: true });
  useEffect(() => {
    if (selected) setForm({ ipAddress: selected.ipAddress, subnetMask: selected.subnetMask, defaultGateway: selected.defaultGateway, vlan: selected.vlan, interfaceEnabled: selected.interfaceEnabled });
  }, [selected?.id, selected?.ipAddress, selected?.subnetMask, selected?.defaultGateway, selected?.vlan, selected?.interfaceEnabled]);
  if (!selected) return <div className="inspector-empty"><DeviceIcon kind="network" status="warning" /><h2>No device selected</h2><p>Select a device on the canvas to configure its interfaces and policy.</p></div>;
  const apply = () => dispatchNetworkUiAction({ type: 'sandbox-apply-config', value: JSON.stringify(form) });
  return <div className="sandbox-config">
    <div className="selected-device-heading"><DeviceIcon kind={selected.kind === 'server' ? 'server' : selected.capabilities.filtering ? 'security' : selected.capabilities.endpoint ? 'endpoint' : 'network'} status={selected.status === 'online' ? 'online' : selected.status === 'offline' ? 'offline' : 'warning'} /><span><strong>{selected.name}</strong><small>{selected.kind}</small></span><b className={`status ${selected.status}`}>{selected.status}</b></div>
    <div className="source-target"><button className={selected.source ? 'active' : ''} onClick={action('sandbox-source')} type="button">Source</button><button className={selected.target ? 'active' : ''} onClick={action('sandbox-target')} type="button">Target</button></div>
    <fieldset><legend>Network</legend>
      <label>IP address<input className="mono" value={form.ipAddress} onChange={(event) => setForm({ ...form, ipAddress: event.target.value })} /></label>
      <label>Subnet mask<select className="mono" value={form.subnetMask} onChange={(event) => setForm({ ...form, subnetMask: event.target.value })}><option>255.255.255.0</option><option>255.255.0.0</option><option>255.255.255.128</option></select></label>
      <label>Default gateway<input className="mono" value={form.defaultGateway} onChange={(event) => setForm({ ...form, defaultGateway: event.target.value })} placeholder="None" /></label>
      <label>Access VLAN<select value={form.vlan} onChange={(event) => setForm({ ...form, vlan: Number(event.target.value) })}>{[10, 20, 30, 99].map((vlan) => <option key={vlan}>{vlan}</option>)}</select></label>
      <label className="toggle-field"><input checked={form.interfaceEnabled} onChange={(event) => setForm({ ...form, interfaceEnabled: event.target.checked })} type="checkbox" /> Interface enabled</label>
    </fieldset>
    <div className="form-actions"><button onClick={apply} type="button">Apply changes</button><button onClick={action('sandbox-config-reset')} type="button">Reset</button></div>
    <div className="config-actions">
      {selected.capabilities.routing && <button onClick={action('sandbox-route')} type="button">{selected.hasRoutes ? 'Clear route' : 'Add default route'}</button>}
      {selected.capabilities.filtering && <><button onClick={action('sandbox-firewall-default')} type="button">Default {selected.firewallDefault}</button><button onClick={action('sandbox-firewall-rules')} type="button">Install rules ({selected.firewallRuleCount})</button></>}
      {selected.capabilities.endpoint && <button onClick={action('sandbox-services')} type="button">Services: {selected.services.join(', ') || 'none'}</button>}
      {selected.capabilities.monitoring && <button onClick={action('sandbox-monitoring')} type="button">Monitoring {selected.monitoringEnabled ? 'on' : 'off'}</button>}
    </div>
    <button className="delete-device" onClick={action('sandbox-delete')} type="button"><Trash2 size={15} /> Delete device</button>
  </div>;
};

const failureActions = [['Disconnect cable', 'cable'], ['Disable port', 'port'], ['Power off device', 'power'], ['Overheat switch', 'overheat'], ['Fail router', 'router'], ['Packet loss', 'loss'], ['Add latency', 'latency'], ['Routing loop', 'loop'], ['Duplicate IP', 'duplicate'], ['DNS failure', 'dns']];
const attackActions = [['Port scan', 'scan'], ['Brute-force login', 'brute'], ['DDoS', 'ddos'], ['Malware beacon', 'beacon'], ['Database access', 'database'], ['Data exfiltration', 'exfil'], ['Ransomware', 'ransomware']];

const SandboxScenarios = ({ state }: { state: SandboxUiState }) => {
  const actions = state.scenarioTab === 'failures' ? failureActions : attackActions;
  return <div className="scenario-panel"><h2>Scenario controls</h2><p>Inject an event into the live topology, then inspect the result.</p><nav><button className={state.scenarioTab === 'failures' ? 'active' : ''} onClick={action('sandbox-scenario-tab', 'failures')} type="button">Failures</button><button className={state.scenarioTab === 'attacks' ? 'active danger' : ''} onClick={action('sandbox-scenario-tab', 'attacks')} type="button">Attacks</button></nav><div>{actions.map(([label, value]) => <button key={value} onClick={action(state.scenarioTab === 'failures' ? 'sandbox-failure' : 'sandbox-attack', value)} type="button">{label}</button>)}</div><button className="restore-all" onClick={action('sandbox-restore')} type="button">Restore all</button></div>;
};

const SandboxInspector = ({ state }: { state: SandboxUiState }) => <aside className="sandbox-inspector ui-panel"><nav className="inspector-tabs"><button className={state.rightTab === 'configure' ? 'active' : ''} onClick={action('sandbox-right-tab', 'configure')} type="button">Configure</button><button className={state.rightTab === 'scenarios' ? 'active' : ''} onClick={action('sandbox-right-tab', 'scenarios')} type="button">Scenarios</button></nav>{state.rightTab === 'configure' ? <SandboxConfiguration state={state} /> : <SandboxScenarios state={state} />}</aside>;

const SandboxBottom = ({ state }: { state: SandboxUiState }) => <section className="sandbox-bottom ui-panel"><div className="packet-tools"><div className="panel-heading"><span>Packet tools</span></div><div><button onClick={action('sandbox-ping')} type="button">Ping</button><button onClick={action('sandbox-trace')} type="button">Trace</button><button onClick={action('sandbox-tcp')} type="button">TCP 443</button><button onClick={action('sandbox-udp')} type="button">UDP 53</button></div><button onClick={action('sandbox-inspect')} type="button">Inspect last packet</button></div><div className="sandbox-console"><h2>Terminal / event history</h2><pre>{state.logs.slice(0, 7).join('\n') || 'No events yet.'}</pre></div><div className="sandbox-packet"><h2>Packet inspector</h2><pre>{state.packetSummary}</pre></div></section>;

const Sandbox = ({ state }: { state: SandboxUiState }) => <main className="sandbox-ui"><SandboxTopBar state={state} /><SandboxRack state={state} /><SandboxInspector state={state} /><SandboxBottom state={state} />{state.deviceCount === 0 && <div className="sandbox-empty-state"><DeviceIcon kind="network" /><h2>Build your network</h2><p>Choose a device from the library, then connect its available ports.</p></div>}</main>;

export const NetworkUi = () => {
  const state = useSyncExternalStore(subscribeNetworkUi, getNetworkUiState);
  if (state.screen === 'none') return null;
  if (state.screen === 'campaign') return <Campaign state={state} />;
  if (state.screen === 'sandbox') return <Sandbox state={state} />;
  return <StarLab state={state} />;
};
