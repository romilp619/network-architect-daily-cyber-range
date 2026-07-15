import { AUTO, Game, Scene } from 'phaser';
import * as Phaser from 'phaser';
import '@fontsource-variable/inter';
import '@fontsource/space-grotesk/600.css';
import type { DailyStateResponse, ScoreResponse } from '../shared/api';
import { mountNetworkUi } from './ui/mountNetworkUi.tsx';
import { StarTopologyLab } from './simulator/StarTopologyLab.ts';
import { CampaignBrowser } from './simulator/CampaignBrowser.ts';
import { NetworkConceptLab } from './simulator/NetworkConceptLab.ts';
import { NetworkSandbox } from './simulator/NetworkSandbox.ts';
import { SecurityPolicyLab } from './simulator/SecurityPolicyLab.ts';

type Phase = 'menu' | 'howto' | 'build' | 'configure' | 'simulate' | 'defend' | 'result';
type DeviceType =
  | 'firewall'
  | 'router'
  | 'switch'
  | 'dns'
  | 'ids'
  | 'vpn'
  | 'proxy'
  | 'cdn'
  | 'cloud'
  | 'accessPoint'
  | 'dhcp'
  | 'monitor'
  | 'backup';
type Difficulty = 'easy' | 'medium' | 'hard';
type NetworkArchitectInitData = { difficulty?: Difficulty; missionIndex?: number };
type StarLabResult = {
  completed: boolean;
  bestScore: number;
  security: number;
  availability: number;
  cost: number;
  stars: number;
};
type DefenseAction = 'allow' | 'block' | 'rate' | 'isolate';
type PacketKind = 'trusted' | 'brute' | 'ddos' | 'lateral';

type DeviceSlot = {
  id: number;
  type: DeviceType;
  x: number;
  y: number;
};

type ThreatPacket = {
  kind: PacketKind;
  action: DefenseAction;
  label: string;
  detail: string;
  color: number;
  progress: number;
  speed: number;
  resolved: boolean;
  body: Phaser.GameObjects.Container;
};

type PacketTemplate = Omit<ThreatPacket, 'progress' | 'speed' | 'resolved' | 'body'>;

type ConfigChallenge = {
  title: string;
  prompt: string;
  choices: string[];
  correct: number;
  success: string;
  error: string;
};

type MissionConfig = {
  difficulty: Difficulty;
  title: string;
  concept: string;
  summary: string;
  objective: string;
  devices: DeviceType[];
  configs: ConfigChallenge[];
  packets: PacketTemplate[];
  sequence: PacketKind[];
  duration: number;
  spawnDelay: number;
  modifier: string;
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

const MISSIONS: Record<Difficulty, MissionConfig> = {
  easy: {
    difficulty: 'easy',
    title: 'Firewall Under Siege',
    concept: 'Firewall · IPv4 · VLAN',
    summary: 'Build a secure office perimeter and stop obvious hostile traffic.',
    objective: 'Place 3 devices, configure the perimeter, and protect both servers.',
    devices: ['firewall', 'router', 'switch'],
    duration: 45,
    spawnDelay: 2.6,
    modifier: 'Threat signatures are visible before they reach the firewall.',
    configs: [
      {
        title: 'Firewall policy', prompt: 'Inspect traffic and block known threats.',
        choices: ['Open traffic', 'Threat-aware', 'Trusted only'], correct: 1,
        success: 'Firewall will inspect traffic before forwarding.',
        error: 'That policy would expose or over-restrict the network.',
      },
      {
        title: 'Router subnet', prompt: 'Assign the protected office a /24 private network.',
        choices: ['10.20.10.0 /24', '10.20.0.0 /16', '0.0.0.0 /0'], correct: 0,
        success: '254 host addresses reserved for the office subnet.',
        error: 'Use the requested private /24 boundary.',
      },
      {
        title: 'Switch segmentation', prompt: 'Separate users from protected servers.',
        choices: ['Flat network', 'VLAN 10 + VLAN 20', 'Guest only'], correct: 1,
        success: 'User and server broadcast domains are isolated.',
        error: 'The server tier still needs its own security boundary.',
      },
    ],
    packets: [
      { kind: 'trusted', action: 'allow', label: 'HTTPS', detail: 'Trusted client · TCP 443', color: COLORS.green },
      { kind: 'brute', action: 'block', label: 'SSH', detail: 'Login burst · TCP 22', color: COLORS.red },
      { kind: 'ddos', action: 'rate', label: 'FLOOD', detail: 'Traffic spike · 900 req/s', color: COLORS.orange },
      { kind: 'lateral', action: 'isolate', label: 'EAST-WEST', detail: 'Cross-VLAN movement', color: COLORS.purple },
    ],
    sequence: ['trusted', 'brute', 'trusted', 'ddos', 'brute', 'lateral', 'trusted', 'ddos', 'brute', 'trusted'],
  },
  medium: {
    difficulty: 'medium',
    title: 'DNS Poison Control',
    concept: 'DNSSEC · Resolver · IDS',
    summary: 'Deploy a protected resolver and separate legitimate answers from poison.',
    objective: 'Build a DNS defense chain, validate signatures, and contain poisoned replies.',
    devices: ['router', 'firewall', 'dns', 'ids'],
    duration: 55,
    spawnDelay: 2.15,
    modifier: 'Poisoned answers briefly mimic trusted DNS traffic.',
    configs: [
      {
        title: 'Resolver exposure', prompt: 'Limit recursion to internal clients.',
        choices: ['Open recursion', 'Internal recursive', 'Forward all'], correct: 1,
        success: 'Public amplification paths are closed.',
        error: 'This resolver could be abused from the public internet.',
      },
      {
        title: 'DNSSEC validation', prompt: 'Verify signed DNS answers before caching.',
        choices: ['Log signatures', 'Disable DNSSEC', 'Validate signatures'], correct: 2,
        success: 'Forged records will fail validation.',
        error: 'Logging alone does not reject a forged answer.',
      },
      {
        title: 'Response protection', prompt: 'Contain floods and known malicious domains.',
        choices: ['Rate limit + sinkhole', 'Cache bypass', 'Allow any response'], correct: 0,
        success: 'Abuse is throttled and poison is redirected.',
        error: 'The resolver still needs an active response policy.',
      },
    ],
    packets: [
      { kind: 'trusted', action: 'allow', label: 'A RECORD', detail: 'Signed answer · DNSSEC valid', color: COLORS.green },
      { kind: 'brute', action: 'block', label: 'POISON', detail: 'Forged answer · bad signature', color: COLORS.red },
      { kind: 'ddos', action: 'rate', label: 'AMP x50', detail: 'Amplification query burst', color: COLORS.orange },
      { kind: 'lateral', action: 'isolate', label: 'ROGUE DNS', detail: 'Unknown internal resolver', color: COLORS.purple },
    ],
    sequence: ['trusted', 'brute', 'ddos', 'trusted', 'lateral', 'brute', 'trusted', 'ddos', 'brute', 'lateral', 'trusted', 'brute'],
  },
  hard: {
    difficulty: 'hard',
    title: 'Zero Trust Cloud Pivot',
    concept: 'VPN · IDS · Microsegmentation',
    summary: 'Build an identity-aware path and contain attacks moving between workloads.',
    objective: 'Deploy 5 controls, enforce least privilege, and stop cloud lateral movement.',
    devices: ['vpn', 'firewall', 'router', 'ids', 'switch'],
    duration: 65,
    spawnDelay: 1.75,
    modifier: 'Threats move faster and integrity damage is increased.',
    configs: [
      {
        title: 'Remote identity', prompt: 'Require device and user proof for the tunnel.',
        choices: ['Shared password', 'mTLS + identity', 'Anonymous VPN'], correct: 1,
        success: 'The tunnel now binds identity to a managed device.',
        error: 'A password alone does not establish device trust.',
      },
      {
        title: 'Access policy', prompt: 'Apply least privilege at the perimeter.',
        choices: ['Default allow', 'Admin network', 'Default deny'], correct: 2,
        success: 'Only explicitly permitted services can cross the boundary.',
        error: 'Zero Trust requires explicit access, not network location.',
      },
      {
        title: 'Workload isolation', prompt: 'Stop a compromised service from moving laterally.',
        choices: ['Flat VPC', 'Per-app segments', 'One public subnet'], correct: 1,
        success: 'Each workload now has an isolated policy boundary.',
        error: 'The workloads still share too much implicit trust.',
      },
    ],
    packets: [
      { kind: 'trusted', action: 'allow', label: 'mTLS', detail: 'Managed device · valid identity', color: COLORS.green },
      { kind: 'brute', action: 'block', label: 'REPLAY', detail: 'Stolen token · reused session', color: COLORS.red },
      { kind: 'ddos', action: 'rate', label: 'BOT SURGE', detail: 'Distributed API traffic', color: COLORS.orange },
      { kind: 'lateral', action: 'isolate', label: 'PIVOT', detail: 'Workload crossing policy boundary', color: COLORS.purple },
    ],
    sequence: ['brute', 'trusted', 'ddos', 'lateral', 'brute', 'trusted', 'lateral', 'ddos', 'brute', 'lateral', 'trusted', 'ddos', 'brute', 'lateral'],
  },
};

type CampaignSpec = {
  difficulty: Difficulty;
  title: string;
  concept: string;
  devices: DeviceType[];
  decision: PracticalDecision;
  traffic: [trusted: string, blocked: string, rateLimited: string, isolated: string];
};

type PracticalDecision = [prompt: string, correct: string, wrongA: string, wrongB: string, success?: string];

const PRACTICAL_DECISIONS: Record<string, [PracticalDecision, PracticalDecision]> = {
  'Topology Workshop': [
    ['A core link fails. What should keep users online?', 'Redundant routed path', 'One shared uplink', 'Manual cable swap', 'Traffic reconverges over the surviving path.'],
    ['How do you prove the topology is resilient?', 'Disable one link and test reachability', 'Read the diagram only', 'Wait for an outage', 'The controlled failover test confirms there is no single path dependency.'],
  ],
  'OSI Packet Journey': [
    ['Where should an IP routing decision occur?', 'Layer 3 network', 'Layer 1 physical', 'Layer 7 application', 'The router now evaluates the packet network address at Layer 3.'],
    ['What proves HTTPS reached the service correctly?', 'Capture frame, IP, TCP, and TLS', 'Check cable color', 'Inspect only the browser icon', 'The capture verifies encapsulation across the relevant OSI layers.'],
  ],
  'Device Function Lab': [
    ['Which device forwards traffic between IP networks?', 'Router', 'Layer 2 switch', 'DNS resolver', 'The router now provides the correct default-gateway function.'],
    ['How should local switching be verified?', 'Confirm learned MAC addresses', 'Change every IP', 'Disable the uplink', 'The switch forwarding table confirms local Layer 2 learning.'],
  ],
  'Proxy Gateway': [
    ['How should the origin accept web traffic?', 'Only from the reverse proxy', 'Directly from the internet', 'From every subnet', 'The origin is reachable only through the controlled proxy path.'],
    ['What validates the proxy deployment?', 'Health check plus trusted client-IP header', 'A public origin scan', 'Disable access logs', 'Health and forwarding evidence confirm the proxy is operating correctly.'],
  ],
  'CDN Edge Build': [
    ['How should changed content be released quickly?', 'Version assets and purge stale cache', 'Disable caching forever', 'Edit random edge nodes', 'Versioning and invalidation prevent stale content from persisting.'],
    ['What proves users are served from an edge?', 'Inspect cache-hit and age headers', 'Ping the origin once', 'Hide response headers', 'Cache telemetry confirms the object was served from the edge.'],
  ],
  'Cloud Connectivity': [
    ['Which routes belong in the hybrid connection?', 'Required private prefixes only', 'The entire public internet', 'No cloud prefixes', 'Only approved private networks cross the hybrid link.'],
    ['How should failover be tested?', 'Withdraw the primary route and verify backup', 'Reboot every workload', 'Assume the tunnel is redundant', 'A controlled route withdrawal proves hybrid connectivity can recover.'],
  ],
  'VPC Boundary': [
    ['How should the private workload receive inbound traffic?', 'Through the public load balancer only', 'With its own public IP', 'From any security group', 'The workload remains private behind the approved ingress tier.'],
    ['What evidence shows blocked VPC traffic?', 'Flow logs with reject records', 'A topology screenshot', 'Disabled logging', 'VPC flow logs provide direct allow and reject evidence.'],
  ],
  'Ports and Protocols': [
    ['Which service exposure is appropriate for the public app?', 'TCP 443 to the proxy', 'TCP 23 to every host', 'All TCP and UDP ports', 'Only the required HTTPS service is exposed.'],
    ['How do you confirm the service is actually listening?', 'Check the socket then connect to 443', 'Open more firewall rules', 'Inspect the hostname only', 'Socket and connection checks verify both service and path.'],
  ],
  'Media and Transceivers': [
    ['Which medium suits a long high-speed campus uplink?', 'Single-mode fiber with matching optics', 'Long unshielded patch cable', 'Mismatched multimode optics', 'The fiber and transceivers now match distance and speed requirements.'],
    ['What should be checked after installation?', 'Optical power and interface errors', 'Only the connector color', 'Disable error counters', 'Light levels and error counters validate physical link quality.'],
  ],
  'IPv4 Addressing': [
    ['Where must a host default gateway be located?', 'Inside the host subnet', 'On an unrelated network', 'At 0.0.0.0', 'The host can now reach its local router directly.'],
    ['What verifies local IPv4 operation first?', 'Ping gateway and inspect ARP', 'Trace the public internet first', 'Change the subnet mask', 'Gateway reachability and ARP prove the local IPv4 path.'],
  ],
  'Subnet Mask Lab': [
    ['How many usable hosts does a /26 normally provide?', '62 usable hosts', '126 usable hosts', '2 usable hosts', 'The /26 host capacity matches four equal subnets from a /24.'],
    ['Which /26 network follows 192.168.1.0/26?', '192.168.1.64/26', '192.168.1.32/26', '192.168.2.0/26', 'The next subnet begins at the correct 64-address boundary.'],
  ],
  'Modern Network Environment': [
    ['How should branch access to SaaS be controlled?', 'Identity-aware policy at the edge', 'One shared VPN account', 'Trust every branch device', 'Identity and device posture now control SaaS access.'],
    ['How do you validate SD-WAN resilience?', 'Fail one circuit and measure application path', 'Check link lights only', 'Disable path monitoring', 'The failover test confirms policy and application continuity.'],
  ],
  'IPv6 Dual Stack': [
    ['What prefix length is standard for an IPv6 LAN?', '/64', '/128 for every LAN', '/32', 'The LAN supports normal IPv6 neighbor discovery and SLAAC.'],
    ['How do you block a rogue router advertisement?', 'RA Guard on access ports', 'Disable IPv6 filtering', 'Trust every advertisement', 'Access switches now reject unauthorized router advertisements.'],
  ],
  'VLAN Segmentation': [
    ['What carries multiple VLANs between switches?', '802.1Q tagged trunk', 'One untagged access port', 'A DNS record', 'The trunk now preserves each VLAN identifier between switches.'],
    ['How should segmentation be verified?', 'Test allowed and denied inter-VLAN flows', 'Ping one host in one VLAN', 'Remove ACL logging', 'Positive and negative tests prove the VLAN policy boundary.'],
  ],
  'Dynamic Routing': [
    ['How should the preferred OSPF path be selected?', 'Deliberate interface cost', 'Random static routes', 'Hostname order', 'OSPF metrics now express the intended preferred path.'],
    ['What is the practical convergence test?', 'Remove one routed link and watch routes recover', 'Restart every router', 'Clear logs first', 'The route table reconverges through the available alternate link.'],
  ],
  'Wireless Defense': [
    ['How should employee Wi-Fi authenticate users?', 'WPA3-Enterprise with individual identity', 'One shared open password', 'WEP', 'Users now authenticate individually with modern encryption.'],
    ['How do you validate radio design?', 'Survey coverage, interference, and channel use', 'Maximize every AP power', 'Use one channel everywhere', 'The survey confirms usable coverage without avoidable interference.'],
  ],
  'Physical Installation': [
    ['What protects the network closet from power loss?', 'Sized UPS with monitored runtime', 'An extension cord', 'No shutdown plan', 'The UPS provides measured runtime for controlled recovery.'],
    ['What closes the installation test?', 'Certify cables and record port labels', 'Hide cable routes', 'Ignore bend radius', 'Certification and labeling create maintainable physical evidence.'],
  ],
  'Change Control': [
    ['What must exist before the firewall change?', 'Approved plan, owner, backup, rollback', 'Only a command list', 'An undocumented admin session', 'The production change now has ownership and a recovery path.'],
    ['When is the change complete?', 'After validation and documented outcome', 'Immediately after saving', 'After deleting old logs', 'Post-change validation confirms the intended result.'],
  ],
  'Network Monitoring': [
    ['What data best exposes a sudden traffic pattern change?', 'NetFlow plus a normal baseline', 'Device names only', 'A monthly screenshot', 'Flow telemetry can now be compared with expected behavior.'],
    ['How should an alert be investigated?', 'Correlate flow, logs, and device health', 'Trust one alert field', 'Disable noisy sources', 'Correlated evidence identifies whether the alert is real and where it began.'],
  ],
  'Disaster Recovery': [
    ['What determines required backup frequency?', 'Recovery point objective', 'Rack size', 'Router model', 'The backup schedule now matches acceptable data loss.'],
    ['What proves the recovery plan works?', 'Timed restore into an isolated environment', 'A successful backup message', 'A written plan only', 'The restore test supplies measured recovery evidence.'],
  ],
  'DHCP Resilience': [
    ['Which exchange provides a normal DHCP lease?', 'Discover, Offer, Request, Acknowledge', 'Query, Reply, Route, Close', 'SYN, SYN-ACK, ACK', 'The lease follows the correct DORA exchange.'],
    ['How should rogue DHCP offers be blocked?', 'DHCP snooping with trusted uplinks', 'Trust every access port', 'Disable lease logs', 'The switch now accepts server offers only on trusted ports.'],
  ],
  'DNS Poison Control': [
    ['What makes a signed DNS answer trustworthy?', 'A valid DNSSEC chain to a trust anchor', 'A fast response time', 'A matching TTL only', 'The resolver can cryptographically validate the answer.'],
    ['How should validation be tested?', 'Query signed and deliberately broken test zones', 'Clear the cache only', 'Disable DNSSEC temporarily', 'Positive and negative DNSSEC tests prove forged data is rejected.'],
  ],
  'VPN Connection Lab': [
    ['What must not overlap across a site VPN?', 'Protected network prefixes', 'Device hostnames', 'Log timestamps', 'Unique protected prefixes can now route correctly through the tunnel.'],
    ['What proves IPsec is carrying traffic?', 'Active SAs plus increasing encrypt counters', 'A green button only', 'A public ping outside the tunnel', 'Security associations and counters confirm encrypted data flow.'],
  ],
  'STP Loop Breaker': [
    ['How is the preferred STP root selected?', 'Lowest intentional bridge priority', 'Highest MAC by accident', 'Newest access switch', 'The designed distribution switch becomes the stable root bridge.'],
    ['How do you test redundant Layer 2 recovery?', 'Fail the forwarding uplink and observe unblock', 'Disable STP', 'Connect another unmanaged loop', 'The alternate port transitions safely without a broadcast loop.'],
  ],
  'Security Control Stack': [
    ['What should the internal security policy assume?', 'Default deny with explicit trust', 'Everything internal is safe', 'The perimeter is enough', 'Every crossing now requires an explicit policy decision.'],
    ['How is the control stack verified?', 'Test allowed service and blocked lateral path', 'Run only an external ping', 'Turn off inspection', 'Both successful and denied traffic prove layered enforcement.'],
  ],
  'Attack Response Range': [
    ['What is the first network response to a DDoS surge?', 'Rate control and upstream scrubbing', 'Expose more origin ports', 'Disable telemetry', 'Excess traffic is constrained before it exhausts the service.'],
    ['How should attack readiness be measured?', 'Run safe simulations and review detections', 'Wait for a real incident', 'Count firewall devices', 'Controlled exercises validate detection and response timing.'],
  ],
  'Defense in Depth': [
    ['Which combination limits a compromised workload?', 'Segmentation, inspection, identity, recovery', 'One perimeter firewall', 'A larger public subnet', 'Independent controls now limit both entry and lateral movement.'],
    ['What demonstrates layered resilience?', 'Bypass one control and verify another contains it', 'Assume every control works', 'Disable audit records', 'The test proves a single control failure does not expose the service.'],
  ],
  'Performance Clinic': [
    ['Which measurements describe real-time call quality?', 'Latency, jitter, loss, and queueing', 'Hostname length', 'DNS TTL only', 'The measurements isolate the factors that affect real-time traffic.'],
    ['How should a bottleneck fix be proven?', 'Compare the same test before and after', 'Change several variables at once', 'Use one successful packet', 'Controlled before-and-after evidence confirms the performance change.'],
  ],
  'Tools and Commands': [
    ['What is the safest diagnostic sequence?', 'Reachability, path, socket, then capture', 'Blindly restart everything', 'Scan unrelated networks', 'The sequence narrows the fault with minimal disruption.'],
    ['When is packet capture appropriate?', 'After defining the interface and symptom', 'On every interface forever', 'Before checking basic reachability', 'A scoped capture produces useful evidence without unnecessary collection.'],
  ],
  'Troubleshooting Method': [
    ['What follows establishing the problem scope?', 'Form and test one likely cause', 'Change many settings', 'Declare hardware failure', 'A controlled hypothesis keeps the investigation measurable.'],
    ['What must happen after the fix?', 'Verify service, monitor, and document', 'Close immediately', 'Remove the baseline', 'Validation and documentation prevent an unproven or repeated fix.'],
  ],
};

const makeConfigChallenge = (title: string, decision: PracticalDecision, seed: number): ConfigChallenge => {
  const correctPosition = seed % 3;
  const choices = [decision[2], decision[3]];
  choices.splice(correctPosition, 0, decision[1]);
  return {
    title,
    prompt: decision[0],
    choices,
    correct: correctPosition,
    success: decision[4] ?? `${decision[1]} applied successfully.`,
    error: 'That choice does not satisfy the operational requirement. Try the evidence-based option.',
  };
};

const makeCampaignMission = (spec: CampaignSpec): MissionConfig => {
  const timing = spec.difficulty === 'easy'
    ? { duration: 48, spawnDelay: 2.6 }
    : spec.difficulty === 'medium'
      ? { duration: 58, spawnDelay: 2.15 }
      : { duration: 68, spawnDelay: 1.75 };
  const baseSequence: PacketKind[] = spec.difficulty === 'easy'
    ? ['trusted', 'brute', 'trusted', 'ddos', 'brute', 'lateral', 'trusted', 'ddos', 'brute', 'trusted']
    : spec.difficulty === 'medium'
      ? ['trusted', 'brute', 'ddos', 'trusted', 'lateral', 'brute', 'trusted', 'ddos', 'brute', 'lateral', 'trusted', 'brute']
      : ['brute', 'trusted', 'ddos', 'lateral', 'brute', 'trusted', 'lateral', 'ddos', 'brute', 'lateral', 'trusted', 'ddos', 'brute', 'lateral'];
  const practical = PRACTICAL_DECISIONS[spec.title] ?? [
    ['How should the design be deployed safely?', 'Use least privilege and staged validation', 'Open every path', 'Skip the test plan'],
    ['What proves the design works?', 'Test success and failure cases', 'Assume success', 'Disable monitoring'],
  ];
  const challengeSeed = spec.title.split('').reduce((sum, character) => sum + character.charCodeAt(0), 0);
  return {
    difficulty: spec.difficulty,
    title: spec.title,
    concept: spec.concept,
    summary: spec.decision[0],
    objective: `Place ${spec.devices.length} controls, configure ${spec.concept}, and keep trusted traffic online.`,
    devices: spec.devices,
    duration: timing.duration,
    spawnDelay: timing.spawnDelay,
    modifier: `Field test: ${practical[1][0]}`,
    configs: [
      makeConfigChallenge(spec.concept, spec.decision, challengeSeed),
      makeConfigChallenge('Practical deployment', practical[0], challengeSeed + 1),
      makeConfigChallenge('Verification evidence', practical[1], challengeSeed + 2),
    ],
    packets: [
      { kind: 'trusted', action: 'allow', label: spec.traffic[0], detail: `${spec.traffic[0]} · expected traffic`, color: COLORS.green },
      { kind: 'brute', action: 'block', label: spec.traffic[1], detail: `${spec.traffic[1]} · policy violation`, color: COLORS.red },
      { kind: 'ddos', action: 'rate', label: spec.traffic[2], detail: `${spec.traffic[2]} · abnormal volume`, color: COLORS.orange },
      { kind: 'lateral', action: 'isolate', label: spec.traffic[3], detail: `${spec.traffic[3]} · trust-boundary crossing`, color: COLORS.purple },
    ],
    sequence: baseSequence,
  };
};

const CAMPAIGN_SPECS: CampaignSpec[] = [
  { difficulty: 'easy', title: 'Topology Workshop', concept: 'Network Topologies', devices: ['router', 'switch', 'switch', 'router'], decision: ['Build a resilient hybrid topology.', 'Mesh core + star access', 'Single bus', 'Unconnected ring'], traffic: ['USER', 'ROGUE HOST', 'BROADCAST', 'BAD PATH'] },
  { difficulty: 'easy', title: 'OSI Packet Journey', concept: 'OSI Model', devices: ['ids', 'firewall', 'router', 'switch'], decision: ['Inspect traffic at the correct layers.', 'L7 policy + L3 route + L2 frame', 'Physical only', 'Application only'], traffic: ['FRAME', 'BAD HEADER', 'RETRY STORM', 'LAYER HOP'] },
  { difficulty: 'easy', title: 'Device Function Lab', concept: 'Network Devices', devices: ['firewall', 'router', 'switch', 'dns'], decision: ['Assign each device its proper forwarding role.', 'Filter, route, switch, resolve', 'Everything routes', 'Everything broadcasts'], traffic: ['CLIENT', 'MALWARE', 'PORT SCAN', 'ROGUE DEVICE'] },
  { difficulty: 'easy', title: 'Proxy Gateway', concept: 'Proxy Servers', devices: ['proxy', 'firewall', 'router'], decision: ['Protect an internal web service behind a proxy.', 'Reverse proxy + origin isolation', 'Expose origin directly', 'Disable headers'], traffic: ['WEB', 'BAD BOT', 'SCRAPE', 'ORIGIN HIT'] },
  { difficulty: 'easy', title: 'CDN Edge Build', concept: 'Content Delivery Network', devices: ['cdn', 'router', 'firewall', 'cdn'], decision: ['Serve users from healthy edge caches.', 'Nearest healthy edge', 'One distant origin', 'Cache nothing'], traffic: ['CACHE HIT', 'BAD OBJECT', 'MISS STORM', 'ROGUE EDGE'] },
  { difficulty: 'easy', title: 'Cloud Connectivity', concept: 'Virtualization + Cloud', devices: ['vpn', 'router', 'cloud', 'monitor'], decision: ['Connect on-prem systems to cloud workloads securely.', 'Encrypted hybrid link', 'Public admin port', 'Shared flat network'], traffic: ['CLOUD APP', 'BAD IMAGE', 'API SURGE', 'VM ESCAPE'] },
  { difficulty: 'easy', title: 'VPC Boundary', concept: 'Virtual Private Cloud', devices: ['firewall', 'router', 'cloud', 'firewall'], decision: ['Separate public and private VPC tiers.', 'Public ingress + private workload', 'Everything public', 'One open subnet'], traffic: ['APP CALL', 'OPEN SG', 'NAT SURGE', 'VPC PIVOT'] },
  { difficulty: 'easy', title: 'Ports and Protocols', concept: 'Ports + Protocols', devices: ['firewall', 'ids', 'router'], decision: ['Allow only the required application services.', '443 allow + 22 restricted', 'Allow all ports', 'Block all traffic'], traffic: ['HTTPS', 'TELNET', 'SYN FLOOD', 'PORT HOP'] },
  { difficulty: 'easy', title: 'Media and Transceivers', concept: 'Transmission Media', devices: ['switch', 'router', 'switch', 'monitor'], decision: ['Choose the uplink for a long high-speed run.', 'Fiber + matching optic', 'Unshielded long copper', 'Unknown transceiver'], traffic: ['FIBER LINK', 'BAD OPTIC', 'CRC BURST', 'LOOPBACK'] },
  { difficulty: 'easy', title: 'IPv4 Addressing', concept: 'IPv4 Addressing', devices: ['router', 'switch', 'dhcp', 'firewall'], decision: ['Address a 200-host private office.', '10.20.30.0 /24', '10.20.30.0 /30', '0.0.0.0 /0'], traffic: ['PRIVATE IP', 'SPOOFED IP', 'ARP SURGE', 'ROGUE SUBNET'] },

  { difficulty: 'medium', title: 'Subnet Mask Lab', concept: 'Subnet Masks', devices: ['router', 'router', 'switch', 'firewall'], decision: ['Create four equal subnets from a /24.', '/26 per subnet', '/25 per subnet', '/30 per subnet'], traffic: ['SUBNET OK', 'OVERLAP', 'BROADCAST', 'WRONG GATEWAY'] },
  { difficulty: 'medium', title: 'Modern Network Environment', concept: 'Modern Networks', devices: ['cloud', 'proxy', 'firewall', 'vpn', 'monitor'], decision: ['Connect branch, SaaS, and cloud resources.', 'Identity-aware SD-WAN', 'Flat public routing', 'Shared admin account'], traffic: ['SAAS', 'SHADOW IT', 'WAN SURGE', 'UNMANAGED'] },
  { difficulty: 'medium', title: 'IPv6 Dual Stack', concept: 'IPv6 Addressing', devices: ['router', 'firewall', 'router', 'ids'], decision: ['Deploy a routed IPv6 LAN.', 'Global /64 + RA guard', 'NAT-only IPv6', 'Disable filtering'], traffic: ['IPv6', 'ROGUE RA', 'ND FLOOD', 'TUNNEL PIVOT'] },
  { difficulty: 'medium', title: 'VLAN Segmentation', concept: 'VLAN + Switching', devices: ['switch', 'switch', 'router', 'firewall'], decision: ['Separate users, voice, and servers.', 'VLANs + tagged trunk', 'One native VLAN', 'Hub everything'], traffic: ['TAGGED', 'VLAN HOP', 'BROADCAST', 'ROGUE TRUNK'] },
  { difficulty: 'medium', title: 'Dynamic Routing', concept: 'Routing Technologies', devices: ['router', 'router', 'router', 'firewall', 'monitor'], decision: ['Converge routes across three sites.', 'OSPF with route control', 'Three default routes', 'Manual guesswork'], traffic: ['OSPF', 'BAD ROUTE', 'UPDATE STORM', 'ROUTE LEAK'] },
  { difficulty: 'medium', title: 'Wireless Defense', concept: 'Wireless Networks', devices: ['accessPoint', 'accessPoint', 'firewall', 'router', 'ids'], decision: ['Secure staff and guest wireless access.', 'WPA3 + isolated guest', 'Open shared SSID', 'WEP'], traffic: ['WPA3', 'EVIL TWIN', 'DEAUTH', 'ROGUE AP'] },
  { difficulty: 'medium', title: 'Physical Installation', concept: 'Physical Factors', devices: ['monitor', 'switch', 'router', 'backup'], decision: ['Protect a new network closet installation.', 'Power, cooling, labels, locks', 'No cable plan', 'Shared open rack'], traffic: ['UPLINK', 'BAD CABLE', 'CRC SURGE', 'UNLOCKED RACK'] },
  { difficulty: 'medium', title: 'Change Control', concept: 'Processes + Procedures', devices: ['monitor', 'backup', 'firewall', 'router'], decision: ['Deploy a risky firewall change safely.', 'Approval + backup + rollback', 'Direct production edit', 'No owner'], traffic: ['APPROVED', 'BAD CHANGE', 'ALERT SURGE', 'UNOWNED'] },
  { difficulty: 'medium', title: 'Network Monitoring', concept: 'SNMP + NetFlow + Syslog', devices: ['monitor', 'ids', 'router', 'switch'], decision: ['Detect unusual network behavior.', 'Flow + logs + alert baseline', 'Ping only', 'Disable history'], traffic: ['TELEMETRY', 'LOG TAMPER', 'FLOW SURGE', 'BLIND SPOT'] },
  { difficulty: 'medium', title: 'Disaster Recovery', concept: 'RPO + RTO + Failover', devices: ['backup', 'cloud', 'router', 'firewall', 'backup'], decision: ['Meet a one-hour recovery objective.', 'Tested failover + recent backup', 'Single local copy', 'Untested restore'], traffic: ['REPLICA', 'BAD BACKUP', 'RESTORE LOAD', 'FAILED SITE'] },

  { difficulty: 'hard', title: 'DHCP Resilience', concept: 'DHCP', devices: ['dhcp', 'dhcp', 'switch', 'router', 'firewall'], decision: ['Issue addresses while blocking rogue offers.', 'DHCP failover + snooping', 'Open relay everywhere', 'One unmonitored server'], traffic: ['LEASE', 'ROGUE OFFER', 'DISCOVER FLOOD', 'BAD RELAY'] },
  { difficulty: 'hard', title: 'DNS Poison Control', concept: 'DNS + Records', devices: ['router', 'firewall', 'dns', 'dns', 'ids'], decision: ['Validate public answers before caching.', 'DNSSEC + protected resolver', 'Open recursion', 'Trust every response'], traffic: ['SIGNED A', 'POISON', 'AMP x50', 'ROGUE DNS'] },
  { difficulty: 'hard', title: 'VPN Connection Lab', concept: 'VPN + IPsec', devices: ['vpn', 'firewall', 'router', 'vpn', 'ids'], decision: ['Connect two sites with authenticated encryption.', 'IPsec tunnel + strong identity', 'PPTP shared secret', 'Public admin route'], traffic: ['ESP', 'REPLAY', 'HANDSHAKE FLOOD', 'SPLIT PIVOT'] },
  { difficulty: 'hard', title: 'STP Loop Breaker', concept: 'Spanning Tree', devices: ['switch', 'switch', 'switch', 'router', 'monitor'], decision: ['Keep redundant links without a Layer 2 loop.', 'Root bridge + protected edges', 'Disable STP', 'All ports forwarding'], traffic: ['BPDU', 'BAD ROOT', 'BROADCAST', 'LOOP PATH'] },
  { difficulty: 'hard', title: 'Security Control Stack', concept: 'Network Security', devices: ['firewall', 'ids', 'proxy', 'vpn', 'firewall'], decision: ['Build layered access control for critical services.', 'Default deny + inspection + MFA', 'Perimeter only', 'Trust internal traffic'], traffic: ['AUTHORIZED', 'C2', 'SCAN WAVE', 'TRUST PIVOT'] },
  { difficulty: 'hard', title: 'Attack Response Range', concept: 'Types of Attacks', devices: ['ids', 'firewall', 'firewall', 'router', 'monitor'], decision: ['Prepare controls for DDoS, MITM, and malware.', 'Detect + contain + recover', 'One signature', 'Ignore anomalies'], traffic: ['CLEAN', 'MALWARE', 'DDoS', 'MITM'] },
  { difficulty: 'hard', title: 'Defense in Depth', concept: 'Security + Defense', devices: ['firewall', 'ids', 'monitor', 'backup', 'router', 'firewall'], decision: ['Protect a critical service with layered controls.', 'Segment + inspect + recover', 'One firewall', 'No recovery plan'], traffic: ['VALID APP', 'EXPLOIT', 'BOTNET', 'LATERAL'] },
  { difficulty: 'hard', title: 'Performance Clinic', concept: 'Latency + Jitter + Loss', devices: ['monitor', 'router', 'cdn', 'router'], decision: ['Stabilize a real-time application.', 'Measure path + fix bottleneck', 'Add random bandwidth', 'Ignore jitter'], traffic: ['VOICE', 'LOSS', 'QUEUE SURGE', 'ASYMMETRY'] },
  { difficulty: 'hard', title: 'Tools and Commands', concept: 'Network Tools', devices: ['monitor', 'ids', 'router', 'switch'], decision: ['Diagnose an unreachable service safely.', 'Ping + trace + capture', 'Blind port sweep', 'Reboot everything'], traffic: ['PING', 'BAD COMMAND', 'TRACE BURST', 'UNKNOWN PATH'] },
  { difficulty: 'hard', title: 'Troubleshooting Method', concept: 'Troubleshooting', devices: ['monitor', 'router', 'switch', 'backup', 'firewall'], decision: ['Resolve an intermittent outage methodically.', 'Identify, test, verify, document', 'Change many things', 'Skip verification'], traffic: ['BASELINE', 'FAULT', 'RETRY STORM', 'WRONG FIX'] },
];

const CAMPAIGN: Record<Difficulty, MissionConfig[]> = {
  easy: CAMPAIGN_SPECS.filter((mission) => mission.difficulty === 'easy').map(makeCampaignMission),
  medium: CAMPAIGN_SPECS.filter((mission) => mission.difficulty === 'medium').map(makeCampaignMission),
  hard: CAMPAIGN_SPECS.filter((mission) => mission.difficulty === 'hard').map(makeCampaignMission),
};

const DAILY_MODIFIERS = Object.values(MISSIONS).map((mission) => mission.modifier);

class NetworkArchitect extends Scene {
  private phase: Phase = 'menu';
  private difficulty: Difficulty = 'easy';
  private missionIndex = 0;
  private completedLabs = new Set<string>();
  private starLabResult: StarLabResult | undefined;
  private width = 1280;
  private height = 720;
  private mobile = false;
  private dailyState: DailyStateResponse | undefined;
  private placedSlots = new Set<number>();
  private slots: DeviceSlot[] = [];
  private configStep = 0;
  private configComplete = new Set<number>();
  private feedback = '';
  private testComplete = false;
  private score = 0;
  private integrity = 100;
  private combo = 0;
  private bestCombo = 0;
  private timeLeft = 45;
  private spawnClock = 0;
  private packetIndex = 0;
  private packets: ThreatPacket[] = [];
  private resultWon = false;
  private resultReason = '';
  private hudScore?: Phaser.GameObjects.Text;
  private hudIntegrity?: Phaser.GameObjects.Text;
  private hudCombo?: Phaser.GameObjects.Text;
  private hudTime?: Phaser.GameObjects.Text;
  private statusText?: Phaser.GameObjects.Text;
  private actionButtons: Phaser.GameObjects.Container[] = [];
  private networkPath: Phaser.Math.Vector2[] = [];

  constructor() {
    super('NetworkArchitect');
  }

  init(data: NetworkArchitectInitData): void {
    if (data.difficulty) this.difficulty = data.difficulty;
    if (typeof data.missionIndex === 'number') this.missionIndex = Math.max(0, data.missionIndex);
    this.phase = 'menu';
  }

  private get missionList() {
    return CAMPAIGN[this.difficulty];
  }

  private get mission() {
    return this.missionList[this.missionIndex] ?? this.missionList[0] ?? MISSIONS[this.difficulty];
  }

  private cycleMission(delta: number) {
    const count = this.missionList.length;
    if (count === 0) return;
    this.missionIndex = (this.missionIndex + delta + count) % count;
    this.feedback = '';
    this.render();
  }

  private get missionKey() {
    return `${this.difficulty}:${this.missionIndex}`;
  }

  private loadProgress() {
    try {
      const saved = JSON.parse(localStorage.getItem('network-architect-progress') ?? '[]') as unknown;
      if (Array.isArray(saved)) this.completedLabs = new Set(saved.filter((key): key is string => typeof key === 'string'));
    } catch {
      this.completedLabs.clear();
    }
    try {
      const result = JSON.parse(localStorage.getItem('network-architect-star-result') ?? 'null') as unknown;
      if (result && typeof result === 'object') {
        const bestScore = Reflect.get(result, 'bestScore');
        const completed = Reflect.get(result, 'completed');
        const security = Reflect.get(result, 'security');
        const availability = Reflect.get(result, 'availability');
        const cost = Reflect.get(result, 'cost');
        const stars = Reflect.get(result, 'stars');
        if (typeof bestScore === 'number') {
          this.starLabResult = {
            completed: completed === true,
            bestScore,
            security: typeof security === 'number' ? security : 0,
            availability: typeof availability === 'number' ? availability : 0,
            cost: typeof cost === 'number' ? cost : 0,
            stars: typeof stars === 'number' ? stars : 0,
          };
        }
      }
    } catch {
      this.starLabResult = undefined;
    }
  }

  private get missionLocked(): boolean {
    if (this.missionIndex === 0) return false;
    if (this.difficulty === 'easy' && this.missionIndex === 1 && this.starLabResult?.completed) return false;
    return !this.completedLabs.has(`${this.difficulty}:${this.missionIndex - 1}`);
  }

  private saveProgress() {
    try {
      localStorage.setItem('network-architect-progress', JSON.stringify([...this.completedLabs]));
    } catch {
      // Progress still works for the current run when storage is unavailable.
    }
  }

  private advanceMission() {
    if (this.missionIndex < this.missionList.length - 1) {
      this.missionIndex += 1;
      this.beginBuild();
      return;
    }
    if (this.difficulty === 'easy') {
      this.difficulty = 'medium';
      this.missionIndex = 0;
      this.beginBuild();
      return;
    }
    if (this.difficulty === 'medium') {
      this.difficulty = 'hard';
      this.missionIndex = 0;
      this.beginBuild();
      return;
    }
    this.phase = 'menu';
    this.render();
  }

  private get nextMissionLabel() {
    if (this.difficulty === 'hard' && this.missionIndex === this.missionList.length - 1) return 'RETURN TO LABS';
    if (this.missionIndex === this.missionList.length - 1) return this.difficulty === 'easy' ? 'START MEDIUM LABS' : 'START HARD LABS';
    return 'NEXT LAB';
  }

  create() {
    this.scale.on('resize', this.handleResize, this);
    this.input.keyboard?.on('keydown', (event: KeyboardEvent) => {
      if (this.phase !== 'defend') return;
      const actions: Record<string, DefenseAction> = {
        Digit1: 'allow', Digit2: 'block', Digit3: 'rate', Digit4: 'isolate',
        Numpad1: 'allow', Numpad2: 'block', Numpad3: 'rate', Numpad4: 'isolate',
      };
      const action = actions[event.code];
      if (action) this.applyDefense(action);
    });
    this.loadProgress();
    this.fetchDailyState();
    this.render();
  }

  override update(_: number, deltaMs: number) {
    if (this.phase !== 'defend') return;
    const dt = Math.min(deltaMs / 1000, 0.05);
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.spawnClock -= dt;
    if (this.spawnClock <= 0 && this.packetIndex < this.mission.sequence.length) {
      this.spawnPacket();
      this.spawnClock = this.mission.spawnDelay;
    }
    this.updatePackets(dt);
    this.updateHud();
    if (this.integrity <= 0) this.endDefense(false, 'Too many threats reached the server.');
    else if (this.timeLeft <= 0 || (this.packetIndex >= this.mission.sequence.length && this.packets.length === 0)) {
      this.endDefense(true, 'The network stayed online.');
    }
  }

  private fetchDailyState() {
    fetch('/api/daily')
      .then((response) => response.json() as Promise<DailyStateResponse>)
      .then((state) => {
        if (state?.type !== 'daily-state') return;
        this.dailyState = state;
        if (this.phase === 'menu') this.render();
      })
      .catch(() => undefined);
  }

  private render() {
    this.children.removeAll(true);
    this.tweens.killAll();
    this.width = this.scale.width;
    this.height = this.scale.height;
    this.mobile = this.width < 760 || this.height > this.width * 1.1;
    this.actionButtons = [];
    this.drawBackdrop();

    if (this.phase === 'menu') this.drawMenu();
    else if (this.phase === 'howto') this.drawHowTo();
    else if (this.phase === 'build') this.drawBuildPhase();
    else if (this.phase === 'configure') this.drawConfigurePhase();
    else if (this.phase === 'simulate') this.drawSimulationPhase();
    else if (this.phase === 'defend') this.drawDefensePhase();
    else this.drawResult();
  }

  private drawBackdrop() {
    this.cameras.main.setBackgroundColor(COLORS.ink);
    const graphics = this.add.graphics().setDepth(-20);
    graphics.fillStyle(0x061018, 1).fillRect(0, 0, this.width, this.height);
    graphics.fillStyle(0x0a1c29, 0.72).fillCircle(this.width * 0.78, this.height * 0.2, Math.min(this.width, this.height) * 0.32);
    graphics.lineStyle(1, COLORS.line, 0.2);
    const gap = this.mobile ? 42 : 54;
    for (let x = -this.height; x < this.width + this.height; x += gap) {
      graphics.lineBetween(x, this.height, x + this.height, 0);
      graphics.lineBetween(x, 0, x + this.height, this.height);
    }
    for (let index = 0; index < 28; index += 1) {
      const x = (index * 173 + 41) % Math.max(this.width, 1);
      const y = (index * 97 + 69) % Math.max(this.height, 1);
      graphics.fillStyle(index % 3 === 0 ? COLORS.yellow : COLORS.cyan, 0.25).fillCircle(x, y, index % 4 === 0 ? 2 : 1);
    }
  }

  private drawMenu() {
    const mission = this.mission;
    const simulatorMission = this.difficulty === 'easy' && this.missionIndex === 0;
    const completed = this.completedLabs.has(this.missionKey) || (simulatorMission && this.starLabResult?.completed === true);
    const pad = this.mobile ? 18 : 38;
    const contentWidth = Math.min(1480, this.width - pad * 2);
    const left = (this.width - contentWidth) / 2;
    this.add.text(left, pad, 'NETWORK ARCHITECT', {
      fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '24px' : '34px', color: '#f2f8fb',
    });
    this.add.text(left, pad + (this.mobile ? 35 : 45), 'DAILY CYBER RANGE', {
      fontFamily: 'Arial', fontSize: this.mobile ? '11px' : '13px', color: '#5eead4', letterSpacing: 2,
    });

    const community = this.dailyState
      ? Math.min(100, Math.round((this.dailyState.communityScore / this.dailyState.communityGoal) * 100))
      : 42;
    const statX = this.mobile ? left : left + contentWidth - 260;
    const statY = this.mobile ? pad + 76 : pad + 7;
    this.add.text(statX, statY, `COMMUNITY DEFENSE  ${community}%`, {
      fontFamily: 'Arial', fontSize: this.mobile ? '11px' : '13px', color: '#8da7b6',
    });
    this.progressBar(statX, statY + 23, this.mobile ? contentWidth : 260, 7, community / 100, COLORS.cyan);

    const selectorY = this.mobile ? pad + 120 : pad + 78;
    const difficulties: Difficulty[] = ['easy', 'medium', 'hard'];
    const gap = 8;
    const selectorW = this.mobile ? (contentWidth - gap * 2) / 3 : 132;
    difficulties.forEach((difficulty, index) => {
      this.button(left + index * (selectorW + gap), selectorY, selectorW, 38, difficulty.toUpperCase(), () => {
        this.difficulty = difficulty;
        this.missionIndex = 0;
        this.render();
      }, difficulty === this.difficulty ? 'primary' : 'quiet');
    });

    const heroTop = selectorY + 52;
    const heroH = Math.max(330, this.mobile ? this.height - heroTop - 64 : Math.min(520, this.height - heroTop - 58));
    this.panel(left, heroTop, contentWidth, heroH, 0.93);
    const copyX = left + (this.mobile ? 20 : 36);
    this.add.text(copyX, heroTop + 23, `${mission.difficulty.toUpperCase()} LAB ${this.missionIndex + 1} / ${this.missionList.length}  ·  ${mission.concept}  ·  ${completed ? 'COMPLETED' : this.missionLocked ? 'LOCKED' : 'AVAILABLE'}`, {
      fontFamily: 'Arial Black, Arial', fontSize: '11px', color: '#f4cf66',
    });
    const navY = heroTop + 14;
    const navRight = left + contentWidth - 18;
    this.button(navRight - 84, navY, 38, 32, '<', () => this.cycleMission(-1), 'quiet');
    this.button(navRight - 40, navY, 38, 32, '>', () => this.cycleMission(1), 'quiet');
    const titleSize = mission.title.length > 22
      ? (this.mobile ? '20px' : '30px')
      : (this.mobile ? '25px' : '40px');
    this.add.text(copyX, heroTop + 48, mission.title, {
      fontFamily: 'Arial Black, Arial', fontSize: titleSize, color: '#f2f8fb',
      wordWrap: { width: this.mobile ? contentWidth - 40 : contentWidth * 0.38 },
    });
    this.add.text(copyX, heroTop + (this.mobile ? 86 : 102), mission.summary, {
      fontFamily: 'Arial', fontSize: this.mobile ? '13px' : '16px', color: '#b8cbd5', lineSpacing: 6,
      wordWrap: { width: this.mobile ? contentWidth - 40 : contentWidth * 0.38 },
    });
    if (!this.mobile) {
      const skills = simulatorMission
        ? 'SKILLS\n• Connect endpoint devices\n• Test packet delivery\n• Diagnose a single point of failure\n• Restore and verify connectivity'
        : `SKILLS\n• Build ${mission.concept}\n• Configure the required controls\n• Observe trusted and hostile traffic\n• Verify the response`;
      this.add.text(copyX, heroTop + 162, skills, {
        fontFamily: 'Arial', fontSize: '12px', color: '#8da7b6', lineSpacing: 6,
        wordWrap: { width: contentWidth * 0.34 },
      });
    }

    const previewX = left + (this.mobile ? 20 : contentWidth * 0.43);
    const previewY = this.mobile ? heroTop + 155 : heroTop + 58;
    const previewW = this.mobile ? contentWidth - 40 : contentWidth * 0.54;
    const previewH = this.mobile ? 120 : heroH - 125;
    this.drawMissionPreview(previewX, previewY, previewW, previewH);
    if (!this.mobile) {
      const score = simulatorMission ? this.starLabResult : undefined;
      const stars = score ? '★'.repeat(score.stars) + '☆'.repeat(Math.max(0, 3 - score.stars)) : '☆☆☆';
      this.add.text(previewX + 8, previewY + 8, `${stars}  BEST ${score?.bestScore ?? '—'}`, {
        fontFamily: 'Arial Black, Arial', fontSize: '12px', color: '#f4cf66',
      });
      this.add.text(previewX + previewW - 8, previewY + 8,
        `SEC ${score?.security ?? '—'}   AVAIL ${score?.availability ?? '—'}   COST ${score?.cost ?? '—'}`, {
          fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#8da7b6',
        }).setOrigin(1, 0);
    }

    this.add.text(copyX, heroTop + heroH - (this.mobile ? 91 : 76), `MISSION RULE  ·  ${mission.modifier}`, {
      fontFamily: 'Arial', fontSize: this.mobile ? '10px' : '12px', color: '#8da7b6',
      wordWrap: { width: this.mobile ? contentWidth - 40 : contentWidth * 0.4 },
    });
    const buttonY = heroTop + heroH - 49;
    const primaryButtonW = this.mobile ? (contentWidth - 50) / 2 : 210;
    const primaryLabel = simulatorMission ? 'START TOPOLOGY LAB' : (this.mobile ? 'CAMPAIGN' : `START ${mission.difficulty.toUpperCase()} LAB`);
    this.button(copyX, buttonY, primaryButtonW, 43, this.missionLocked ? 'LOCKED' : primaryLabel, () => {
      if (!this.missionLocked && simulatorMission) this.scene.start('StarTopologyLab');
      else if (!this.missionLocked) this.beginBuild();
      else {
        this.feedback = 'Complete the previous lab to unlock this mission.';
        this.render();
      }
    }, this.missionLocked ? 'quiet' : 'primary');
    this.button(copyX + primaryButtonW + 10, buttonY, this.mobile ? primaryButtonW : 166, 43, this.mobile ? 'PRACTICE' : 'PRACTICE MODES', () => {
      this.scene.start('StarTopologyLab');
    }, 'quiet');
    if (!this.mobile) {
      this.button(copyX + primaryButtonW + 190, buttonY, 132, 43, 'HOW TO PLAY', () => {
        this.phase = 'howto';
        this.render();
      }, 'quiet');
    }
    this.add.text(left, this.height - 25, `${this.completedLabs.size} / 30 LABS SECURED  ·  Best ${this.dailyState?.personalBest ?? 0}  ·  ${this.dailyState?.runs ?? 0} community runs today`, {
      fontFamily: 'Arial', fontSize: this.mobile ? '10px' : '12px', color: '#678392',
    });
    if (this.feedback) {
      this.add.text(left + contentWidth, this.height - 25, this.feedback, {
        fontFamily: 'Arial', fontSize: '11px', color: '#ff9d58',
      }).setOrigin(1, 0);
    }
  }

  private drawMissionPreview(x: number, y: number, w: number, h: number) {
    const start = new Phaser.Math.Vector2(x + 24, y + h * 0.52);
    const server = new Phaser.Math.Vector2(x + w - 25, y + h * 0.27);
    const points = [start, ...this.mission.devices.map((_, index) => new Phaser.Math.Vector2(
      x + 24 + ((w - 90) * (index + 1)) / (this.mission.devices.length + 1),
      y + h * 0.52,
    )), server];
    const graphics = this.add.graphics();
    graphics.lineStyle(4, COLORS.blue, 0.62);
    for (let index = 0; index < points.length - 1; index += 1) {
      graphics.lineBetween(points[index]!.x, points[index]!.y, points[index + 1]!.x, points[index + 1]!.y);
    }
    const branch = points[points.length - 2]!;
    graphics.lineBetween(branch.x, branch.y, x + w - 25, y + h * 0.78);
    this.drawInternet(start.x, start.y, 18);
    const previewScale = Phaser.Math.Clamp(w / (this.mission.devices.length * 125), this.mobile ? 0.4 : 0.58, this.mobile ? 0.62 : 0.84);
    this.mission.devices.forEach((device, index) => {
      this.drawDevice(device, points[index + 1]!.x, points[index + 1]!.y, previewScale, true);
    });
    this.drawServer(server.x, server.y, 0.65);
    this.drawServer(x + w - 25, y + h * 0.78, 0.65);
    const packet = this.add.circle(start.x + 20, start.y, 7, COLORS.red).setStrokeStyle(2, 0xffffff, 0.8);
    this.tweens.add({ targets: packet, x: points[1]!.x - 22, duration: 1050, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  }

  drawMenuLegacy() {
    const pad = this.mobile ? 22 : 48;
    const contentWidth = Math.min(1320, this.width - pad * 2);
    const left = (this.width - contentWidth) / 2;
    this.add.text(left, pad, 'NETWORK ARCHITECT', {
      fontFamily: 'Arial Black, Arial',
      fontSize: this.mobile ? '26px' : '38px',
      color: '#f2f8fb',
    });
    this.add.text(left, pad + (this.mobile ? 37 : 50), 'DAILY CYBER RANGE', {
      fontFamily: 'Arial',
      fontSize: this.mobile ? '12px' : '14px',
      color: '#5eead4',
      letterSpacing: 2,
    });

    const community = this.dailyState
      ? Math.min(100, Math.round((this.dailyState.communityScore / this.dailyState.communityGoal) * 100))
      : 42;
    const statX = this.mobile ? left : left + contentWidth - 250;
    const statY = this.mobile ? pad + 78 : pad + 8;
    this.add.text(statX, statY, `COMMUNITY DEFENSE  ${community}%`, {
      fontFamily: 'Arial',
      fontSize: this.mobile ? '12px' : '14px',
      color: '#8da7b6',
    });
    this.progressBar(statX, statY + 26, this.mobile ? contentWidth : 250, 8, community / 100, COLORS.cyan);

    const heroTop = this.mobile ? pad + 130 : pad + 105;
    const heroH = this.mobile ? this.height - heroTop - 150 : Math.min(480, this.height - heroTop - 100);
    this.panel(left, heroTop, contentWidth, heroH, 0.9);

    const copyX = left + (this.mobile ? 20 : 42);
    this.add.text(copyX, heroTop + 26, 'TODAY\'S MISSION', {
      fontFamily: 'Arial Black, Arial',
      fontSize: '12px',
      color: '#f4cf66',
    });
    this.add.text(copyX, heroTop + 51, 'Firewall Under Siege', {
      fontFamily: 'Arial Black, Arial',
      fontSize: this.mobile ? '26px' : '44px',
      color: '#f2f8fb',
    });
    this.add.text(copyX, heroTop + (this.mobile ? 90 : 112), 'Build the perimeter. Configure segmentation.\nStop attacks without blocking trusted traffic.', {
      fontFamily: 'Arial',
      fontSize: this.mobile ? '14px' : '18px',
      color: '#b8cbd5',
      lineSpacing: 7,
    });

    const diagramTop = this.mobile ? heroTop + 155 : heroTop + 210;
    const diagramLeft = left + (this.mobile ? 20 : contentWidth * 0.42);
    const diagramWidth = this.mobile ? contentWidth - 40 : contentWidth * 0.54;
    this.drawMenuNetwork(diagramLeft, diagramTop, diagramWidth, this.mobile ? 125 : 180);

    const modifier = DAILY_MODIFIERS[new Date().getUTCDate() % DAILY_MODIFIERS.length] ?? DAILY_MODIFIERS[0]!;
    this.add.text(copyX, heroTop + heroH - (this.mobile ? 99 : 72), `DAILY MODIFIER  ·  ${modifier}`, {
      fontFamily: 'Arial',
      fontSize: this.mobile ? '11px' : '13px',
      color: '#8da7b6',
      wordWrap: { width: this.mobile ? contentWidth - 40 : contentWidth * 0.45 },
    });

    const buttonY = heroTop + heroH - 48;
    this.button(copyX, buttonY, this.mobile ? contentWidth - 40 : 190, 46, 'START DAILY LAB', () => this.beginBuild(), 'primary');
    if (!this.mobile) {
      this.button(copyX + 205, buttonY, 125, 46, 'HOW TO PLAY', () => {
        this.phase = 'howto';
        this.render();
      }, 'quiet');
    }
    this.add.text(left, this.height - 34, `Junior Architect  ·  Best ${this.dailyState?.personalBest ?? 0}  ·  ${this.dailyState?.runs ?? 0} community runs today`, {
      fontFamily: 'Arial',
      fontSize: this.mobile ? '11px' : '13px',
      color: '#678392',
    });
  }

  private drawMenuNetwork(x: number, y: number, w: number, h: number) {
    const points = [
      new Phaser.Math.Vector2(x + 28, y + h * 0.55),
      new Phaser.Math.Vector2(x + w * 0.28, y + h * 0.55),
      new Phaser.Math.Vector2(x + w * 0.49, y + h * 0.55),
      new Phaser.Math.Vector2(x + w * 0.68, y + h * 0.55),
      new Phaser.Math.Vector2(x + w - 30, y + h * 0.28),
    ];
    const graphics = this.add.graphics();
    graphics.lineStyle(3, COLORS.blue, 0.55);
    for (let i = 0; i < points.length - 1; i += 1) {
      graphics.lineBetween(points[i]!.x, points[i]!.y, points[i + 1]!.x, points[i + 1]!.y);
    }
    graphics.lineBetween(points[3]!.x, points[3]!.y, x + w - 30, y + h * 0.82);
    this.drawInternet(points[0]!.x, points[0]!.y, 18);
    this.drawDevice('firewall', points[1]!.x, points[1]!.y, 0.75, true);
    this.drawDevice('router', points[2]!.x, points[2]!.y, 0.75, true);
    this.drawDevice('switch', points[3]!.x, points[3]!.y, 0.75, true);
    this.drawServer(x + w - 30, y + h * 0.28, 0.65);
    this.drawServer(x + w - 30, y + h * 0.82, 0.65);
    const packet = this.add.circle(points[0]!.x + 22, points[0]!.y, 6, COLORS.red).setStrokeStyle(2, 0xffffff, 0.8);
    this.tweens.add({ targets: packet, x: points[1]!.x - 20, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  }

  private drawHowTo() {
    const w = Math.min(this.width - 40, 720);
    const h = Math.min(this.height - 70, 520);
    const x = (this.width - w) / 2;
    const y = (this.height - h) / 2;
    this.panel(x, y, w, h, 0.97);
    this.add.text(x + 28, y + 28, 'HOW TO PLAY', {
      fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '25px' : '34px', color: '#f2f8fb',
    });
    const steps = [
      ['1', 'BUILD', 'Drag the firewall, router, and switch into the network.'],
      ['2', 'CONFIGURE', 'Apply a secure subnet, VLAN split, and firewall policy.'],
      ['3', 'DEFEND', 'Read live traffic and deploy the right response before it hits the core.'],
    ];
    steps.forEach((step, index) => {
      const sy = y + 105 + index * (this.mobile ? 92 : 104);
      this.add.circle(x + 50, sy + 17, 20, COLORS.panel2).setStrokeStyle(2, COLORS.cyan, 0.8);
      this.add.text(x + 50, sy + 17, step[0]!, { fontFamily: 'Arial Black, Arial', fontSize: '16px', color: '#5eead4' }).setOrigin(0.5);
      this.add.text(x + 86, sy, step[1]!, { fontFamily: 'Arial Black, Arial', fontSize: '15px', color: '#f4cf66' });
      this.add.text(x + 86, sy + 25, step[2]!, {
        fontFamily: 'Arial', fontSize: this.mobile ? '12px' : '14px', color: '#b8cbd5',
        wordWrap: { width: w - 125 },
      });
    });
    this.button(x + 28, y + h - 62, w - 56, 42, 'BACK TO MISSION', () => {
      this.phase = 'menu';
      this.render();
    }, 'primary');
  }

  private beginBuild() {
    this.placedSlots.clear();
    this.configComplete.clear();
    this.configStep = 0;
    this.feedback = '';
    this.testComplete = false;
    this.score = 0;
    this.integrity = 100;
    this.combo = 0;
    this.bestCombo = 0;
    this.phase = 'build';
    this.render();
  }

  private topBar(title: string, step: string, objective: string) {
    const h = this.mobile ? 92 : 76;
    this.add.rectangle(0, 0, this.width, h, COLORS.ink, 0.96).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.8);
    this.add.text(18, 14, 'NETWORK ARCHITECT', { fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '17px' : '20px', color: '#f2f8fb' });
    this.add.text(18, this.mobile ? 40 : 42, title, { fontFamily: 'Arial', fontSize: '12px', color: '#5eead4' });
    if (!this.mobile) {
      this.add.text(this.width / 2, 22, objective, { fontFamily: 'Arial', fontSize: '14px', color: '#c5d5dd' }).setOrigin(0.5, 0);
    }
    this.add.text(this.width - 18, 19, step, { fontFamily: 'Arial Black, Arial', fontSize: '12px', color: '#f4cf66' }).setOrigin(1, 0);
  }

  private drawBuildPhase() {
    const mission = this.mission;
    this.topBar(mission.title, `LAB ${this.missionIndex + 1}/${this.missionList.length}  ·  PHASE 1 / 4`, mission.objective);
    const top = this.mobile ? 104 : 84;
    const toolboxH = this.mobile ? 132 : 112;
    const floorBottom = this.height - toolboxH - 10;
    const stageX = this.mobile ? 10 : 20;
    const stageW = this.width - stageX * 2;
    this.add.rectangle(stageX, top + 54, stageW, floorBottom - top - 64, 0x091923, 0.78)
      .setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.add.text(stageX + 18, top + 4, `BUILD  ·  ${mission.concept}`, {
      fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '16px' : '20px', color: '#f2f8fb',
    });
    this.add.text(stageX + 18, top + 31, this.mobile ? 'Drag devices into matching slots.' : 'Drag every device from the rack into its matching network slot.', {
      fontFamily: 'Arial', fontSize: this.mobile ? '11px' : '13px', color: '#8da7b6',
    });
    this.add.text(stageX + stageW - 18, top + 12, `${this.placedSlots.size} / ${mission.devices.length} ONLINE`, {
      fontFamily: 'Arial Black, Arial', fontSize: '12px', color: this.placedSlots.size === mission.devices.length ? '#62e6a7' : '#f4cf66',
    }).setOrigin(1, 0);

    this.drawBuildNetwork(top + 72, floorBottom - top - 92);
    this.add.rectangle(10, floorBottom + 5, this.width - 20, toolboxH - 10, COLORS.panel, 0.98)
      .setOrigin(0).setStrokeStyle(1, COLORS.line, 1);
    this.add.text(22, floorBottom + 14, 'DEVICE RACK', {
      fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#678392',
    });

    const gap = this.mobile ? 5 : 10;
    const actionReserve = this.placedSlots.size === mission.devices.length ? (this.mobile ? 0 : 210) : (this.mobile ? 0 : 180);
    const usable = this.width - 40 - actionReserve;
    const cardW = Math.max(this.mobile ? 48 : 92, Math.min(this.mobile ? 92 : 150, (usable - gap * (mission.devices.length - 1)) / mission.devices.length));
    mission.devices.forEach((type, index) => {
      this.toolboxCard(type, index, 20 + index * (cardW + gap), floorBottom + 33, cardW, this.mobile ? 78 : 64);
    });
    if (this.placedSlots.size === mission.devices.length) {
      const bw = this.mobile ? 142 : 190;
      const bx = this.mobile ? this.width - bw - 16 : this.width - bw - 20;
      const by = this.mobile ? floorBottom - 51 : floorBottom + 38;
      this.button(bx, by, bw, 45, 'CONFIGURE →', () => {
        this.phase = 'configure';
        this.render();
      }, 'primary');
    }
  }

  private drawBuildNetwork(y: number, h: number) {
    const left = this.mobile ? 38 : 85;
    const right = this.width - (this.mobile ? 36 : 86);
    const centerY = y + h * 0.54;
    const deviceCount = this.mission.devices.length;
    this.slots = this.mission.devices.map((type, index) => ({
      id: index,
      type,
      x: left + ((right - left) * (index + 1)) / (deviceCount + 1.2),
      y: centerY,
    }));
    const internet = new Phaser.Math.Vector2(left, centerY);
    const branch = this.slots[this.slots.length - 1]!;
    const serverX = right;
    const serverOffset = Math.min(92, h * 0.24);
    const servers = [
      new Phaser.Math.Vector2(serverX, centerY - serverOffset),
      new Phaser.Math.Vector2(serverX, centerY + serverOffset),
    ];
    const graphics = this.add.graphics();
    graphics.fillStyle(0xff5f6d, 0.035).fillRect(left - 34, y + 18, Math.max(120, (right - left) * 0.2), h - 36);
    graphics.fillStyle(0x62e6a7, 0.025).fillRect(right - Math.max(120, (right - left) * 0.19), y + 18, Math.max(120, (right - left) * 0.19) + 34, h - 36);
    graphics.lineStyle(5, COLORS.line, 0.72);
    let previous = internet;
    this.slots.forEach((slot) => {
      graphics.lineBetween(previous.x, previous.y, slot.x, slot.y);
      previous = new Phaser.Math.Vector2(slot.x, slot.y);
    });
    graphics.lineBetween(branch.x, branch.y, servers[0]!.x, servers[0]!.y);
    graphics.lineBetween(branch.x, branch.y, servers[1]!.x, servers[1]!.y);
    graphics.lineStyle(1, COLORS.cyan, 0.18);
    graphics.lineBetween(left, centerY - 10, branch.x, centerY - 10);
    graphics.lineBetween(left, centerY + 10, branch.x, centerY + 10);
    this.add.text(left - 4, y + 28, 'UNTRUSTED', { fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#9a5c66' }).setOrigin(0.5);
    this.add.text(right - 5, y + 28, 'PROTECTED', { fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#5f9e89' }).setOrigin(0.5);
    this.drawInternet(internet.x, internet.y, this.mobile ? 18 : 25);
    servers.forEach((server) => this.drawServer(server.x, server.y, this.mobile ? 0.65 : 0.92));

    const deviceScale = this.mobile
      ? Phaser.Math.Clamp(this.width / (deviceCount * 130), 0.48, 0.82)
      : Phaser.Math.Clamp(this.width / (deviceCount * 330), 0.82, 1.25);
    this.slots.forEach((slot, index) => {
      if (this.placedSlots.has(slot.id)) {
        this.drawDevice(slot.type, slot.x, slot.y, deviceScale, true);
        this.add.text(slot.x, slot.y + 58 * deviceScale, this.deviceName(slot.type), {
          fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '8px' : '10px', color: '#8da7b6',
        }).setOrigin(0.5);
      } else {
        const slotW = this.mobile ? Math.min(66, ((right - left) / (deviceCount + 0.6)) * 0.86) : 102;
        const slotH = this.mobile ? 56 : 76;
        const slotBody = this.add.rectangle(slot.x, slot.y, slotW, slotH, COLORS.panel2, 0.62)
          .setStrokeStyle(2, index === this.placedSlots.size ? COLORS.yellow : COLORS.cyan, index === this.placedSlots.size ? 0.9 : 0.42);
        this.tweens.add({ targets: slotBody, alpha: 0.45, duration: 800, yoyo: true, repeat: -1 });
        this.add.text(slot.x, slot.y - 5, this.deviceName(slot.type), {
          fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '8px' : '11px', color: '#7da0af',
        }).setOrigin(0.5);
        this.add.text(slot.x, slot.y + 13, 'DROP HERE', {
          fontFamily: 'Arial', fontSize: this.mobile ? '7px' : '9px', color: '#f4cf66',
        }).setOrigin(0.5);
      }
    });
  }

  drawBuildPhaseLegacy() {
    this.topBar('Firewall Under Siege', 'PHASE 1 / 4', 'Build a segmented path from the internet to the protected servers.');
    const top = this.mobile ? 110 : 98;
    const toolboxH = this.mobile ? 136 : 104;
    const floorBottom = this.height - toolboxH - 14;
    this.add.text(20, top - 5, 'BUILD THE PERIMETER', { fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '19px' : '25px', color: '#f2f8fb' });
    this.add.text(20, top + 29, 'Drag or tap each device into its matching slot.', { fontFamily: 'Arial', fontSize: '13px', color: '#8da7b6' });

    this.drawBuilderNetwork(top + 66, floorBottom - top - 70);
    this.add.rectangle(12, floorBottom + 8, this.width - 24, toolboxH - 18, COLORS.panel, 0.94).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.8);
    const cardW = this.mobile ? Math.min(94, (this.width - 52) / 3) : 150;
    const gap = this.mobile ? 8 : 14;
    const startX = this.mobile ? 20 : 28;
    (['firewall', 'router', 'switch'] as DeviceType[]).forEach((type, index) => {
      const cardX = startX + index * (cardW + gap);
      this.toolboxCard(type, index, cardX, floorBottom + 24, cardW, this.mobile ? 72 : 62);
    });
    if (this.placedSlots.size === 3) {
      const bw = this.mobile ? 120 : 174;
      this.button(this.width - bw - 22, floorBottom + 30, bw, 48, 'CONFIGURE →', () => {
        this.phase = 'configure';
        this.render();
      }, 'primary');
    } else if (!this.mobile) {
      this.add.text(this.width - 28, floorBottom + 46, `${this.placedSlots.size}/3 DEVICES ONLINE`, {
        fontFamily: 'Arial Black, Arial', fontSize: '13px', color: '#678392',
      }).setOrigin(1, 0);
    }
  }

  private drawBuilderNetwork(y: number, h: number) {
    const left = this.mobile ? 28 : 70;
    const right = this.width - (this.mobile ? 28 : 70);
    const centerY = y + h * 0.52;
    this.slots = [
      { id: 0, type: 'firewall', x: left + (right - left) * 0.27, y: centerY },
      { id: 1, type: 'router', x: left + (right - left) * 0.48, y: centerY },
      { id: 2, type: 'switch', x: left + (right - left) * 0.68, y: centerY },
    ];
    const internet = new Phaser.Math.Vector2(left, centerY);
    const servers = [
      new Phaser.Math.Vector2(right, centerY - Math.min(85, h * 0.25)),
      new Phaser.Math.Vector2(right, centerY + Math.min(85, h * 0.25)),
    ];
    const points = [internet, ...this.slots.map((slot) => new Phaser.Math.Vector2(slot.x, slot.y))];
    const graphics = this.add.graphics();
    graphics.lineStyle(4, COLORS.line, 0.55);
    for (let i = 0; i < points.length - 1; i += 1) graphics.lineBetween(points[i]!.x, points[i]!.y, points[i + 1]!.x, points[i + 1]!.y);
    graphics.lineBetween(points[3]!.x, points[3]!.y, servers[0]!.x, servers[0]!.y);
    graphics.lineBetween(points[3]!.x, points[3]!.y, servers[1]!.x, servers[1]!.y);
    this.drawInternet(internet.x, internet.y, this.mobile ? 17 : 22);
    this.add.text(internet.x, internet.y + 34, 'INTERNET', { fontFamily: 'Arial', fontSize: '10px', color: '#8da7b6' }).setOrigin(0.5);
    servers.forEach((server) => this.drawServer(server.x, server.y, this.mobile ? 0.56 : 0.72));

    this.slots.forEach((slot) => {
      if (this.placedSlots.has(slot.id)) {
        this.drawDevice(slot.type, slot.x, slot.y, this.mobile ? 0.67 : 0.9, true);
      } else {
        const slotBody = this.add.rectangle(slot.x, slot.y, this.mobile ? 66 : 88, this.mobile ? 52 : 66, COLORS.panel, 0.55)
          .setStrokeStyle(2, COLORS.cyan, 0.45);
        this.tweens.add({ targets: slotBody, alpha: 0.45, duration: 850, yoyo: true, repeat: -1 });
        this.add.text(slot.x, slot.y, slot.type.toUpperCase(), {
          fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '9px' : '11px', color: '#5f8596',
        }).setOrigin(0.5);
      }
    });
  }

  private toolboxCard(type: DeviceType, slotId: number, x: number, y: number, w: number, h: number) {
    const placed = this.placedSlots.has(slotId);
    const compact = w < 108;
    const container = this.add.container(x + w / 2, y + h / 2);
    const bg = this.add.rectangle(0, 0, w, h, placed ? 0x0b1b25 : COLORS.panel2, placed ? 0.45 : 1)
      .setStrokeStyle(1, placed ? COLORS.green : COLORS.line, 0.9);
    const iconX = compact ? 0 : -w / 2 + 28;
    const iconY = compact ? -13 : 0;
    const icon = this.deviceGlyph(type, iconX, iconY, compact ? 0.34 : 0.42, placed ? 0x5f7a85 : undefined);
    const instance = this.mission.devices.slice(0, slotId + 1).filter((device) => device === type).length;
    const totalInstances = this.mission.devices.filter((device) => device === type).length;
    const displayName = totalInstances > 1 ? `${this.deviceName(type)} ${instance}` : this.deviceName(type);
    const label = this.add.text(compact ? 0 : -w / 2 + 51, compact ? 12 : -9, displayName.toUpperCase(), {
      fontFamily: 'Arial Black, Arial', fontSize: compact ? '8px' : '11px', color: placed ? '#66818d' : '#f2f8fb',
    }).setOrigin(compact ? 0.5 : 0, 0);
    const sub = this.add.text(compact ? 0 : -w / 2 + 51, compact ? 27 : 9, placed ? 'ONLINE' : (this.mobile ? 'TAP / DRAG' : 'DRAG'), {
      fontFamily: 'Arial', fontSize: compact ? '7px' : '9px', color: placed ? '#62e6a7' : '#8da7b6',
    }).setOrigin(compact ? 0.5 : 0, 0);
    container.add([bg, icon, label, sub]);
    if (placed) return;
    container.setSize(w, h).setInteractive({ useHandCursor: true });
    container.setData('deviceType', type);
    container.setData('homeX', container.x);
    container.setData('homeY', container.y);
    container.on('pointerup', () => {
      if (this.mobile && !container.getData('dragged')) this.placeDevice(slotId);
      container.setData('dragged', false);
    });
    this.input.setDraggable(container);
    container.on('dragstart', () => {
      container.setData('dragged', true);
      container.setScale(1.08).setDepth(300);
    });
    container.on('drag', (_pointer: Phaser.Input.Pointer, dragX: number, dragY: number) => {
      container.setPosition(dragX, dragY).setDepth(300);
    });
    container.on('dragend', () => {
      const slot = this.slots.find((candidate) => candidate.id === slotId);
      if (slot && Phaser.Math.Distance.Between(container.x, container.y, slot.x, slot.y) < 130) {
        this.placeDevice(slotId);
      } else {
        this.cameras.main.shake(80, 0.002);
        this.popup(container.x, container.y - 18, 'MATCH THE DEVICE SLOT', '#ff9d58');
        this.tweens.add({
          targets: container,
          x: container.getData('homeX') as number,
          y: container.getData('homeY') as number,
          scale: 1,
          duration: 220,
          ease: 'Back.out',
          onComplete: () => container.setDepth(0),
        });
      }
      container.setData('dragged', false);
    });
  }

  private placeDevice(slotId: number) {
    if (this.placedSlots.has(slotId)) return;
    this.placedSlots.add(slotId);
    this.score += 100;
    this.render();
  }

  private drawConfigurePhase() {
    this.topBar(this.mission.title, `LAB ${this.missionIndex + 1}/${this.missionList.length}  ·  PHASE 2 / 4`, `Configure ${this.mission.concept} before traffic goes live.`);
    const networkH = this.mobile ? 185 : Math.min(300, this.height * 0.43);
    this.drawOperationalNetwork(this.mobile ? 103 : 90, networkH, false);
    const panelY = (this.mobile ? 103 : 90) + networkH + 10;
    const panelH = this.height - panelY - 16;
    this.add.rectangle(14, panelY, this.width - 28, panelH, COLORS.panel, 0.96).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);

    const steps = this.mission.configs;
    const active = steps[this.configStep] ?? steps[2]!;
    const x = 32;
    this.add.text(x, panelY + 18, `${this.configStep + 1} / 3  ${active.title.toUpperCase()}`, {
      fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '14px' : '17px', color: '#f4cf66',
    });
    this.add.text(x, panelY + 48, active.prompt, {
      fontFamily: 'Arial', fontSize: this.mobile ? '12px' : '14px', color: '#c5d5dd',
      wordWrap: { width: this.width - 64 },
    });
    const optionY = panelY + (this.mobile ? 86 : 82);
    const gap = this.mobile ? 7 : 12;
    const optionW = this.mobile ? this.width - 64 : Math.min(260, (this.width - 80) / 3);
    const optionH = this.mobile ? 48 : 58;
    active.choices.forEach((choice, index) => {
      const optionX = this.mobile ? x : x + index * (optionW + gap);
      const choiceY = this.mobile ? optionY + index * (optionH + gap) : optionY;
      this.button(optionX, choiceY, optionW, optionH, choice, () => {
        if (index === active.correct) {
          this.configComplete.add(this.configStep);
          this.score += 150;
          this.feedback = active.success;
          if (this.configStep < 2) this.configStep += 1;
          this.render();
        } else {
          this.feedback = active.error;
          this.score = Math.max(0, this.score - 25);
          this.render();
        }
      }, index === active.correct && this.configComplete.has(this.configStep) ? 'primary' : 'quiet');
    });
    if (this.feedback) {
      const feedbackY = this.mobile ? optionY + active.choices.length * (optionH + gap) + 2 : optionY + optionH + 10;
      this.add.text(x, feedbackY, this.feedback, {
        fontFamily: 'Arial', fontSize: this.mobile ? '11px' : '13px',
        color: this.feedback === active.error ? '#ff9d58' : '#62e6a7',
        wordWrap: { width: this.width - 64 },
      });
    }
    if (this.configComplete.size === 3) {
      this.button(this.width - (this.mobile ? 150 : 198) - 28, panelY + panelH - 54, this.mobile ? 150 : 198, 42, 'TEST CONNECTION →', () => {
        this.phase = 'simulate';
        this.render();
      }, 'primary');
    }
  }

  private drawSimulationPhase() {
    this.topBar(this.mission.title, `LAB ${this.missionIndex + 1}/${this.missionList.length}  ·  PHASE 3 / 4`, 'Send a test packet and watch each device handle it.');
    const top = this.mobile ? 105 : 90;
    const h = this.height - top - (this.mobile ? 170 : 120);
    this.drawOperationalNetwork(top, h, true);
    const infoY = this.height - (this.mobile ? 155 : 104);
    this.add.rectangle(14, infoY, this.width - 28, this.mobile ? 140 : 88, COLORS.panel, 0.96).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
    this.statusText = this.add.text(30, infoY + 18, this.testComplete ? `Test passed · ${this.mission.concept} path is secure.` : 'Ready to send trusted test traffic through the new network.', {
      fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '13px' : '15px', color: this.testComplete ? '#62e6a7' : '#f2f8fb',
      wordWrap: { width: this.mobile ? this.width - 60 : this.width * 0.6 },
    });
    const bw = this.mobile ? this.width - 60 : 190;
    this.button(this.mobile ? 30 : this.width - bw - 30, infoY + (this.mobile ? 77 : 22), bw, 46,
      this.testComplete ? 'START DEFENSE →' : 'SEND TEST PACKET', () => {
        if (this.testComplete) this.startDefense();
        else this.runTestPacket();
      }, 'primary');
  }

  private runTestPacket() {
    if (this.testComplete || this.networkPath.length < 4) return;
    const testLabel = this.mission.packets.find((packet) => packet.kind === 'trusted')?.label ?? 'TEST';
    const packet = this.packetGlyph(this.networkPath[0]!.x, this.networkPath[0]!.y, COLORS.blue, testLabel);
    const deviceMessages: Record<DeviceType, string> = {
      firewall: 'Firewall · policy checked',
      router: 'Router · route selected',
      switch: 'Switch · segment tagged',
      dns: 'DNS · signature validated',
      ids: 'IDS · traffic inspected',
      vpn: 'VPN · identity verified',
      proxy: 'Proxy · origin protected',
      cdn: 'CDN · healthy edge selected',
      cloud: 'Cloud · workload boundary checked',
      accessPoint: 'Access point · wireless identity checked',
      dhcp: 'DHCP · trusted lease issued',
      monitor: 'Monitor · telemetry recorded',
      backup: 'Backup · recovery copy verified',
    };
    const messages = [...this.mission.devices.map((device) => deviceMessages[device]), 'Server · trusted traffic delivered'];
    const move = (index: number) => {
      const next = this.networkPath[index + 1];
      if (!next) {
        this.testComplete = true;
        this.score += 200;
        this.flash(packet.x, packet.y, COLORS.green, 18);
        packet.destroy();
        this.render();
        return;
      }
      this.tweens.add({
        targets: packet, x: next.x, y: next.y, duration: 620, ease: 'Sine.inOut',
        onComplete: () => {
          this.statusText?.setText(messages[index] ?? 'Packet forwarded');
          this.flash(next.x, next.y, COLORS.cyan, 10);
          move(index + 1);
        },
      });
    };
    move(0);
  }

  private startDefense() {
    this.phase = 'defend';
    this.timeLeft = this.mission.duration;
    this.integrity = 100;
    this.combo = 0;
    this.spawnClock = 1.2;
    this.packetIndex = 0;
    this.packets = [];
    this.render();
  }

  private drawDefensePhase() {
    this.topBar(this.mission.title, `LAB ${this.missionIndex + 1}/${this.missionList.length}  ·  DEFENSE`, 'Read the traffic signal and deploy the matching response.');
    this.drawDefenseHud();
    const top = this.mobile ? 147 : 118;
    const actionH = this.mobile ? 178 : 112;
    this.drawOperationalNetwork(top, this.height - top - actionH, true);
    const actionY = this.height - actionH + 4;
    this.add.rectangle(10, actionY, this.width - 20, actionH - 12, COLORS.panel, 0.98).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.95);
    this.statusText = this.add.text(24, actionY + 13, 'TRAFFIC MONITOR · waiting for packet', {
      fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '11px' : '13px', color: '#8da7b6',
    });
    const packetLabel = (action: DefenseAction) => this.mission.packets.find((packet) => packet.action === action)?.label ?? action;
    const actions: Array<[DefenseAction, string, string]> = [
      ['allow', 'ALLOW', packetLabel('allow')],
      ['block', 'BLOCK', packetLabel('block')],
      ['rate', 'RATE LIMIT', packetLabel('rate')],
      ['isolate', 'ISOLATE', packetLabel('isolate')],
    ];
    const gap = this.mobile ? 7 : 12;
    const buttonY = actionY + (this.mobile ? 58 : 47);
    const buttonW = this.mobile ? (this.width - 48 - gap) / 2 : (this.width - 60 - gap * 3) / 4;
    actions.forEach((action, index) => {
      const row = this.mobile ? Math.floor(index / 2) : 0;
      const col = this.mobile ? index % 2 : index;
      const x = 20 + col * (buttonW + gap);
      const y = buttonY + row * 52;
      const actionLabel = this.mobile ? action[1] : `${index + 1}  ${action[1]}`;
      const button = this.button(x, y, buttonW, 44, actionLabel, () => this.applyDefense(action[0]), action[0] === 'allow' ? 'safe' : 'danger');
      button.setData('action', action[0]);
      this.actionButtons.push(button);
      if (!this.mobile) {
        this.add.text(x + buttonW / 2, y + 30, action[2], { fontFamily: 'Arial', fontSize: '9px', color: '#8da7b6' }).setOrigin(0.5);
      }
    });
    this.updateHud();
  }

  private drawDefenseHud() {
    const y = this.mobile ? 96 : 80;
    const items: Array<[string, string]> = [
      ['SCORE', '0'], ['INTEGRITY', '100%'], ['COMBO', 'x0'], ['TIME', '45s'],
    ];
    const cellW = Math.min(150, (this.width - 24) / 4);
    const startX = this.mobile ? 12 : this.width - cellW * 4 - 16;
    items.forEach((item, index) => {
      const x = startX + index * cellW;
      this.add.rectangle(x, y, cellW - 4, this.mobile ? 43 : 32, COLORS.panel, 0.96).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.75);
      this.add.text(x + 7, y + 5, item[0], { fontFamily: 'Arial', fontSize: this.mobile ? '8px' : '9px', color: '#6f8b98' });
      const value = this.add.text(x + cellW - 11, y + (this.mobile ? 21 : 8), item[1], {
        fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '12px' : '13px', color: item[0] === 'INTEGRITY' ? '#62e6a7' : '#f4cf66',
      }).setOrigin(1, 0);
      if (index === 0) this.hudScore = value;
      else if (index === 1) this.hudIntegrity = value;
      else if (index === 2) this.hudCombo = value;
      else this.hudTime = value;
    });
  }

  private spawnPacket() {
    const kind = this.mission.sequence[this.packetIndex] ?? 'brute';
    const template = this.mission.packets.find((packet) => packet.kind === kind) ?? this.mission.packets[0]!;
    const body = this.packetGlyph(this.networkPath[0]?.x ?? 50, this.networkPath[0]?.y ?? this.height / 2, template.color, template.label);
    const packet: ThreatPacket = {
      ...template,
      progress: 0,
      speed: (kind === 'ddos' ? 0.095 : kind === 'brute' ? 0.082 : 0.072) * (this.difficulty === 'hard' ? 1.18 : this.difficulty === 'medium' ? 1.08 : 1),
      resolved: false,
      body,
    };
    this.packets.push(packet);
    this.packetIndex += 1;
  }

  private updatePackets(dt: number) {
    const firewallProgress = 0.3;
    for (const packet of [...this.packets]) {
      packet.progress += packet.speed * dt;
      const point = this.pointOnPath(packet.progress);
      packet.body.setPosition(point.x, point.y + Math.sin(packet.progress * 40) * 3);
      if (!packet.resolved && packet.progress > firewallProgress - 0.13 && packet.progress < firewallProgress + 0.1) {
        this.statusText?.setText(`${packet.label} · ${packet.detail}`);
      }
      if (!packet.resolved && packet.progress >= firewallProgress + 0.1 && packet.kind !== 'trusted') {
        this.packetBreach(packet);
      } else if (packet.progress >= 1) {
        if (packet.kind === 'trusted') {
          this.score += 100 + this.combo * 10;
          this.combo += 1;
          this.bestCombo = Math.max(this.bestCombo, this.combo);
          this.popup(packet.body.x, packet.body.y, 'DELIVERED +100', '#62e6a7');
        }
        this.removePacket(packet);
      }
    }
  }

  private applyDefense(action: DefenseAction) {
    if (this.phase !== 'defend') return;
    const candidates = this.packets
      .filter((packet) => !packet.resolved && packet.progress > 0.1 && packet.progress < 0.42)
      .sort((a, b) => b.progress - a.progress);
    const packet = candidates[0];
    if (!packet) {
      this.statusText?.setText('No packet is inside the firewall window.');
      return;
    }
    if (packet.action === action) {
      packet.resolved = true;
      this.score += packet.kind === 'trusted' ? 80 : 180 + this.combo * 15;
      this.combo += 1;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      const label = packet.kind === 'trusted' ? 'ALLOWED +80' : `${action.toUpperCase()} +180`;
      this.popup(packet.body.x, packet.body.y, label, packet.kind === 'trusted' ? '#62e6a7' : '#5eead4');
      this.flash(packet.body.x, packet.body.y, packet.kind === 'trusted' ? COLORS.green : COLORS.cyan, 24);
      if (packet.kind === 'trusted') {
        packet.body.setAlpha(0.65);
      } else {
        this.removePacket(packet);
      }
      this.statusText?.setText(packet.kind === 'trusted'
        ? `Trusted ${packet.label} forwarded.`
        : `${packet.label} contained with ${action.toUpperCase()}.`);
    } else {
      this.combo = 0;
      this.score = Math.max(0, this.score - 50);
      this.statusText?.setText(`Wrong response · ${packet.detail}`);
      this.cameras.main.shake(100, 0.002);
    }
    this.updateHud();
  }

  private packetBreach(packet: ThreatPacket) {
    packet.resolved = true;
    const baseDamage = packet.kind === 'lateral' ? 24 : packet.kind === 'ddos' ? 18 : 15;
    const damage = Math.round(baseDamage * (this.difficulty === 'hard' ? 1.25 : this.difficulty === 'medium' ? 1.1 : 1));
    this.integrity = Math.max(0, this.integrity - damage);
    this.combo = 0;
    this.popup(this.networkPath[this.networkPath.length - 1]?.x ?? this.width - 50, this.networkPath[this.networkPath.length - 1]?.y ?? this.height / 2, `-${damage}%`, '#ff5f6d');
    this.cameras.main.shake(220, 0.008);
    this.flash(this.networkPath[this.networkPath.length - 1]?.x ?? this.width - 50, this.networkPath[this.networkPath.length - 1]?.y ?? this.height / 2, COLORS.red, 34);
    this.removePacket(packet);
  }

  private removePacket(packet: ThreatPacket) {
    packet.body.destroy();
    this.packets = this.packets.filter((candidate) => candidate !== packet);
  }

  private pointOnPath(progress: number) {
    if (this.networkPath.length < 2) return new Phaser.Math.Vector2(0, 0);
    const clamped = Phaser.Math.Clamp(progress, 0, 1);
    const scaled = clamped * (this.networkPath.length - 1);
    const index = Math.min(this.networkPath.length - 2, Math.floor(scaled));
    const local = scaled - index;
    return new Phaser.Math.Vector2(
      Phaser.Math.Linear(this.networkPath[index]!.x, this.networkPath[index + 1]!.x, local),
      Phaser.Math.Linear(this.networkPath[index]!.y, this.networkPath[index + 1]!.y, local),
    );
  }

  private updateHud() {
    this.hudScore?.setText(String(this.score));
    this.hudIntegrity?.setText(`${Math.max(0, Math.round(this.integrity))}%`);
    this.hudIntegrity?.setColor(this.integrity < 35 ? '#ff5f6d' : this.integrity < 65 ? '#f4cf66' : '#62e6a7');
    this.hudCombo?.setText(`x${this.combo}`);
    this.hudTime?.setText(`${Math.ceil(this.timeLeft)}s`);
  }

  private endDefense(won: boolean, reason: string) {
    if (this.phase !== 'defend') return;
    this.phase = 'result';
    this.resultWon = won && this.integrity > 0;
    this.resultReason = reason;
    if (this.resultWon) {
      this.score += Math.round(this.integrity * 15 + this.timeLeft * 10);
      this.completedLabs.add(this.missionKey);
      this.saveProgress();
    }
    this.submitScore();
    this.render();
  }

  private submitScore() {
    fetch('/api/score', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ score: this.score, callsign: 'Network Architect squad' }),
    })
      .then((response) => response.json() as Promise<ScoreResponse>)
      .then((result) => {
        if (result?.type !== 'score') return;
        this.dailyState = {
          type: 'daily-state', postId: result.postId, username: '', day: result.day, seed: 0,
          operationName: this.mission.title, briefing: '', personalBest: result.personalBest,
          communityScore: result.communityScore, communityGoal: result.communityGoal,
          communityLevel: result.communityLevel, runs: result.runs, featuredCallsign: result.featuredCallsign,
        };
      })
      .catch(() => undefined);
  }

  private drawResult() {
    const w = Math.min(this.width - 36, 620);
    const h = Math.min(this.height - 50, 470);
    const x = (this.width - w) / 2;
    const y = (this.height - h) / 2;
    this.panel(x, y, w, h, 0.98);
    const color = this.resultWon ? COLORS.green : COLORS.red;
    const ring = this.add.circle(this.width / 2, y + 74, 42, color, 0.12).setStrokeStyle(3, color, 0.9);
    this.add.text(this.width / 2, y + 74, this.resultWon ? '✓' : '!', {
      fontFamily: 'Arial Black, Arial', fontSize: '38px', color: this.resultWon ? '#62e6a7' : '#ff5f6d',
    }).setOrigin(0.5);
    this.tweens.add({ targets: ring, scale: 1.12, alpha: 0.45, duration: 700, yoyo: true, repeat: -1 });
    this.add.text(this.width / 2, y + 130, this.resultWon ? 'NETWORK SECURED' : 'BREACH ESCALATED', {
      fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '25px' : '34px', color: '#f2f8fb',
    }).setOrigin(0.5, 0);
    this.add.text(this.width / 2, y + 171, `${this.difficulty.toUpperCase()} LAB ${this.missionIndex + 1} / ${this.missionList.length}  ·  ${this.mission.concept}`, {
      fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '10px' : '11px', color: '#f4cf66', align: 'center',
    }).setOrigin(0.5, 0);
    this.add.text(this.width / 2, y + 193, this.resultReason, {
      fontFamily: 'Arial', fontSize: this.mobile ? '13px' : '15px', color: '#9fb5c1', align: 'center',
    }).setOrigin(0.5, 0);
    const statsY = y + 230;
    const statW = (w - 72) / 3;
    [['SCORE', this.score], ['INTEGRITY', `${Math.round(this.integrity)}%`], ['BEST COMBO', `x${this.bestCombo}`]].forEach((stat, index) => {
      const sx = x + 24 + index * (statW + 12);
      this.add.rectangle(sx, statsY, statW, 72, COLORS.panel2, 0.8).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.9);
      this.add.text(sx + statW / 2, statsY + 12, String(stat[0]), { fontFamily: 'Arial', fontSize: '9px', color: '#718d9a' }).setOrigin(0.5, 0);
      this.add.text(sx + statW / 2, statsY + 34, String(stat[1]), { fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '16px' : '19px', color: '#f4cf66' }).setOrigin(0.5, 0);
    });
    this.add.text(this.width / 2, statsY + 92, `Community defense +${Math.round(this.score / 10)} XP`, {
      fontFamily: 'Arial', fontSize: '12px', color: '#5eead4',
    }).setOrigin(0.5, 0);
    if (this.resultWon) {
      const buttonGap = 10;
      const buttonW = (w - 58) / 2;
      this.button(x + 24, y + h - 64, buttonW, 46, 'REPLAY LAB', () => this.beginBuild(), 'quiet');
      this.button(x + 24 + buttonW + buttonGap, y + h - 64, buttonW, 46, this.nextMissionLabel, () => this.advanceMission(), 'primary');
    } else {
      this.button(x + 24, y + h - 64, w - 48, 46, 'RETRY MISSION', () => this.beginBuild(), 'primary');
    }
  }

  private drawOperationalNetwork(top: number, h: number, labels: boolean) {
    const left = this.mobile ? 34 : 78;
    const right = this.width - (this.mobile ? 36 : 88);
    const centerY = top + h * 0.53;
    const deviceCount = this.mission.devices.length;
    const devicePoints = this.mission.devices.map((_, index) => new Phaser.Math.Vector2(
      left + ((right - left) * (index + 1)) / (deviceCount + 1.18),
      centerY,
    ));
    const start = new Phaser.Math.Vector2(left, centerY);
    const upperServer = new Phaser.Math.Vector2(right, centerY - Math.min(74, h * 0.22));
    const lowerServer = new Phaser.Math.Vector2(right, centerY + Math.min(74, h * 0.22));
    this.networkPath = [start, ...devicePoints, upperServer];
    const branch = devicePoints[devicePoints.length - 1]!;
    const graphics = this.add.graphics();
    graphics.fillStyle(0x07131d, 0.72).fillRoundedRect(18, top + 8, this.width - 36, h - 16, 4);
    graphics.lineStyle(this.mobile ? 3 : 5, COLORS.blue, 0.58);
    for (let index = 0; index < this.networkPath.length - 1; index += 1) {
      graphics.lineBetween(this.networkPath[index]!.x, this.networkPath[index]!.y, this.networkPath[index + 1]!.x, this.networkPath[index + 1]!.y);
    }
    graphics.lineBetween(branch.x, branch.y, lowerServer.x, lowerServer.y);
    graphics.lineStyle(1, COLORS.cyan, 0.17);
    graphics.lineBetween(start.x, start.y - 9, branch.x, branch.y - 9);
    graphics.lineBetween(start.x, start.y + 9, branch.x, branch.y + 9);
    this.drawInternet(start.x, start.y, this.mobile ? 17 : 24);
    const scale = this.mobile
      ? Phaser.Math.Clamp(this.width / (deviceCount * 140), 0.46, 0.72)
      : Phaser.Math.Clamp(this.width / (deviceCount * 360), 0.74, 1.08);
    this.mission.devices.forEach((device, index) => this.drawDevice(device, devicePoints[index]!.x, devicePoints[index]!.y, scale, true));
    this.drawServer(upperServer.x, upperServer.y, this.mobile ? 0.58 : 0.82);
    this.drawServer(lowerServer.x, lowerServer.y, this.mobile ? 0.58 : 0.82);
    if (labels && !this.mobile) {
      this.add.text(start.x, start.y + 52, 'INTERNET', { fontFamily: 'Arial', fontSize: '10px', color: '#75909d' }).setOrigin(0.5);
      this.mission.devices.forEach((device, index) => {
        this.add.text(devicePoints[index]!.x, devicePoints[index]!.y + 55, this.deviceName(device), {
          fontFamily: 'Arial Black, Arial', fontSize: '10px', color: '#75909d',
        }).setOrigin(0.5);
      });
      this.add.text(upperServer.x, upperServer.y + 53, 'PROTECTED SERVER', { fontFamily: 'Arial', fontSize: '10px', color: '#75909d' }).setOrigin(0.5);
    }
  }

  drawOperationalNetworkLegacy(top: number, h: number, labels: boolean) {
    const left = this.mobile ? 32 : 76;
    const right = this.width - (this.mobile ? 35 : 90);
    const centerY = top + h * 0.53;
    const points = [
      new Phaser.Math.Vector2(left, centerY),
      new Phaser.Math.Vector2(left + (right - left) * 0.27, centerY),
      new Phaser.Math.Vector2(left + (right - left) * 0.49, centerY),
      new Phaser.Math.Vector2(left + (right - left) * 0.68, centerY),
      new Phaser.Math.Vector2(right, centerY - Math.min(70, h * 0.22)),
    ];
    this.networkPath = points;
    const lowerServer = new Phaser.Math.Vector2(right, centerY + Math.min(70, h * 0.22));
    const graphics = this.add.graphics();
    graphics.lineStyle(this.mobile ? 3 : 4, COLORS.blue, 0.52);
    for (let i = 0; i < points.length - 1; i += 1) graphics.lineBetween(points[i]!.x, points[i]!.y, points[i + 1]!.x, points[i + 1]!.y);
    graphics.lineBetween(points[3]!.x, points[3]!.y, lowerServer.x, lowerServer.y);
    graphics.lineStyle(1, COLORS.cyan, 0.22);
    for (let offset = -8; offset <= 8; offset += 8) {
      graphics.lineBetween(points[0]!.x, points[0]!.y + offset, points[3]!.x, points[3]!.y + offset);
    }
    this.drawInternet(points[0]!.x, points[0]!.y, this.mobile ? 17 : 21);
    this.drawDevice('firewall', points[1]!.x, points[1]!.y, this.mobile ? 0.65 : 0.9, true);
    this.drawDevice('router', points[2]!.x, points[2]!.y, this.mobile ? 0.62 : 0.86, true);
    this.drawDevice('switch', points[3]!.x, points[3]!.y, this.mobile ? 0.62 : 0.86, true);
    this.drawServer(points[4]!.x, points[4]!.y, this.mobile ? 0.55 : 0.72);
    this.drawServer(lowerServer.x, lowerServer.y, this.mobile ? 0.55 : 0.72);
    if (labels && !this.mobile) {
      ['INTERNET', 'FIREWALL · L7', 'ROUTER · L3', 'SWITCH · L2', 'VLAN 20'].forEach((label, index) => {
        this.add.text(points[index]!.x, points[index]!.y + 48, label, { fontFamily: 'Arial', fontSize: '10px', color: '#75909d' }).setOrigin(0.5);
      });
    }
  }

  private drawInternet(x: number, y: number, radius: number) {
    const g = this.add.graphics();
    g.fillStyle(COLORS.panel2, 1).fillCircle(x, y, radius);
    g.lineStyle(2, COLORS.blue, 0.8).strokeCircle(x, y, radius);
    g.lineStyle(1, COLORS.blue, 0.55).strokeEllipse(x, y, radius * 1.4, radius * 2);
    g.lineBetween(x - radius, y, x + radius, y);
    return g;
  }

  private deviceName(type: DeviceType) {
    const names: Record<DeviceType, string> = {
      firewall: 'Firewall',
      router: 'Router',
      switch: 'VLAN Switch',
      dns: 'DNS Resolver',
      ids: 'IDS Sensor',
      vpn: 'VPN Gateway',
      proxy: 'Proxy Gateway',
      cdn: 'CDN Edge',
      cloud: 'Cloud Zone',
      accessPoint: 'Access Point',
      dhcp: 'DHCP Server',
      monitor: 'Net Monitor',
      backup: 'Backup Node',
    };
    return names[type];
  }

  private drawDevice(type: DeviceType, x: number, y: number, scale: number, active: boolean) {
    this.add.ellipse(x, y + 29 * scale, 76 * scale, 18 * scale, 0x000000, 0.36);
    const glyph = this.deviceGlyph(type, x, y, scale, active ? undefined : COLORS.muted);
    if (active) {
      const halo = this.add.circle(x, y, 42 * scale, COLORS.cyan, 0.05).setStrokeStyle(1, COLORS.cyan, 0.35);
      this.tweens.add({ targets: halo, alpha: 0.18, scale: 1.08, duration: 1000, yoyo: true, repeat: -1 });
    }
    return glyph;
  }

  private deviceGlyph(type: DeviceType, x: number, y: number, scale: number, tint?: number) {
    const container = this.add.container(x, y);
    const color = tint ?? (
      type === 'firewall' ? COLORS.red
        : type === 'router' ? COLORS.blue
          : type === 'dns' ? COLORS.purple
            : type === 'ids' ? COLORS.yellow
              : type === 'vpn' ? COLORS.green
                : type === 'proxy' ? COLORS.orange
                  : type === 'cdn' ? COLORS.cyan
                    : type === 'cloud' ? COLORS.purple
                      : type === 'accessPoint' ? COLORS.blue
                        : type === 'dhcp' ? COLORS.green
                          : type === 'monitor' ? COLORS.yellow
                            : type === 'backup' ? COLORS.orange
                              : COLORS.cyan
    );
    if (type === 'firewall') {
      const shield = this.add.polygon(0, 0, [0, -34, 30, -22, 26, 16, 0, 34, -26, 16, -30, -22], color, 0.92)
        .setScale(scale);
      const line1 = this.add.rectangle(0, -5 * scale, 34 * scale, 5 * scale, COLORS.ink, 0.7);
      const line2 = this.add.rectangle(0, 8 * scale, 27 * scale, 5 * scale, COLORS.ink, 0.7);
      container.add([shield, line1, line2]);
    } else if (type === 'dns') {
      const tower = this.add.rectangle(0, 1 * scale, 56 * scale, 60 * scale, color, 0.9).setStrokeStyle(2, 0xffffff, 0.35);
      const globe = this.add.circle(0, -19 * scale, 17 * scale, COLORS.ink, 0.76).setStrokeStyle(2, 0xffffff, 0.55);
      const meridian = this.add.ellipse(0, -19 * scale, 17 * scale, 31 * scale).setStrokeStyle(1, color, 0.9);
      const equator = this.add.rectangle(0, -19 * scale, 27 * scale, 2 * scale, color, 0.85);
      const light = this.add.circle(0, 17 * scale, 4 * scale, COLORS.green);
      container.add([tower, globe, meridian, equator, light]);
    } else if (type === 'ids') {
      const base = this.add.rectangle(0, 8 * scale, 64 * scale, 43 * scale, color, 0.9).setStrokeStyle(2, 0xffffff, 0.35);
      const scope = this.add.circle(0, -11 * scale, 19 * scale, COLORS.ink, 0.88).setStrokeStyle(2, color, 1);
      const sweep = this.add.triangle(0, -11 * scale, 0, 0, 17 * scale, -7 * scale, 5 * scale, 13 * scale, color, 0.55);
      const dot = this.add.circle(6 * scale, -15 * scale, 3 * scale, COLORS.red);
      container.add([base, scope, sweep, dot]);
    } else if (type === 'vpn') {
      const leftPillar = this.add.rectangle(-20 * scale, 2 * scale, 13 * scale, 55 * scale, color, 0.85);
      const rightPillar = this.add.rectangle(20 * scale, 2 * scale, 13 * scale, 55 * scale, color, 0.85);
      const arch = this.add.arc(0, -16 * scale, 27 * scale, 190, 350, false, color, 0.88).setStrokeStyle(6 * scale, color, 1);
      const tunnel = this.add.ellipse(0, 8 * scale, 31 * scale, 43 * scale, COLORS.ink, 0.78).setStrokeStyle(2, COLORS.cyan, 0.65);
      const lock = this.add.rectangle(0, 7 * scale, 11 * scale, 10 * scale, COLORS.yellow, 0.95);
      container.add([leftPillar, rightPillar, arch, tunnel, lock]);
    } else if (type === 'proxy') {
      const body = this.add.rectangle(0, 0, 68 * scale, 48 * scale, color, 0.9).setStrokeStyle(2, 0xffffff, 0.35);
      const divider = this.add.rectangle(0, 0, 3 * scale, 37 * scale, COLORS.ink, 0.65);
      const inbound = this.add.triangle(-16 * scale, -9 * scale, -9 * scale, 0, 7 * scale, -7 * scale, 7 * scale, 7 * scale, COLORS.cyan, 0.95);
      const outbound = this.add.triangle(16 * scale, 9 * scale, 9 * scale, 0, -7 * scale, -7 * scale, -7 * scale, 7 * scale, COLORS.green, 0.95);
      container.add([body, divider, inbound, outbound]);
    } else if (type === 'cdn') {
      const rear = this.add.rectangle(-12 * scale, -12 * scale, 47 * scale, 35 * scale, color, 0.42).setStrokeStyle(1, 0xffffff, 0.3);
      const middle = this.add.rectangle(0, 0, 53 * scale, 39 * scale, color, 0.68).setStrokeStyle(1, 0xffffff, 0.36);
      const front = this.add.rectangle(12 * scale, 12 * scale, 58 * scale, 42 * scale, color, 0.94).setStrokeStyle(2, 0xffffff, 0.4);
      const cache = this.add.text(12 * scale, 12 * scale, 'EDGE', { fontFamily: 'Arial Black, Arial', fontSize: `${Math.max(7, 10 * scale)}px`, color: '#07131d' }).setOrigin(0.5);
      container.add([rear, middle, front, cache]);
    } else if (type === 'cloud') {
      const cloudLeft = this.add.circle(-21 * scale, 5 * scale, 18 * scale, color, 0.82);
      const cloudTop = this.add.circle(0, -9 * scale, 25 * scale, color, 0.92);
      const cloudRight = this.add.circle(24 * scale, 5 * scale, 17 * scale, color, 0.82);
      const cloudBase = this.add.rectangle(1 * scale, 12 * scale, 70 * scale, 28 * scale, color, 0.94).setStrokeStyle(2, 0xffffff, 0.3);
      const zone = this.add.rectangle(1 * scale, 11 * scale, 31 * scale, 12 * scale, COLORS.ink, 0.55);
      container.add([cloudLeft, cloudTop, cloudRight, cloudBase, zone]);
    } else if (type === 'accessPoint') {
      const body = this.add.rectangle(0, 13 * scale, 65 * scale, 30 * scale, color, 0.92).setStrokeStyle(2, 0xffffff, 0.35);
      const antenna = this.add.rectangle(0, -12 * scale, 4 * scale, 35 * scale, COLORS.muted, 1);
      const wave1 = this.add.arc(0, -23 * scale, 16 * scale, 205, 335, false, color, 0).setStrokeStyle(3 * scale, color, 0.95);
      const wave2 = this.add.arc(0, -23 * scale, 28 * scale, 205, 335, false, color, 0).setStrokeStyle(2 * scale, color, 0.6);
      const light = this.add.circle(-20 * scale, 14 * scale, 3 * scale, COLORS.green);
      container.add([body, antenna, wave1, wave2, light]);
    } else if (type === 'dhcp') {
      const body = this.add.rectangle(0, 0, 57 * scale, 64 * scale, color, 0.9).setStrokeStyle(2, 0xffffff, 0.35);
      const address = this.add.text(0, -8 * scale, 'IP', { fontFamily: 'Arial Black, Arial', fontSize: `${Math.max(9, 16 * scale)}px`, color: '#07131d' }).setOrigin(0.5);
      const lease1 = this.add.rectangle(0, 12 * scale, 38 * scale, 4 * scale, COLORS.ink, 0.55);
      const lease2 = this.add.rectangle(-7 * scale, 21 * scale, 24 * scale, 4 * scale, COLORS.ink, 0.55);
      container.add([body, address, lease1, lease2]);
    } else if (type === 'monitor') {
      const screen = this.add.rectangle(0, -5 * scale, 69 * scale, 49 * scale, COLORS.ink, 0.94).setStrokeStyle(3, color, 0.85);
      const scope = this.add.circle(0, -5 * scale, 17 * scale, color, 0.08).setStrokeStyle(1, color, 0.6);
      const sweep = this.add.triangle(0, -5 * scale, 0, 0, 16 * scale, -3 * scale, 7 * scale, 12 * scale, color, 0.62);
      const stand = this.add.rectangle(0, 25 * scale, 7 * scale, 13 * scale, COLORS.muted);
      const foot = this.add.rectangle(0, 32 * scale, 37 * scale, 5 * scale, COLORS.muted);
      container.add([screen, scope, sweep, stand, foot]);
    } else if (type === 'backup') {
      const body = this.add.rectangle(0, 2 * scale, 55 * scale, 55 * scale, color, 0.82);
      const top = this.add.ellipse(0, -25 * scale, 55 * scale, 18 * scale, color, 1).setStrokeStyle(2, 0xffffff, 0.35);
      const bottom = this.add.ellipse(0, 29 * scale, 55 * scale, 18 * scale, color, 0.72).setStrokeStyle(2, 0xffffff, 0.25);
      const restore = this.add.text(0, 2 * scale, 'R', { fontFamily: 'Arial Black, Arial', fontSize: `${Math.max(9, 18 * scale)}px`, color: '#07131d' }).setOrigin(0.5);
      container.add([body, top, bottom, restore]);
    } else {
      const body = this.add.rectangle(0, 0, (type === 'router' ? 78 : 70) * scale, 46 * scale, color, 0.92).setStrokeStyle(2, 0xffffff, 0.35);
      const top = this.add.polygon(0, -23 * scale, [-39 * scale, 0, -27 * scale, -10 * scale, 39 * scale, -10 * scale, 27 * scale, 0], 0xffffff, 0.14);
      container.add([body, top]);
      for (let i = 0; i < (type === 'router' ? 4 : 6); i += 1) {
        container.add(this.add.rectangle((-25 + i * 10) * scale, 8 * scale, 6 * scale, 6 * scale, i < 3 ? COLORS.green : COLORS.ink, 0.9));
      }
      if (type === 'router') {
        container.add(this.add.rectangle(-23 * scale, -32 * scale, 3 * scale, 22 * scale, COLORS.muted));
        container.add(this.add.rectangle(23 * scale, -32 * scale, 3 * scale, 22 * scale, COLORS.muted));
      }
    }
    return container;
  }

  private drawServer(x: number, y: number, scale: number) {
    this.add.ellipse(x, y + 30 * scale, 64 * scale, 16 * scale, 0x000000, 0.4);
    const container = this.add.container(x, y);
    const body = this.add.rectangle(0, 0, 52 * scale, 64 * scale, 0x224a60, 1).setStrokeStyle(2, COLORS.cyan, 0.6);
    container.add(body);
    for (let i = 0; i < 3; i += 1) {
      container.add(this.add.rectangle(0, (-20 + i * 20) * scale, 38 * scale, 12 * scale, COLORS.ink, 0.9));
      container.add(this.add.circle(-13 * scale, (-20 + i * 20) * scale, 2.5 * scale, i === 2 ? COLORS.yellow : COLORS.green));
    }
    return container;
  }

  private packetGlyph(x: number, y: number, color: number, label: string) {
    const container = this.add.container(x, y).setDepth(500);
    const glow = this.add.circle(0, 0, 21, color, 0.12);
    const body = this.add.polygon(0, 0, [0, -13, 13, -5, 11, 10, 0, 15, -12, 7, -13, -7], color, 0.96).setStrokeStyle(2, 0xffffff, 0.75);
    const text = this.add.text(0, 25, label, { fontFamily: 'Arial Black, Arial', fontSize: label.length > 5 ? '8px' : '10px', color: '#f2f8fb' }).setOrigin(0.5);
    const trail = this.add.rectangle(-24, 0, 22, 3, color, 0.45).setOrigin(1, 0.5);
    container.add([trail, glow, body, text]);
    this.tweens.add({ targets: glow, scale: 1.28, alpha: 0.04, duration: 500, yoyo: true, repeat: -1 });
    return container;
  }

  private panel(x: number, y: number, w: number, h: number, alpha: number) {
    return this.add.rectangle(x, y, w, h, COLORS.panel, alpha).setOrigin(0).setStrokeStyle(1, COLORS.line, 0.95);
  }

  private progressBar(x: number, y: number, w: number, h: number, progress: number, color: number) {
    this.add.rectangle(x, y, w, h, 0x142f3e, 1).setOrigin(0);
    this.add.rectangle(x, y, w * Phaser.Math.Clamp(progress, 0, 1), h, color, 1).setOrigin(0);
  }

  private button(x: number, y: number, w: number, h: number, label: string, onClick: () => void, variant: 'primary' | 'quiet' | 'safe' | 'danger') {
    const container = this.add.container(x + w / 2, y + h / 2).setDepth(900);
    const fill = variant === 'primary' ? COLORS.cyan : variant === 'safe' ? 0x143c36 : variant === 'danger' ? 0x3b2028 : COLORS.panel2;
    const border = variant === 'primary' ? COLORS.cyan : variant === 'safe' ? COLORS.green : variant === 'danger' ? COLORS.red : COLORS.line;
    const bg = this.add.rectangle(0, 0, w, h, fill, variant === 'primary' ? 1 : 0.94).setStrokeStyle(1, border, 1);
    const text = this.add.text(0, 0, label, {
      fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '11px' : '12px', color: variant === 'primary' ? '#07131d' : '#f2f8fb', align: 'center',
      wordWrap: { width: w - 10 },
    }).setOrigin(0.5);
    container.add([bg, text]);
    container.setSize(Math.max(44, w), Math.max(44, h)).setInteractive({ useHandCursor: true });
    container.on('pointerover', () => bg.setFillStyle(fill, 0.78));
    container.on('pointerout', () => {
      bg.setFillStyle(fill, variant === 'primary' ? 1 : 0.94);
      container.setScale(1);
    });
    container.on('pointerdown', () => container.setScale(0.97));
    container.on('pointerup', () => {
      container.setScale(1);
      onClick();
    });
    return container;
  }

  private flash(x: number, y: number, color: number, radius: number) {
    const ring = this.add.circle(x, y, radius * 0.5, color, 0.06).setStrokeStyle(3, color, 0.9).setDepth(800);
    this.tweens.add({ targets: ring, scale: 2.3, alpha: 0, duration: 440, onComplete: () => ring.destroy() });
    for (let i = 0; i < 8; i += 1) {
      const dot = this.add.circle(x, y, 2 + (i % 2), color, 0.9).setDepth(801);
      const angle = (Math.PI * 2 * i) / 8;
      this.tweens.add({ targets: dot, x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius, alpha: 0, duration: 360, onComplete: () => dot.destroy() });
    }
  }

  private popup(x: number, y: number, label: string, color: string) {
    const text = this.add.text(x, y - 26, label, { fontFamily: 'Arial Black, Arial', fontSize: this.mobile ? '12px' : '15px', color }).setOrigin(0.5).setDepth(1000);
    this.tweens.add({ targets: text, y: y - 62, alpha: 0, duration: 700, onComplete: () => text.destroy() });
  }

  private handleResize() {
    if (this.phase === 'defend') {
      this.packets.forEach((packet) => packet.body.destroy());
      this.packets = [];
      this.spawnClock = 0.8;
    }
    this.render();
  }
}

const gameConfig: Phaser.Types.Core.GameConfig = {
  type: AUTO,
  parent: 'game-container',
  backgroundColor: '#07131d',
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: window.innerWidth,
    height: window.innerHeight,
  },
  render: {
    antialias: true,
    pixelArt: false,
    roundPixels: true,
  },
  scene: [CampaignBrowser, NetworkArchitect, StarTopologyLab, NetworkConceptLab, SecurityPolicyLab, NetworkSandbox],
};

const startGame = async (): Promise<void> => {
  mountNetworkUi();
  await document.fonts.ready;
  new Game(gameConfig);
};

void startGame();
