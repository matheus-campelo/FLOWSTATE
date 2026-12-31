import { playArara } from './ui/arara-game';

const root = document.querySelector<HTMLDivElement>('#app');
if (root) {
  const isolated = root.hasAttribute('data-m0b') || new URLSearchParams(location.search).get('m0b') === '1';
  const game = playArara(root, isolated);
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) game.dispose();
  });
}
