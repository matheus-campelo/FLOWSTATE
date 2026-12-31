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
      <div class="progress"><div><span id="meters"></span><span id="lead"></span></div><div class="bar"><i id="fill"></i><b id="opponent"></b></div></div>
      <button class="circle" id="pause" aria-label="Pausar">${icon('pause')}</button>
    </div>
    <div class="hud-combo">
      <div class="rank-badge" id="rank-badge" data-rank="D">
        <span class="beat-dot" id="beat-dot" aria-hidden="true"></span>
        <strong id="rank-letter">D</strong>
        <span id="rank-mult">×1</span>
      </div>
      <div class="zone-pill" id="zone-pill" data-zone="parkour">PARKOUR</div>
      <div class="combo-pill" id="combo-pill" hidden>
        <span id="combo-trick"></span>
        <strong id="combo-pending">+0</strong>
      </div>
      <div class="score-pill">
        <span id="flow-total">0 FLOW</span>
        <b id="coins-total">0 ★</b>
      </div>
    </div>
    <div id="flash" aria-live="polite"></div>
    <button type="button" class="qte-prompt" id="qte-prompt" hidden>
      <div class="qte-ring">
        <svg viewBox="0 0 64 64" aria-hidden="true">
          <circle class="qte-track" cx="32" cy="32" r="27"></circle>
          <circle class="qte-arc" id="qte-arc" cx="32" cy="32" r="27"></circle>
        </svg>
        <span id="qte-glyph">↑</span>
      </div>
      <div class="qte-copy">
        <strong id="qte-label">WALL-KICK!</strong>
        <small id="qte-hint">DESLIZE PARA CIMA</small>
      </div>
    </button>
    <div id="hint"></div>
    <div id="speed"></div>
  </div>
  <div class="shade" hidden>
    <section class="sheet">
      <button id="close" class="circle" aria-label="Voltar">${icon('close')}</button>
      <div class="kicker"><i></i> VOO DA ARARA</div>
      <h2></h2>
      <div class="panel" id="instructions">
        <p id="rules"></p>
        <div><b>← →</b> Arraste para os lados (carving contínuo)</div>
        <div><b>↑</b> Salte, faça Speed Vault ou Wall-Kick</div>
        <div><b>↓</b> Deslize ou desça rápido no ar</div>
        <div><b>Skate</b> Segure p/ carregar Ollie · Flicks no ar = Kickflip/Heelflip/Shuvit · ↓ pouso = Manual · Toque = Revert</div>
        <div><b>Surf</b> Carve na parede da onda · Toque = Cutback · ↑ na crista = Wave Aerial · Segure no tubo = Tube Ride</div>
        <div><b>Snowboard</b> Edge carve · ↓ = Tuck · ↑ no ar = Backflip · ← → = 360° · Segure = Grab</div>
        <div><b>QTE</b> Complete o gesto no arco para bônus Flow</div>
        <p>Encadeie manobras para multiplicar o Flow e aterrisse limpo para fazer Cash-In! Na parede do mural, salte no bico da arara.</p>
        <small>Teclado · Setas ou WASD · Espaço salta · Shift segura · F toque · P pausa</small>
      </div>
      <div class="panel" id="prefs">
        <label>Qualidade<select id="quality"><option value="auto">Automática</option><option value="ultra">Ultra</option><option value="high">Alta</option><option value="medium">Média</option><option value="low">Baixa</option><option value="minimal">Mínima</option></select></label>
        <label>Animação 15 fps (Hi-Fi)<input type="checkbox" id="stepped" checked></label>
        <label>Som<input type="checkbox" id="audio" checked></label>
        <label>Vibração<input type="checkbox" id="buzz" checked></label>
        <label>Reduzir movimento<input type="checkbox" id="reduced"></label>
      </div>
      <div class="panel" id="results">
        <div id="quase" class="quase" hidden></div>
        <p id="summary"></p>
        <p id="death-tip" class="death-tip" hidden></p>
        <div id="numbers"></div>
      </div>
      <button class="go" id="resume">CONTINUAR</button>
      <button class="go" id="restart">REVANCHE</button>
      <button id="options">Configurações</button>
      <button id="home">Voltar ao início</button>
    </section>
  </div>
`;
