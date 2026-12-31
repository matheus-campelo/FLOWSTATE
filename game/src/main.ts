import { playArara } from './ui/arara-game';

const root = document.querySelector<HTMLDivElement>('#app');
if (root) {
  const game = playArara(root);
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) game.dispose();
  });
}
