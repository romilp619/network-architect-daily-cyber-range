import { context, requestExpandedMode } from '@devvit/web/client';

const startButton = document.getElementById('start-button') as HTMLButtonElement;
const operator = document.getElementById('operator') as HTMLParagraphElement;

startButton.addEventListener('click', (event) => {
  requestExpandedMode(event, 'game');
});

operator.textContent = `Signed in as ${context.username ?? 'analyst'}`;
