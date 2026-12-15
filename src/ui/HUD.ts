export class HUD {
  private readonly startOverlay: HTMLElement;
  private readonly startBtn: HTMLButtonElement;
  private readonly crosshairRing: HTMLElement;
  private readonly chargeWrap: HTMLElement;
  private readonly chargeFill: HTMLElement;
  private readonly promptPill: HTMLElement;
  private readonly resetBtn: HTMLButtonElement;
  private readonly retrieveBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;

  constructor(
    root: HTMLElement,
    onStart: () => void,
    onReset: () => void,
    onRetrieve: () => void,
    onToggleMute: () => void
  ) {
    const hud = document.createElement('div');
    hud.className = 'hud-overlay';
    hud.innerHTML = `
      <div class="crosshair-wrap">
        <div class="crosshair-ring" id="crosshair-ring"></div>
        <div class="charge-bar-wrap" id="charge-wrap">
          <div class="charge-bar-fill" id="charge-fill"></div>
        </div>
        <div class="prompt-pill" id="prompt-pill"></div>
      </div>
    `;
    root.appendChild(hud);

    const topBar = document.createElement('div');
    topBar.className = 'top-bar';
    topBar.innerHTML = `
      <button class="hud-btn" id="btn-retrieve">[F] Retrieve</button>
      <button class="hud-btn" id="btn-reset">[R] Reset Room</button>
      <button class="hud-btn" id="btn-mute">[M] Audio: On</button>
    `;
    root.appendChild(topBar);

    const overlay = document.createElement('div');
    overlay.className = 'start-overlay';
    overlay.id = 'start-overlay';
    overlay.innerHTML = `
      <div class="start-card">
        <h1>Glass Laboratory</h1>
        <p class="subtitle">
          First-person architectural glass destruction sandbox. Pick up the fire extinguisher and throw it through the window.
        </p>
        <div class="controls-grid">
          <span class="key-badge">W A S D</span><span>Walk (Shift to sprint)</span>
          <span class="key-badge">Mouse</span><span>Look around · Esc pauses</span>
          <span class="key-badge">Click / E</span><span>Pick up fire extinguisher</span>
          <span class="key-badge">Hold Click</span><span>Charge throw &amp; release</span>
          <span class="key-badge">Right-Click / G</span><span>Drop gently</span>
          <span class="key-badge">F</span><span>Retrieve extinguisher</span>
          <span class="key-badge">R</span><span>Reset room</span>
          <span class="key-badge">M</span><span>Mute / unmute</span>
          <span class="key-badge">F3 / F4</span><span>Debug stats / collider outlines</span>
        </div>
        <p class="subtitle">Without mouse lock, move freely to look. Hold Alt to recenter.</p>
        <button class="start-cta" id="btn-start">Click to Enter Laboratory</button>
      </div>
    `;
    root.appendChild(overlay);

    this.startOverlay = overlay;
    this.startBtn = overlay.querySelector('#btn-start')!;
    this.crosshairRing = hud.querySelector('#crosshair-ring')!;
    this.chargeWrap = hud.querySelector('#charge-wrap')!;
    this.chargeFill = hud.querySelector('#charge-fill')!;
    this.promptPill = hud.querySelector('#prompt-pill')!;
    this.resetBtn = topBar.querySelector('#btn-reset')!;
    this.retrieveBtn = topBar.querySelector('#btn-retrieve')!;
    this.muteBtn = topBar.querySelector('#btn-mute')!;

    this.startBtn.addEventListener('click', onStart);
    this.retrieveBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onRetrieve();
    });
    this.resetBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onReset();
    });
    this.muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onToggleMute();
    });
  }

  public setLocked(locked: boolean): void {
    this.startOverlay.classList.toggle('hidden', locked);
  }

  public setMuted(muted: boolean): void {
    this.muteBtn.textContent = muted ? '[M] Audio: Off' : '[M] Audio: On';
  }

  public update(
    isAimingAtExtinguisher: boolean,
    isHeld: boolean,
    isCharging: boolean,
    charge: number
  ): void {
    this.crosshairRing.classList.toggle('interactable', isAimingAtExtinguisher && !isHeld);
    this.crosshairRing.classList.toggle('carrying', isHeld);

    this.chargeWrap.classList.toggle('visible', isHeld && isCharging);
    this.chargeFill.style.width = `${Math.round(charge * 100)}%`;

    if (!isHeld && isAimingAtExtinguisher) {
      this.promptPill.textContent = 'Click or [E] Pick up Fire Extinguisher';
      this.promptPill.classList.add('visible');
    } else if (isHeld && !isCharging) {
      this.promptPill.textContent = 'Hold Click to Throw  •  [G] Drop';
      this.promptPill.classList.add('visible');
    } else {
      this.promptPill.classList.remove('visible');
    }
  }
}
