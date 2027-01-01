const paths = {
  sound:
    '<path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/><path d="M16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/><path d="m16 9 6 6m-6 0 6-6"/>',
  settings:
    '<path d="m10 2 4 0 .55 2.3 2.1.9 2.2-1.1 2.8 3-1.3 2 .8 2.1 2 .75-.4 3.5-2.5.25-1.1 2 1 2-3.1 2.1-1.8-1.6-2.2.45-.9 2.05H9l-.65-2.45-2.1-1-2.05 1-2-3.25 1.55-1.8L3.2 13 1 12.2l.35-3.6 2.4-.5 1-1.9-.8-2 3.3-1.9 1.5 1.6Z" transform="translate(.5 .5) scale(.94)"/><circle cx="12" cy="12" r="3.5"/>',
  pause: '<path stroke-width="5" d="M8 5v14M16 5v14"/>',
  pin: '<path d="M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  flag: '<path d="M4 22V4q4-3 8 0t8 0v10q-4 3-8 0t-8 0"/>',
  race: '<path d="m4 4 7 8-7 8m9-16 7 8-7 8" stroke-width="4" stroke-linecap="butt"/>',
  duel: '<circle cx="9" cy="7" r="3.5"/><path d="M2 20v-2a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v2M16 4a3.5 3.5 0 0 1 0 7M18 14q4 1 4 6"/>',
  solo: '<circle cx="12" cy="7" r="4"/><path d="M5 20q0-6 7-6t7 6"/>',
  restart: '<path d="M3 4v7h7M4 10a8.5 8.5 0 1 1 1 7"/>',
  medal: '<path d="M7 3h10v5a5 5 0 0 1-10 0zM7 5H3c0 5 2 7 6 7m8-7h4c0 5-2 7-6 7m-3 1v6m-5 1h10"/>',
  bolt: '<path d="M14 2 5 14h6l-1 8 9-13h-6z" fill="currentColor" stroke-width="1.2"/>',
  close: '<path d="M5 5l14 14M5 19 19 5"/>',
};
export const icon = (key: keyof typeof paths) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${paths[key]}</svg>`;

const mark = `<svg aria-hidden="true" viewBox="0 0 58 42"><path fill="#ffda30" d="M0 3h56l-9 10H11z"/><path fill="#ff6731" d="M11 17h32l-9 10H22z"/><path fill="#25efdc" d="M20 31h12L12 42z"/></svg>`;
export const view = `
  <canvas aria-label="Corrida de parkour" tabindex="0"></canvas>
  <section class="cover">
    <header><div class="brand">${mark}FLOWSTATE</div>
      <div class="icons"><button id="sound" class="circle" aria-label="Som">${icon('sound')}</button><button id="gear" class="circle" aria-label="Configurações">${icon('settings')}</button></div>
    </header>
    <div class="start">
      <div class="kicker"><i></i> PARKOUR</div>
      <h1>VOO DA<br><span>ARARA</span></h1>
      <div class="location">${icon('pin')} Rio de Janeiro <b></b> ${icon('flag')} 360 m</div>
      <div class="choices" role="group" aria-label="Modo de corrida">
        <button id="duel" aria-pressed="true">${icon('duel')}Duelo</button>
        <button id="solo" aria-pressed="false">${icon('solo')}Livre</button>
      </div>
      <button class="go" id="start">CORRER ${icon('race')}</button>
    </div>
    <button class="how" id="help"><span>?</span> Como jogar</button>
  </section>
  <div class="hud" hidden>
    <div class="hud-top">
      <div class="place"><strong id="place">1</strong><span id="outof">/2</span></div>
      <div class="progress">
        <div><span id="meters"></span><span id="lead"></span></div>
        <div class="bar"><i id="fill"></i><b id="opponent"></b></div>
      </div>
      <button class="circle" id="pause" aria-label="Pausar">${icon('pause')}</button>
    </div>
    <div class="hud-line">
      <div class="pace">
        <span class="zone-pill" id="zone-pill">PARKOUR</span>
        <span id="speed"></span>
      </div>
      <div class="score-pill">
        <span id="flow-total">0 FLOW</span>
        <span class="tokens"><i>${icon('bolt')}</i><b id="coins-total">0</b></span>
      </div>
    </div>
    <div class="activity">
      <div id="combo-pill" hidden>
        <div class="rank-badge" id="rank-badge" data-rank="D">
          <strong id="rank-letter">D</strong>
          <span id="rank-mult">×1</span>
        </div>
        <span id="combo-trick"></span>
        <strong id="combo-pending">+0</strong>
      </div>
      <div id="flash" aria-live="polite"></div>
    </div>
    <button type="button" class="qte-prompt" id="qte-prompt" hidden>
      <span class="qte-ring">
        <svg viewBox="0 0 64 64" aria-hidden="true">
          <circle class="qte-track" cx="32" cy="32" r="27"></circle>
          <circle class="qte-arc" id="qte-arc" cx="32" cy="32" r="27"></circle>
        </svg>
        <span id="qte-glyph">↑</span>
      </span>
      <span class="qte-copy">
        <strong id="qte-label">WALL-KICK!</strong>
        <small id="qte-hint">DESLIZE PARA CIMA</small>
      </span>
    </button>
    <div id="hint"></div>
  </div>
  <div class="shade" hidden>
    <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="panel-title">
      <button id="close" class="circle" aria-label="Voltar">${icon('close')}</button>
      <div class="panel-head">
        <div class="kicker"><i></i> VOO DA ARARA</div>
        <h2 id="panel-title"></h2>
      </div>
      <div class="panel" id="instructions">
        <p id="rules"></p>
        <div><b>← →</b> Arraste para escolher sua linha.</div>
        <div><b>↑</b> Pule na borda ou salte do mural.</div>
        <div><b>↓</b> Passe por baixo ou role ao aterrissar.</div>
        <div><b>Toque</b> Apoie a mão na claraboia para ganhar impulso.</div>
        <p>Encadeie manobras no ar. Um pouso limpo multiplica os pontos e soma tudo ao Flow. Se tropeçar, você perde só a sequência em aberto.</p>
        <details>
          <summary>Outros trechos</summary>
          <p><b>Skate</b> · Segure para carregar o ollie. Deslize no ar para girar e para baixo no pouso para fazer um manual.</p>
          <p><b>Surf</b> · Toque para fazer um cutback. Salte na crista ou segure dentro do tubo.</p>
          <p><b>Snowboard</b> · Deslize para baixo para acelerar. No ar, segure para agarrar a prancha ou deslize para o lado para girar.</p>
        </details>
        <small>Teclado · Setas ou WASD · Espaço salta · Shift segura · F toca · P pausa</small>
      </div>
      <div class="panel" id="prefs">
        <label>Qualidade<select id="quality"><option value="auto">Automática</option><option value="ultra">Ultra</option><option value="high">Alta</option><option value="medium">Média</option><option value="low">Baixa</option><option value="minimal">Mínima</option></select></label>
        <label>Animação em quadros<input type="checkbox" id="stepped" checked></label>
        <label>Som<input type="checkbox" id="audio" checked></label>
        <label>Vibração<input type="checkbox" id="buzz" checked></label>
        <label>Reduzir movimento<input type="checkbox" id="reduced"></label>
      </div>
      <div id="results">
        <div id="numbers">
          <div><span>Distância</span><strong id="run-distance"></strong></div>
          <div><span id="comparison-label"></span><strong id="comparison"></strong></div>
        </div>
        <div id="quase" hidden>${icon('medal')}<span></span></div>
        <div class="tallies">
          <div><span>Flow</span><strong id="run-flow"></strong></div>
          <div><span>Melhor combo</span><strong id="run-combo"></strong></div>
          <div><span id="extra-label"></span><strong id="run-extra"></strong></div>
        </div>
        <p id="duel-result" hidden></p>
        <div id="outcome" hidden>
          <strong id="summary"></strong>
          <p id="death-tip"></p>
        </div>
      </div>
      <button class="go" id="resume">CONTINUAR</button>
      <button class="go" id="restart"><span>DE NOVO</span> ${icon('restart')}</button>
      <div class="sheet-links">
        <button id="options">${icon('settings')} Ajustes</button>
        <button id="home">Voltar ao início</button>
      </div>
    </section>
  </div>
`;
