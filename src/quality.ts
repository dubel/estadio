// Adaptacyjna skala renderu (algorytm z Nocturne, ~/.claude/skills/threejs-stylizowany-render, pkt 5): czasy klatek
// zbierane w oknach ok. 1 s, bez najdłuższej klatki okna (pojedyncze przycięcie nie zmienia skali).
// load = czas okna / (klatki × budżet 60 FPS). W dół o krok, gdy 2 okna z rzędu load > 1,16 albo jedno > 1,45
// (o 2 kroki przy > 1,85); w górę po `recovery` spokojnych oknach (load < 1,04). Spadek w okresie próbnym po
// podniesieniu podwaja `recovery` (do 60 okien) — bez oscylacji między dwiema skalami. Testy: tools/test_quality.mjs.

export const SCALES = [1, 0.88, 0.77, 0.67, 0.58];

const BUDGET_MS = 1000 / 60;
const WINDOW_MS = 1000;
const SETTLE_FRAMES = 4;      // klatki po zmianie rozdzielczości: realokacja celów, nie mierzymy
const STALL_MS = 2000;        // powrót z karty, debugger: zaczynamy próbkę od nowa
const RECOVERY_START = 7;
const RECOVERY_MAX = 60;       // Nocturne: 28; przy vsync każda nieudana próba to sekunda w 30 FPS
const PROBATION = 4;

export class AdaptiveScale {
  step = 0;
  private elapsed = 0;
  private frames = 0;
  private longest = 0;
  private settle = SETTLE_FRAMES;
  private over = 0;           // kolejne okna z load > 1,16
  private calm = 0;           // kolejne okna z load < 1,04
  private recovery = RECOVERY_START;
  private probation = 0;      // okna po podniesieniu skali

  get scale() {
    return SCALES[this.step];
  }

  /** Czas ostatniej klatki (ms). Zwraca true, gdy skala się zmieniła (zmień rozdzielczość przed następną klatką). */
  frame(dt: number): boolean {
    if (dt > STALL_MS) {
      this.reset();
      return false;
    }
    if (this.settle > 0) {
      this.settle--;
      return false;
    }
    this.elapsed += dt;
    this.frames++;
    this.longest = Math.max(this.longest, dt);
    if (this.elapsed < WINDOW_MS || this.frames < 3) return false;

    const load = (this.elapsed - this.longest) / ((this.frames - 1) * BUDGET_MS);
    this.reset();
    if (this.probation > 0) this.probation--;

    let down = 0;
    if (load > 1.85) down = 2;
    else if (load > 1.45) down = 1;
    else if (load > 1.16 && ++this.over >= 2) down = 1;
    if (load <= 1.16) this.over = 0;

    if (down > 0 && this.step < SCALES.length - 1) {
      // Nieudana próba podniesienia: wracamy tylko na poprzednią skalę (przy vsync o krok za dużo = klatka 2×)
      if (this.probation > 0) {
        this.recovery = Math.min(RECOVERY_MAX, this.recovery * 2);
        down = 1;
      }
      this.probation = 0;
      return this.set(Math.min(SCALES.length - 1, this.step + down));
    }
    this.calm = load < 1.04 ? this.calm + 1 : 0;
    if (this.calm >= this.recovery && this.step > 0) {
      this.probation = PROBATION;
      return this.set(this.step - 1);
    }
    return false;
  }

  private set(step: number) {
    this.step = step;
    this.over = 0;
    this.calm = 0;
    this.settle = SETTLE_FRAMES;
    return true;
  }

  private reset() {
    this.elapsed = 0;
    this.frames = 0;
    this.longest = 0;
  }
}
