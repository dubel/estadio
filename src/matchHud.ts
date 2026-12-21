/**
 * Ekran meczu: tablica wyników z zegarem, komunikaty (gol, aut, przerwa), pasek siły strzału, kondycja,
 * podpowiedź sterowania. Elementy w #match-hud (index.html), wygląd w src/style.css.
 */
export class MatchHud {
  private readonly root = document.getElementById('match-hud')!;
  private readonly score = this.root.querySelector('.mh-score') as HTMLElement;
  private readonly clock = this.root.querySelector('.mh-clock') as HTMLElement;
  private readonly banner = this.root.querySelector('.mh-banner') as HTMLElement;
  private readonly bannerTitle = this.root.querySelector('.mh-banner-title') as HTMLElement;
  private readonly bannerSub = this.root.querySelector('.mh-banner-sub') as HTMLElement;
  private readonly power = this.root.querySelector('.mh-power') as HTMLElement;
  private readonly powerFill = this.root.querySelector('.mh-power-fill') as HTMLElement;
  private readonly stamina = this.root.querySelector('.mh-stamina-fill') as HTMLElement;
  private readonly hint = this.root.querySelector('.mh-hint') as HTMLElement;
  private readonly marker = this.root.querySelector('.mh-ball') as HTMLElement;
  private readonly userMarker = this.root.querySelector('.mh-user') as HTMLElement;
  private readonly radarEl = this.root.querySelector('.mh-radar') as HTMLCanvasElement;
  private radarOn = true;
  /** podpowiedzi sterowania na początku połowy i przy bramkarzu (domyślnie wyłączone, zapamiętywane) */
  private hintsOn = false;
  get hints() { return this.hintsOn; }
  set hints(on: boolean) {
    this.hintsOn = on;
    try { localStorage.setItem('estadio.podpowiedzi', on ? '1' : '0'); } catch { /* jw. */ }
  }
  private bannerLeft = 0;
  private last = { score: '', clock: '', power: -1, stamina: -1 };

  /** kamera meczu na <body data-cam>: w telewizyjnej bez celownika i kursora (src/style.css) */
  setCamera(mode: string | null) {
    if (mode === null) delete document.body.dataset.cam;
    else if (document.body.dataset.cam !== mode) document.body.dataset.cam = mode;
  }

  /** radar włączony / wyłączony (zapamiętane w przeglądarce) */
  get radar() { return this.radarOn; }
  set radar(on: boolean) {
    this.radarOn = on;
    try { localStorage.setItem('estadio.radar', on ? '1' : '0'); } catch { /* (bez localStorage: do końca sesji) */ }
    if (!on) this.drawRadar(null);
  }

  constructor() {
    try { this.radarOn = localStorage.getItem('estadio.radar') !== '0'; } catch { /* domyślnie włączony */ }
    try { this.hintsOn = localStorage.getItem('estadio.podpowiedzi') === '1'; } catch { /* domyślnie wyłączone */ }
  }

  /**
   * radar: boisko widziane z góry jak z kamery z boku (z trybuny głównej): długość boiska (z) w poziomie, druga
   * strona boiska (+x) u góry. Kropki: ŁKS czerwone, Widzew żółte, piłka biała, sterowany zawodnik z obwódką.
   * null: chowa radar (wyłączony albo poza grą).
   */
  drawRadar(d: { home: { x: number; z: number }[]; away: { x: number; z: number }[]; user: { x: number; z: number } | null; ball: { x: number; z: number } | null } | null) {
    const c = this.radarEl;
    if (!d || !this.radarOn) { c.hidden = true; this.root.classList.remove('radar'); return; }
    c.hidden = false;
    this.root.classList.add('radar');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = 236, H = 156;
    if (c.width !== W * dpr) { c.width = W * dpr; c.height = H * dpr; }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const pad = 8, sx = (W - 2 * pad) / 105, sy = (H - 2 * pad) / 68;
    const X = (z: number) => pad + (z + 52.5) * sx;
    const Y = (x: number) => pad + (34 - x) * sy;
    g.fillStyle = 'rgba(8, 20, 12, 0.35)';
    g.fillRect(pad - 4, pad - 4, W - 2 * pad + 8, H - 2 * pad + 8);
    // linie boiska
    g.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    g.lineWidth = 1;
    g.strokeRect(X(-52.5), Y(34), 105 * sx, 68 * sy);
    g.beginPath(); g.moveTo(X(0), Y(34)); g.lineTo(X(0), Y(-34)); g.stroke();
    g.beginPath(); g.arc(X(0), Y(0), 9.15 * sx, 0, Math.PI * 2); g.stroke();
    for (const s of [-1, 1]) {
      g.strokeRect(Math.min(X(s * 52.5), X(s * 36)), Y(20.16), 16.5 * sx, 40.32 * sy);
      g.strokeRect(Math.min(X(s * 52.5), X(s * 47)), Y(9.16), 5.5 * sx, 18.32 * sy);
    }
    const dot = (p: { x: number; z: number }, r: number, fill: string) => {
      g.beginPath(); g.arc(X(p.z), Y(p.x), r, 0, Math.PI * 2); g.fillStyle = fill; g.fill();
    };
    for (const p of d.away) dot(p, 3, 'rgba(255, 214, 40, 0.95)');
    for (const p of d.home) dot(p, 3, 'rgba(230, 40, 50, 0.95)');
    if (d.user) {
      dot(d.user, 4, 'rgba(230, 40, 50, 1)');
      g.beginPath(); g.arc(X(d.user.z), Y(d.user.x), 6, 0, Math.PI * 2); g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 1.5; g.stroke();
    }
    if (d.ball) dot(d.ball, 2.4, '#ffffff');
  }

  show(on: boolean) {
    this.root.hidden = !on;
    if (!on) this.setCamera(null);
    if (!on) { this.marker.classList.remove('on'); this.userMarker.classList.remove('on'); }
    if (!on) this.banner.classList.remove('on');
    if (!on) this.drawRadar(null);
  }

  setScore(home: number, away: number, seconds: number) {
    const s = `${home} : ${away}`;
    if (s !== this.last.score) {
      this.last.score = s;
      this.score.textContent = s;
      this.score.classList.remove('flash');
      void this.score.offsetWidth;
      this.score.classList.add('flash');
    }
    const m = Math.floor(seconds / 60), c = `${String(m).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
    if (c !== this.last.clock) { this.last.clock = c; this.clock.textContent = c; }
  }

  /** komunikat na środku na `secs` s (gol: duży) */
  say(title: string, sub = '', secs = 2.5, big = false) {
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = sub;
    this.banner.classList.toggle('big', big);
    this.banner.classList.remove('on');
    void this.banner.offsetWidth;
    this.banner.classList.add('on');
    this.bannerLeft = secs;
  }

  setPower(v: number | null) {
    const k = v === null ? -1 : Math.round(v * 100);
    if (k === this.last.power) return;
    this.last.power = k;
    this.power.classList.toggle('on', v !== null);
    if (v !== null) {
      this.powerFill.style.width = `${k}%`;
      this.power.classList.toggle('hot', v > 0.85);
    }
  }

  setStamina(v: number) {
    const k = Math.round(v * 100);
    if (k === this.last.stamina) return;
    this.last.stamina = k;
    this.stamina.style.width = `${k}%`;
    this.stamina.parentElement!.classList.toggle('low', v < 0.3);
  }

  /** znacznik piłki (src/fp.ts: pointer): strzałka na krawędzi albo grot nad daleką piłką; null chowa */
  setBallMarker(m: { x: number; y: number; angle: number; far: boolean } | null) {
    const el = this.marker;
    el.classList.toggle('on', m !== null);
    if (!m) return;
    el.classList.toggle('far', m.far);
    el.style.left = `${(m.x * 100).toFixed(2)}%`;
    el.style.top = `${(m.y * 100).toFixed(2)}%`;
    // (grot w dół; strzałka obrócona w stronę piłki: kąt od „w dół” — przy krawędzi wskazuje na zewnątrz)
    el.style.transform = `translate(-50%, ${m.far ? '-100%' : '-50%'}) rotate(${m.far ? 0 : m.angle}rad)`;
  }

  /** znacznik nad sterowanym zawodnikiem (kamery z zewnątrz): numer i nazwisko, pasek kondycji */
  setUserMarker(m: { x: number; y: number } | null, name = '', stamina = 1) {
    const el = this.userMarker;
    el.classList.toggle('on', m !== null);
    if (!m) return;
    if (name !== this.userName) { this.userName = name; this.userLabel.textContent = name; }
    this.userStamina.style.width = `${Math.round(stamina * 100)}%`;
    el.style.left = `${(m.x * 100).toFixed(2)}%`;
    el.style.top = `${(m.y * 100).toFixed(2)}%`;
  }
  private userName = '';
  private readonly userLabel = this.root.querySelector('.mh-user-name') as HTMLElement;
  private readonly userStamina = this.root.querySelector('.mh-user-stamina') as HTMLElement;

  setHint(text: string | null) {
    this.hint.hidden = !text;
    if (text) this.hint.textContent = text;
  }

  update(dt: number) {
    if (this.bannerLeft > 0) {
      this.bannerLeft -= dt;
      if (this.bannerLeft <= 0) this.banner.classList.remove('on');
    }
  }
}
