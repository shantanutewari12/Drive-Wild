export class HUD {
  root: HTMLElement;
  speedEl: HTMLElement;
  gearEl: HTMLElement;
  infoEl: HTMLElement;
  pauseEl: HTMLElement;
  menuEl: HTMLElement;
  loadEl: HTMLElement;
  loadBar: HTMLElement;
  loadText: HTMLElement;
  minimap: HTMLCanvasElement;
  touchEl: HTMLElement;
  nitroFill: HTMLElement;
  resetBtn: HTMLButtonElement;

  constructor(host: HTMLElement) {
    host.innerHTML = `
      <div class="hud hidden" id="hud">
        <div class="topbar">
          <div id="race-info">Drive Wild</div>
          <div class="top-actions">
            <button id="btn-pause" type="button">Pause</button>
            <button id="btn-exit" type="button">Exit</button>
          </div>
        </div>
        <canvas id="minimap" width="140" height="140"></canvas>
        <div class="speedo">
          <div id="speed-val">0</div>
          <div class="unit">km/h</div>
          <div id="gear-val">N</div>
        </div>
        <div class="nitro-wrap">
          <div class="nitro-label">NITRO</div>
          <div class="nitro-track"><div id="nitro-fill"></div></div>
        </div>
        <button id="btn-reset" class="reset-btn hidden" type="button">Reset car</button>
        <div id="touch" class="touch hidden">
          <div class="steer-pad">
            <button data-act="left" type="button">◀</button>
            <button data-act="right" type="button">▶</button>
          </div>
          <div class="pedals">
            <button data-act="nitro" type="button">Nitro</button>
            <button data-act="brake" type="button">Brake</button>
            <button data-act="hand" type="button">Hand</button>
            <button data-act="gas" type="button">Gas</button>
          </div>
        </div>
      </div>
      <div id="menu" class="panel">
        <h1>Drive Wild</h1>
        <p class="tag">Mahindra-inspired SUV racing</p>
        <div class="menu-grid">
          <label>Mode
            <select id="mode">
              <option value="free">Free Drive</option>
              <option value="race">Race vs AI</option>
              <option value="trial">Time Trial</option>
            </select>
          </label>
          <label>Map
            <select id="map">
              <option value="test">Test Track</option>
              <option value="jungle">Jungle</option>
              <option value="city">City</option>
              <option value="village">Village</option>
              <option value="moon">Moon</option>
            </select>
          </label>
          <label>Quality
            <select id="quality">
              <option value="auto">Auto</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
        </div>
        <div id="garage"></div>
        <button id="btn-start" class="primary" type="button">Start</button>
        <p class="help">Desktop: WASD / arrows, Shift nitro, Space handbrake, C camera, R reset, Esc pause</p>
        <label class="tilt"><input id="tilt" type="checkbox" /> Tilt steering (mobile)</label>
      </div>
      <div id="pause" class="panel hidden">
        <h2>Paused</h2>
        <button id="btn-resume" class="primary" type="button">Resume</button>
        <button id="btn-menu" type="button">Exit to menu</button>
        <button id="btn-cam" type="button">Switch Camera</button>
      </div>
      <div id="loader" class="panel">
        <h2>Loading Drive Wild</h2>
        <div class="bar"><div id="load-bar"></div></div>
        <p id="load-text">Starting…</p>
      </div>
      <button id="btn-update" class="update-btn hidden" type="button">Update available</button>
      <div id="rotate" class="rotate hidden">Rotate to landscape for the best drive</div>
    `;
    this.root = host;
    this.speedEl = host.querySelector('#speed-val')!;
    this.gearEl = host.querySelector('#gear-val')!;
    this.infoEl = host.querySelector('#race-info')!;
    this.pauseEl = host.querySelector('#pause')!;
    this.menuEl = host.querySelector('#menu')!;
    this.loadEl = host.querySelector('#loader')!;
    this.loadBar = host.querySelector('#load-bar')!;
    this.loadText = host.querySelector('#load-text')!;
    this.minimap = host.querySelector('#minimap')!;
    this.touchEl = host.querySelector('#touch')!;
    this.nitroFill = host.querySelector('#nitro-fill')!;
    this.resetBtn = host.querySelector('#btn-reset')!;
  }

  setLoading(p: number, text: string): void {
    this.loadBar.style.width = `${Math.round(p * 100)}%`;
    this.loadText.textContent = text;
  }

  hideLoader(): void {
    this.loadEl.classList.add('hidden');
  }

  showMenu(show: boolean): void {
    this.menuEl.classList.toggle('hidden', !show);
  }

  showHud(show: boolean): void {
    this.root.querySelector('#hud')!.classList.toggle('hidden', !show);
  }

  showPause(show: boolean): void {
    this.pauseEl.classList.toggle('hidden', !show);
  }

  setSpeed(kmh: number, throttle: number): void {
    this.speedEl.textContent = String(Math.round(Math.abs(kmh)));
    this.gearEl.textContent = kmh < -1 ? 'R' : throttle > 0 ? 'D' : 'N';
  }

  setInfo(text: string): void {
    this.infoEl.textContent = text;
  }

  setNitro(amount: number): void {
    this.nitroFill.style.width = `${Math.round(Math.max(0, Math.min(1, amount)) * 100)}%`;
  }

  showReset(show: boolean): void {
    this.resetBtn.classList.toggle('hidden', !show);
  }
}
