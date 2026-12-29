import './ui/styles.css';

import { initMobilePlatform } from './platform';
import { GameApp } from './ui/game-app';

const appRoot = document.querySelector<HTMLDivElement>('#app');

if (appRoot) {
  const game = new GameApp({
    container: appRoot,
    platformInit: initMobilePlatform,
  });

  window.addEventListener(
    'pagehide',
    () => {
      game.dispose();
    },
    { once: true },
  );
}
