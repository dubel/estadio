import { BTN, type Pad } from './gamepad';

/**
 * Nakładki menu (menu główne, pauza): pokazywanie i obsługa padem — krzyżak / lewa gałka przesuwa fokus po
 * przyciskach i listach, w lewo/w prawo zmienia wartość listy, A wybiera, B: `onBack`.
 */
export class Menu {
  private stickHeld = false;
  onBack: (() => void) | null = null;

  constructor(readonly el: HTMLElement) {}

  get open() { return !this.el.classList.contains('hidden'); }

  show() {
    this.el.classList.remove('hidden');
    this.el.setAttribute('aria-hidden', 'false');
    this.items()[0]?.focus();
  }

  hide() {
    this.el.classList.add('hidden');
    this.el.setAttribute('aria-hidden', 'true');
  }

  private items() {
    return Array.from(this.el.querySelectorAll<HTMLElement>('button, select')).filter((e) => e.offsetParent !== null);
  }

  /** pad (po poll) */
  update(pad: Pad) {
    if (!this.open || !pad.connected) return;
    const items = this.items();
    if (!items.length) return;
    const at = Math.max(0, items.indexOf(document.activeElement as HTMLElement));
    const y = pad.move.y, x = pad.move.x;
    const stick = Math.abs(y) > 0.6 || Math.abs(x) > 0.6;
    const edge = stick && !this.stickHeld;
    this.stickHeld = stick;
    const up = pad.pressed(BTN.UP) || (edge && y > 0.6), down = pad.pressed(BTN.DOWN) || (edge && y < -0.6);
    const left = pad.pressed(BTN.LEFT) || (edge && x < -0.6), right = pad.pressed(BTN.RIGHT) || (edge && x > 0.6);
    const cur = items[at];
    if (down) items[(at + 1) % items.length].focus();
    else if (up) items[(at - 1 + items.length) % items.length].focus();
    else if ((left || right) && cur instanceof HTMLSelectElement) {
      cur.selectedIndex = (cur.selectedIndex + (right ? 1 : -1) + cur.options.length) % cur.options.length;
      cur.dispatchEvent(new Event('change'));
    } else if (pad.pressed(BTN.A) && cur instanceof HTMLButtonElement) cur.click();
    else if (pad.pressed(BTN.B)) this.onBack?.();
  }
}
