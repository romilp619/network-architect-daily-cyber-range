import { Scene } from 'phaser';
import * as Phaser from 'phaser';
import type { DailyStateResponse, ScoreResponse } from '../../shared/api';

type Incident = {
  phase: 'PROTECT' | 'DEFEND' | 'ANALYZE' | 'CONTAIN';
  title: string;
  evidence: string;
  options: readonly string[];
  answer: number;
  lesson: string;
};

const INCIDENTS: readonly Incident[] = [
  {
    phase: 'DEFEND',
    title: 'Impossible Travel Alert',
    evidence: 'Admin login from Pune at 09:14, then Sao Paulo at 09:21. MFA push approved after 14 denials.',
    options: ['Approve, user may be travelling', 'Reset password only', 'Revoke sessions and require MFA reset', 'Block all company VPN'],
    answer: 2,
    lesson: 'Repeated MFA denials followed by approval is MFA fatigue. Revoke sessions and reset credentials plus MFA.',
  },
  {
    phase: 'ANALYZE',
    title: 'Suspicious PowerShell',
    evidence: 'Endpoint runs: powershell -nop -w hidden -enc SQBFAFgA... then connects to a new cloud host.',
    options: ['Decode and inspect command', 'Ignore encoded commands', 'Delete PowerShell from Windows', 'Email the user a warning'],
    answer: 0,
    lesson: 'Encoded hidden PowerShell is a strong investigation signal. Decode first, then scope and contain.',
  },
  {
    phase: 'PROTECT',
    title: 'Public Storage Bucket',
    evidence: 'A crawler finds invoices, access logs, and backup configs in a public object-storage bucket.',
    options: ['Rotate exposed secrets and lock the bucket', 'Rename the bucket', 'Add a longer privacy policy', 'Compress the files'],
    answer: 0,
    lesson: 'Public data exposure needs access removal, secret rotation, and review of downloaded objects.',
  },
  {
    phase: 'CONTAIN',
    title: 'Ransomware Beacon',
    evidence: 'Three workstations call the same domain every 45 seconds. One host begins renaming shared files.',
    options: ['Wait for antivirus report', 'Isolate hosts and disable shared write access', 'Restart the file server', 'Pay the note quickly'],
    answer: 1,
    lesson: 'Active encryption requires fast containment: isolate endpoints and protect shared storage.',
  },
  {
    phase: 'DEFEND',
    title: 'OAuth Consent Trap',
    evidence: 'A finance user grants a new app permission to read mail, contacts, and offline access.',
    options: ['Revoke app grant and audit mailbox rules', 'Tell the user to uninstall Chrome', 'Change Wi-Fi password', 'Archive old mail'],
    answer: 0,
    lesson: 'Malicious OAuth grants survive password changes. Revoke consent and inspect mailbox persistence.',
  },
  {
    phase: 'ANALYZE',
    title: 'DNS Tunneling Pattern',
    evidence: 'Endpoint sends thousands of long random-looking subdomain queries to one newly registered domain.',
    options: ['Block and investigate exfiltration', 'Increase DNS cache size', 'Disable all DNS forever', 'Mark as normal browsing'],
    answer: 0,
    lesson: 'High-volume random subdomains can indicate DNS tunneling. Block, scope, and inspect data loss.',
  },
  {
    phase: 'PROTECT',
    title: 'Legacy VPN Appliance',
    evidence: 'The VPN firmware is two years old. Exploit traffic for this version is trending today.',
    options: ['Patch or restrict exposure now', 'Wait for next quarter', 'Post the admin password in chat', 'Turn off logging'],
    answer: 0,
    lesson: 'Internet-facing edge devices need urgent patching or compensating controls when exploitation rises.',
  },
  {
    phase: 'CONTAIN',
    title: 'Lateral Movement',
    evidence: 'A helpdesk account starts remote sessions to domain controllers after a phishing email.',
    options: ['Disable account and collect endpoint evidence', 'Promote the account to admin', 'Delete phishing email only', 'Ignore after business hours'],
    answer: 0,
    lesson: 'Unexpected privileged movement after phishing means containment and evidence preservation.',
  },
  {
    phase: 'ANALYZE',
    title: 'Invoice Attachment',
    evidence: 'Attachment named invoice.pdf.lnk launches mshta and retrieves a script from a paste site.',
    options: ['Detonate safely and block indicators', 'Open it on your laptop', 'Forward it to accounting', 'Allow because it says PDF'],
    answer: 0,
    lesson: 'Double extensions and script launchers are phishing signals. Analyze safely and block IOCs.',
  },
  {
    phase: 'DEFEND',
    title: 'Credential Stuffing',
    evidence: 'Login failures spike from residential proxies. Successful logins hit accounts without MFA.',
    options: ['Rate limit, force MFA, reset hit accounts', 'Add more marketing emails', 'Disable password length rules', 'Trust residential IPs'],
    answer: 0,
    lesson: 'Credential stuffing needs rate limits, MFA enforcement, and reset of successfully accessed accounts.',
  },
];

export class Game extends Scene {
  private daily: DailyStateResponse | null = null;
  private incidents: Incident[] = [];
  private index = 0;
  private score = 0;
  private integrity = 100;
  private secondsLeft = 75;
  private rngState = 1;
  private timerEvent: Phaser.Time.TimerEvent | null = null;
  private hudText: Phaser.GameObjects.Text | null = null;
  private locked = false;

  constructor() {
    super('Game');
  }

  create(): void {
    this.daily = null;
    this.index = 0;
    this.score = 0;
    this.integrity = 100;
    this.secondsLeft = 75;
    this.locked = false;
    this.timerEvent?.remove(false);
    this.cameras.main.setBackgroundColor(0x071018);
    this.drawLoading();
    void this.loadDailyState();
  }

  private async loadDailyState(): Promise<void> {
    try {
      const response = await fetch('/api/daily');
      if (!response.ok) {
        throw new Error(`Daily operation failed: ${response.status}`);
      }
      this.daily = (await response.json()) as DailyStateResponse;
      this.rngState = this.daily.seed;
      this.incidents = this.pickIncidents(6);
      this.startRound();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not reach Devvit API';
      this.drawCentered(message, 0xff4d6d);
    }
  }

  private startRound(): void {
    this.timerEvent = this.time.addEvent({
      delay: 1000,
      loop: true,
      callback: () => {
        this.secondsLeft -= 1;
        this.refreshHud();
        if (this.secondsLeft <= 0) {
          this.finishMission();
        }
      },
    });
    this.drawIncident();
  }

  private drawIncident(): void {
    const incident = this.incidents[this.index];
    if (!incident) {
      this.finishMission();
      return;
    }

    const { width, height } = this.scale;
    const scale = Math.min(width / 1024, height / 768);
    this.locked = false;
    this.children.removeAll();
    this.drawBackground(width, height);

    this.add
      .text(width * 0.07, height * 0.06, this.daily?.operationName ?? 'Daily SOC Operation', {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(24 * scale)}px`,
        color: '#26f0c7',
      })
      .setOrigin(0, 0.5);

    this.hudText = this.add
      .text(width * 0.93, height * 0.06, '', {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(22 * scale)}px`,
        color: '#f7c948',
        align: 'right',
      })
      .setOrigin(1, 0.5);

    this.add
      .rectangle(width / 2, height * 0.18, width * 0.86, height * 0.16, 0x0f1d2a, 0.98)
      .setStrokeStyle(2, this.phaseColor(incident.phase), 0.75);

    this.add
      .text(width * 0.1, height * 0.13, `${incident.phase} / INCIDENT ${this.index + 1} OF ${this.incidents.length}`, {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(18 * scale)}px`,
        color: this.hex(this.phaseColor(incident.phase)),
      })
      .setOrigin(0, 0.5);

    this.add
      .text(width * 0.1, height * 0.19, incident.title, {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(30 * scale)}px`,
        color: '#f4fbff',
        wordWrap: { width: width * 0.78 },
      })
      .setOrigin(0, 0.5);

    this.add
      .rectangle(width / 2, height * 0.37, width * 0.86, height * 0.2, 0x111f2e, 0.96)
      .setStrokeStyle(1, 0x33506a, 0.9);

    this.add
      .text(width * 0.1, height * 0.31, 'EVIDENCE', {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(16 * scale)}px`,
        color: '#91a7b8',
      })
      .setOrigin(0, 0.5);

    this.add
      .text(width * 0.1, height * 0.39, incident.evidence, {
        fontFamily: 'Arial',
        fontSize: `${Math.round(23 * scale)}px`,
        color: '#f4fbff',
        wordWrap: { width: width * 0.78 },
        lineSpacing: 6,
      })
      .setOrigin(0, 0.5);

    incident.options.forEach((option, optionIndex) => {
      this.drawOption(option, optionIndex, width, height, scale);
    });

    this.refreshHud();
  }

  private drawOption(
    option: string,
    optionIndex: number,
    width: number,
    height: number,
    scale: number
  ): void {
    const y = height * (0.56 + optionIndex * 0.102);
    const rect = this.add
      .rectangle(width / 2, y, width * 0.86, height * 0.082, 0x17283a, 0.98)
      .setStrokeStyle(1, 0x3d5871, 0.85)
      .setInteractive({ useHandCursor: true });

    const label = this.add
      .text(width * 0.1, y, `${optionIndex + 1}. ${option}`, {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(19 * scale)}px`,
        color: '#f4fbff',
        wordWrap: { width: width * 0.76 },
      })
      .setOrigin(0, 0.5)
      .setInteractive({ useHandCursor: true });

    const choose = () => this.choose(optionIndex);
    rect.on('pointerdown', choose);
    label.on('pointerdown', choose);
    rect.on('pointerover', () => rect.setFillStyle(0x203a52));
    rect.on('pointerout', () => rect.setFillStyle(0x17283a));
  }

  private choose(optionIndex: number): void {
    if (this.locked) {
      return;
    }

    const incident = this.incidents[this.index];
    if (!incident) {
      return;
    }

    this.locked = true;
    const correct = optionIndex === incident.answer;
    if (correct) {
      this.score += 180 + Math.max(0, this.secondsLeft) * 3 + Math.floor(this.integrity / 4);
    } else {
      this.score += 25;
      this.integrity = Math.max(0, this.integrity - 18);
    }

    this.drawFeedback(incident, correct);
  }

  private drawFeedback(incident: Incident, correct: boolean): void {
    const { width, height } = this.scale;
    const scale = Math.min(width / 1024, height / 768);
    const color = correct ? 0x26f0c7 : 0xff4d6d;

    this.add.rectangle(width / 2, height / 2, width * 0.9, height * 0.5, 0x071018, 0.96);
    this.add
      .rectangle(width / 2, height / 2, width * 0.82, height * 0.42, 0x0f1d2a, 1)
      .setStrokeStyle(2, color, 0.95);

    this.add
      .text(width / 2, height * 0.36, correct ? 'Correct call' : 'Risk increased', {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(34 * scale)}px`,
        color: this.hex(color),
        align: 'center',
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height * 0.49, incident.lesson, {
        fontFamily: 'Arial',
        fontSize: `${Math.round(23 * scale)}px`,
        color: '#f4fbff',
        align: 'center',
        wordWrap: { width: width * 0.7 },
        lineSpacing: 6,
      })
      .setOrigin(0.5);

    const nextLabel = this.index + 1 >= this.incidents.length ? 'Finish mission' : 'Next incident';
    const button = this.add
      .text(width / 2, height * 0.67, nextLabel, {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(24 * scale)}px`,
        color: '#071018',
        backgroundColor: '#f7c948',
        padding: { x: Math.round(24 * scale), y: Math.round(10 * scale) },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });

    button.once('pointerdown', () => {
      this.index += 1;
      if (this.index >= this.incidents.length) {
        this.finishMission();
      } else {
        this.drawIncident();
      }
    });
  }

  private finishMission(): void {
    if (this.timerEvent) {
      this.timerEvent.remove(false);
      this.timerEvent = null;
    }
    this.drawCallsignChoice();
  }

  private drawCallsignChoice(): void {
    const { width, height } = this.scale;
    const scale = Math.min(width / 1024, height / 768);
    const choices = this.callsignChoices();

    this.children.removeAll();
    this.drawBackground(width, height);

    this.add
      .text(width / 2, height * 0.16, 'Mission report', {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(48 * scale)}px`,
        color: '#f4fbff',
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height * 0.28, `${this.score} pts`, {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(68 * scale)}px`,
        color: '#f7c948',
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height * 0.39, `System integrity: ${this.integrity}%`, {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(24 * scale)}px`,
        color: this.integrity >= 70 ? '#26f0c7' : '#ff4d6d',
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height * 0.5, 'Choose today\'s blue-team call sign', {
        fontFamily: 'Arial',
        fontSize: `${Math.round(23 * scale)}px`,
        color: '#c8d7e1',
        align: 'center',
      })
      .setOrigin(0.5);

    choices.forEach((choice, choiceIndex) => {
      const y = height * (0.61 + choiceIndex * 0.11);
      const button = this.add
        .text(width / 2, y, choice, {
          fontFamily: 'Arial Black',
          fontSize: `${Math.round(24 * scale)}px`,
          color: '#071018',
          backgroundColor: choiceIndex === 0 ? '#26f0c7' : '#f7c948',
          padding: { x: Math.round(24 * scale), y: Math.round(10 * scale) },
        })
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true });

      button.once('pointerdown', () => {
        void this.submitScore(choice);
      });
    });
  }

  private async submitScore(callsign: string): Promise<void> {
    this.drawCentered('Uploading mission report...', 0x26f0c7);
    try {
      const response = await fetch('/api/score', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ score: this.score, callsign }),
      });
      if (!response.ok) {
        throw new Error(`Score submit failed: ${response.status}`);
      }
      const result = (await response.json()) as ScoreResponse;
      this.drawResults(result);
    } catch {
      this.drawResults(null);
    }
  }

  private drawResults(result: ScoreResponse | null): void {
    const { width, height } = this.scale;
    const scale = Math.min(width / 1024, height / 768);
    const communityScore = result?.communityScore ?? this.daily?.communityScore ?? 0;
    const communityGoal = result?.communityGoal ?? this.daily?.communityGoal ?? 6000;
    const best = result?.personalBest ?? Math.max(this.score, this.daily?.personalBest ?? 0);
    const runs = result?.runs ?? this.daily?.runs ?? 0;
    const callsign = result?.featuredCallsign ?? this.daily?.featuredCallsign ?? 'unnamed squad';

    this.children.removeAll();
    this.drawBackground(width, height);

    this.add
      .text(width / 2, height * 0.15, 'Defense updated', {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(46 * scale)}px`,
        color: '#26f0c7',
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height * 0.29, `Best: ${best}`, {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(34 * scale)}px`,
        color: '#f7c948',
      })
      .setOrigin(0.5);

    this.add.rectangle(width / 2, height * 0.46, width * 0.78, 24 * scale, 0x17283a);
    this.add
      .rectangle(
        width * 0.11,
        height * 0.46,
        Math.max(4, width * 0.78 * Math.min(1, communityScore / communityGoal)),
        24 * scale,
        0x26f0c7
      )
      .setOrigin(0, 0.5);

    this.add
      .text(width / 2, height * 0.54, `${communityScore}/${communityGoal} subreddit defense`, {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(24 * scale)}px`,
        color: '#f4fbff',
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height * 0.64, `${runs} runs today. Active squad: ${callsign}`, {
        fontFamily: 'Arial',
        fontSize: `${Math.round(22 * scale)}px`,
        color: '#c8d7e1',
        align: 'center',
        wordWrap: { width: width * 0.78 },
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height * 0.82, 'Tap for another run', {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(28 * scale)}px`,
        color: '#071018',
        backgroundColor: '#26f0c7',
        padding: { x: Math.round(24 * scale), y: Math.round(10 * scale) },
      })
      .setOrigin(0.5);

    this.input.once('pointerdown', () => this.scene.restart());
  }

  private drawLoading(): void {
    this.drawCentered('Loading today\'s threat brief...', 0x26f0c7);
  }

  private drawCentered(message: string, color: number): void {
    const { width, height } = this.scale;
    const scale = Math.min(width / 1024, height / 768);
    this.children.removeAll();
    this.drawBackground(width, height);
    this.add
      .text(width / 2, height / 2, message, {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(28 * scale)}px`,
        color: this.hex(color),
        align: 'center',
        wordWrap: { width: width * 0.78 },
      })
      .setOrigin(0.5);
  }

  private refreshHud(): void {
    this.hudText?.setText(`Score ${this.score}   Integrity ${this.integrity}%   ${Math.max(0, this.secondsLeft)}s`);
  }

  private pickIncidents(count: number): Incident[] {
    const pool = [...INCIDENTS];
    for (let index = pool.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(this.rand() * (index + 1));
      const current = pool[index];
      const swap = pool[swapIndex];
      if (current && swap) {
        pool[index] = swap;
        pool[swapIndex] = current;
      }
    }
    return pool.slice(0, count);
  }

  private callsignChoices(): string[] {
    const first = ['Blue', 'Cipher', 'Signal', 'Zero', 'Nova', 'Patch'];
    const second = ['Harbor', 'Canary', 'Firewall', 'Key', 'Watch', 'Sentinel'];
    return [0, 1, 2].map(() => {
      const a = first[Math.floor(this.rand() * first.length)] ?? 'Blue';
      const b = second[Math.floor(this.rand() * second.length)] ?? 'Team';
      return `${a} ${b}`;
    });
  }

  private drawBackground(width: number, height: number): void {
    this.add.rectangle(width / 2, height / 2, width, height, 0x071018);
    const graphics = this.add.graphics();
    graphics.lineStyle(1, 0x173044, 0.45);
    for (let x = 0; x <= width; x += 42) {
      graphics.lineBetween(x, 0, x, height);
    }
    for (let y = 0; y <= height; y += 42) {
      graphics.lineBetween(0, y, width, y);
    }
  }

  private phaseColor(phase: Incident['phase']): number {
    if (phase === 'PROTECT') {
      return 0x26f0c7;
    }
    if (phase === 'DEFEND') {
      return 0x5aa9ff;
    }
    if (phase === 'ANALYZE') {
      return 0xf7c948;
    }
    return 0xff4d6d;
  }

  private hex(color: number): string {
    return `#${color.toString(16).padStart(6, '0')}`;
  }

  private rand(): number {
    this.rngState = Math.imul(1664525, this.rngState) + 1013904223;
    return (this.rngState >>> 0) / 4294967296;
  }
}
