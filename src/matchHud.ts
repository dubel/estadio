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
  private bannerLeft = 0;
  private last = { score: '', clock: '', power: -1, stamina: -1 };

  /** kamera meczu na <body data-cam>: w telewizyjnej bez celownika i kursora (src/style.css) */
  setCamera(mode: string | null) {
    if (mode === null) delete document.body.dataset.cam;
    else if (document.body.dataset.cam !== mode) document.body.dataset.cam = mode;
  }

  show(on: boolean) {
    this.root.hidden = !on;
    if (!on) this.setCamera(null);
    if (!on) { this.marker.classList.remove('on'); this.userMarker.classList.remove('on'); }
    if (!on) this.banner.classList.remove('on');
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
