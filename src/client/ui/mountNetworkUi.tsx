import { createRoot } from 'react-dom/client';
import { NetworkUi } from './NetworkUi.tsx';
import './network-ui.css';

export const mountNetworkUi = (): void => {
  const root = document.querySelector<HTMLDivElement>('#network-ui-root');
  if (!root) throw new Error('Network UI root is missing.');
  createRoot(root).render(<NetworkUi />);
};
