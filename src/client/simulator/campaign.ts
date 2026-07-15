import type { ScoreDimensions } from './models.ts';

export type CampaignDifficulty = 'easy' | 'medium' | 'hard';
export type MissionAvailability = 'playable' | 'coming-soon';

// Temporary QA switch. Disable before release to restore campaign prerequisites.
export const TESTING_UNLOCK_ALL_PLAYABLE_LABS = true;

export type CampaignMission = {
  id: string;
  number: number;
  difficulty: CampaignDifficulty;
  title: string;
  concept: string;
  description: string;
  skills: string[];
  availability: MissionAvailability;
  unlockAfter?: string;
  scene: 'star' | 'concept' | 'security' | 'sandbox';
};

export type MissionProgress = {
  completed: boolean;
  bestScore: number;
  stars: number;
  security: number;
  availability: number;
  cost: number;
  attempts: number;
  updatedAt: number;
  completedAt?: number;
};

const mission = (
  difficulty: CampaignDifficulty,
  number: number,
  title: string,
  concept: string,
  description: string,
  skills: string[],
  availability: MissionAvailability,
  scene: CampaignMission['scene'] = 'concept',
): CampaignMission => {
  const base: CampaignMission = {
    id: `${difficulty}-${number}`,
    number,
    difficulty,
    title,
    concept,
    description,
    skills,
    availability,
    scene,
  };
  return number > 1 ? { ...base, unlockAfter: `${difficulty}-${number - 1}` } : base;
};

export const CAMPAIGN_MISSIONS: CampaignMission[] = [
  mission('easy', 1, 'The Central Connection', 'Star topology', 'Build a star, observe its single point of failure, diagnose it, and restore service.', ['Cable endpoints', 'Trace packets', 'Diagnose a switch'], 'playable', 'star'),
  mission('easy', 2, 'The Backup Path', 'Redundancy', 'Add an alternate route, break the primary link, and prove traffic can recover.', ['Build backup links', 'Observe rerouting', 'Control cable cost'], 'playable'),
  mission('easy', 3, 'Mesh Rescue', 'Partial mesh', 'Design multiple valid paths and balance resilience against latency and cost.', ['Create a partial mesh', 'Fail links', 'Compare valid designs'], 'playable'),
  mission('easy', 4, 'Who Can Talk?', 'IPv4 and subnet masks', 'Repair incompatible and duplicate endpoint addressing, then prove same-subnet reachability.', ['Edit IPv4 settings', 'Detect duplicates', 'Test local reachability'], 'playable'),
  mission('easy', 5, 'Divide the Office', 'VLAN segmentation', 'Separate Finance, Engineering, and Guest traffic on a managed switch.', ['Assign access VLANs', 'Inspect tags', 'Test allowed and denied flows'], 'playable'),
  mission('easy', 6, 'Crossing Networks', 'Routing and gateways', 'Join two subnets through a router and repair gateway or route mistakes.', ['Configure interfaces', 'Set gateways', 'Read traceroute hops'], 'playable'),
  mission('easy', 7, 'Find the Broken Link', 'Troubleshooting', 'Use evidence to locate a randomly selected physical or configuration fault.', ['Ping methodically', 'Inspect devices', 'Confirm the root cause'], 'coming-soon'),
  mission('easy', 8, 'Wireless Office', 'Wi-Fi security', 'Deploy employee and guest wireless access without exposing protected resources.', ['Configure an SSID', 'Choose secure auth', 'Separate guests'], 'coming-soon'),
  mission('easy', 9, 'Server Room Basics', 'DHCP, DNS, and HTTP', 'Follow a client from address assignment through name resolution to a web service.', ['Observe DORA', 'Resolve DNS', 'Diagnose a service'], 'coming-soon'),
  mission('easy', 10, 'Topology Challenge', 'Constrained design', 'Connect six endpoints and survive one failure without exceeding cost or latency limits.', ['Design freely', 'Meet a budget', 'Prove resilience'], 'coming-soon'),

  mission('medium', 1, 'Firewall Foundations', 'Ordered firewall rules', 'Permit HTTPS, protect the database, and log blocked internet traffic.', ['Order rules', 'Apply least privilege', 'Inspect matched policy'], 'playable', 'security'),
  mission('medium', 2, 'Protect the Database', 'Security zones', 'Create public, application, and database zones with a narrow trusted path.', ['Design a DMZ', 'Restrict database access', 'Avoid allow-any'], 'playable', 'security'),
  mission('medium', 3, 'VPN Access', 'Remote administration', 'Authenticate a remote administrator and restrict the encrypted tunnel to one service.', ['Terminate VPN', 'Assign tunnel IPs', 'Limit admin access'], 'playable', 'security'),
  mission('medium', 4, 'Suspicious Login', 'Authentication telemetry', 'Correlate login evidence and contain an account attack without locking out everyone.', ['Read auth logs', 'Confirm anomalies', 'Choose a scoped response'], 'coming-soon'),
  mission('medium', 5, 'DDoS Under Pressure', 'Availability defense', 'Rate-limit hostile traffic while preserving legitimate users.', ['Inspect traffic rate', 'Tune limits', 'Measure false positives'], 'coming-soon'),
  mission('medium', 6, 'Network Segmentation', 'Defense in depth', 'Contain a compromised endpoint with zones and explicit inter-segment policy.', ['Create zones', 'Test east-west traffic', 'Contain movement'], 'coming-soon'),
  mission('medium', 7, 'IDS Alert', 'Detection', 'Validate an IDS alert against packet and topology evidence before responding.', ['Inspect signatures', 'Trace traffic', 'Avoid false positives'], 'coming-soon'),
  mission('medium', 8, 'DNS Trouble', 'DNS security', 'Separate resolver failure, poisoning, and ordinary connectivity faults.', ['Inspect DNS stages', 'Validate answers', 'Restore resolution'], 'coming-soon'),
  mission('medium', 9, 'Malware Beacon', 'Outbound monitoring', 'Find periodic command traffic and isolate only the compromised host.', ['Baseline flows', 'Identify a beacon', 'Contain precisely'], 'coming-soon'),
  mission('medium', 10, 'Defense Challenge', 'Integrated defense', 'Build and defend a segmented service under a mixed incident.', ['Combine controls', 'Diagnose attacks', 'Preserve availability'], 'coming-soon'),

  mission('hard', 1, 'Zero Trust Entry', 'Identity-aware access', 'Replace network trust with explicit identity, device, and service policy.', ['Verify identity', 'Evaluate posture', 'Enforce least privilege'], 'coming-soon'),
  mission('hard', 2, 'Cloud Boundary', 'VPC security', 'Protect public, application, and data tiers across cloud network boundaries.', ['Design VPC routes', 'Apply security groups', 'Inspect flow logs'], 'coming-soon'),
  mission('hard', 3, 'Routing Under Attack', 'Dynamic routing', 'Diagnose route manipulation while maintaining a valid backup path.', ['Inspect route changes', 'Prefer trusted paths', 'Verify convergence'], 'coming-soon'),
  mission('hard', 4, 'TLS Breakdown', 'Certificates and encryption', 'Repair trust-chain and expiry failures without weakening transport security.', ['Inspect certificates', 'Restore trust', 'Verify encryption'], 'coming-soon'),
  mission('hard', 5, 'Lateral Movement', 'Microsegmentation', 'Track a multi-stage compromise and stop movement between workloads.', ['Correlate hops', 'Apply microsegments', 'Protect critical assets'], 'coming-soon'),
  mission('hard', 6, 'SIEM Correlation', 'Security operations', 'Combine network, identity, and endpoint events into a defensible incident finding.', ['Build a timeline', 'Correlate evidence', 'Prioritize alerts'], 'coming-soon'),
  mission('hard', 7, 'Ransomware Containment', 'Incident response', 'Contain spread, preserve evidence, and keep unaffected services available.', ['Map propagation', 'Isolate segments', 'Plan recovery'], 'coming-soon'),
  mission('hard', 8, 'Hybrid Cloud Pivot', 'Cloud connectivity', 'Secure private routes, VPN identity, and monitored hybrid traffic.', ['Constrain prefixes', 'Protect tunnels', 'Monitor crossings'], 'coming-soon'),
  mission('hard', 9, 'Resilience Drill', 'Disaster recovery', 'Recover service within cost, RPO, and RTO constraints after cascading failures.', ['Select backups', 'Restore dependencies', 'Measure recovery'], 'coming-soon'),
  mission('hard', 10, 'Network Architect', 'Capstone', 'Design, defend, diagnose, and recover a realistic network with multiple valid solutions.', ['Architect freely', 'Respond to incidents', 'Explain tradeoffs'], 'coming-soon'),
];

export const missionsFor = (difficulty: CampaignDifficulty): CampaignMission[] =>
  CAMPAIGN_MISSIONS.filter((candidate) => candidate.difficulty === difficulty);

export const missionById = (id: string): CampaignMission | undefined =>
  CAMPAIGN_MISSIONS.find((candidate) => candidate.id === id);

export const scoreToProgress = (score: ScoreDimensions, attempts = 1): MissionProgress => ({
  completed: true,
  bestScore: score.total,
  stars: score.total >= 90 ? 3 : score.total >= 72 ? 2 : 1,
  security: score.security,
  availability: score.availability,
  cost: score.cost,
  attempts,
  updatedAt: Date.now(),
});
