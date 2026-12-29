import { initMobilePlatform } from './platform';
import './ui/styles.css';
import { playArara } from './ui/arara-game';

async function start(container: HTMLDivElement) {
  const params = new URLSearchParams(location.search);
  if (params.get('mode') === 'm1' || params.has('classic')) {
    const { GameApp } = await import('./ui/game-app');
    return new GameApp({ container, platformInit: initMobilePlatform });
  }
  return playArara(container);
}

const root = document.querySelector<HTMLDivElement>('#app');
if (root)
  void start(root).then((game) => {
    window.addEventListener('pagehide', (e) => {
      if (!e.persisted) game.dispose();
    });
  });
