import { Scene } from 'phaser';

export class MainMenu extends Scene {
  constructor() {
    super('MainMenu');
  }

  create(): void {
    this.render();
    this.scale.on('resize', () => this.render());
    this.input.once('pointerdown', () => this.scene.start('Game'));
  }

  private render(): void {
    const { width, height } = this.scale;
    const scale = Math.min(width / 1024, height / 768);
    const centerX = width / 2;

    this.cameras.resize(width, height);
    this.children.removeAll();
    this.cameras.main.setBackgroundColor(0x071018);

    this.add.rectangle(centerX, height / 2, width, height, 0x071018);
    this.drawGrid(width, height);

    this.add
      .text(centerX, height * 0.14, 'Breachline SOC', {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(58 * scale)}px`,
        color: '#f4fbff',
        align: 'center',
      })
      .setOrigin(0.5);

    this.add
      .text(centerX, height * 0.23, 'Daily cybersecurity command challenge', {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(24 * scale)}px`,
        color: '#26f0c7',
        align: 'center',
      })
      .setOrigin(0.5);

    this.add
      .text(
        centerX,
        height * 0.35,
        'Triage live incidents. Protect systems. Defend access. Analyze signals. Contain the breach.',
        {
          fontFamily: 'Arial',
          fontSize: `${Math.round(24 * scale)}px`,
          color: '#c8d7e1',
          align: 'center',
          wordWrap: { width: Math.min(760, width * 0.86) },
        }
      )
      .setOrigin(0.5);

    const panelWidth = Math.min(680, width * 0.84);
    this.add
      .rectangle(centerX, height * 0.56, panelWidth, 178 * scale, 0x0f1d2a, 0.98)
      .setStrokeStyle(2, 0x26f0c7, 0.6);

    this.add
      .text(centerX, height * 0.49, 'How to score', {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(26 * scale)}px`,
        color: '#f7c948',
      })
      .setOrigin(0.5);

    this.add
      .text(
        centerX,
        height * 0.58,
        'Choose the best security response for each incident. Fast correct calls boost the whole subreddit defense score.',
        {
          fontFamily: 'Arial',
          fontSize: `${Math.round(22 * scale)}px`,
          color: '#f4fbff',
          align: 'center',
          wordWrap: { width: panelWidth * 0.82 },
        }
      )
      .setOrigin(0.5);

    this.add
      .text(centerX, height * 0.79, 'Tap to enter the SOC', {
        fontFamily: 'Arial Black',
        fontSize: `${Math.round(32 * scale)}px`,
        color: '#071018',
        backgroundColor: '#26f0c7',
        padding: { x: Math.round(26 * scale), y: Math.round(12 * scale) },
      })
      .setOrigin(0.5);
  }

  private drawGrid(width: number, height: number): void {
    const graphics = this.add.graphics();
    graphics.lineStyle(1, 0x173044, 0.65);

    for (let x = 0; x <= width; x += 48) {
      graphics.lineBetween(x, 0, x, height);
    }

    for (let y = 0; y <= height; y += 48) {
      graphics.lineBetween(0, y, width, y);
    }

    graphics.lineStyle(2, 0x26f0c7, 0.45);
    graphics.strokeRect(width * 0.08, height * 0.08, width * 0.84, height * 0.84);
  }
}
