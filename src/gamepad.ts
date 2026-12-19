/**
 * Pad (Gamepad API, układ standardowy: Xbox). Odczyt raz na klatkę: gałki z martwą strefą, spust, zbocza przycisków.
 * Przyciski układu standardowego: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 View, 9 Menu, 12–15 krzyżak.
 */
export const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } as const;

const DEAD = 0.18;

function stick(x: number, y: number): [number, number] {
  const m = Math.hypot(x, y);
  if (m < DEAD) return [0, 0];
  // (martwa strefa promieniowa, przeskalowana do 0..1)
  const k = Math.min(1, (m - DEAD) / (1 - DEAD)) / m;
  return [x * k, y * k];
}

export class Pad {
  connected = false;
  /** lewa gałka: x w prawo, y w przód (w górę gałki) */
  readonly move = { x: 0, y: 0 };
  readonly look = { x: 0, y: 0 };
  sprint = 0;
  private held: boolean[] = [];
  private prev: boolean[] = [];

  poll() {
    const pads = navigator.getGamepads?.() ?? [];
    const g = Array.from(pads).find((p) => p && p.connected && p.mapping === 'standard') ?? Array.from(pads).find((p) => p && p.connected);
    this.connected = !!g;
    this.prev = this.held;
    if (!g) {
      this.held = [];
      this.move.x = this.move.y = this.look.x = this.look.y = this.sprint = 0;
      return;
    }
    [this.move.x, this.move.y] = stick(g.axes[0] ?? 0, -(g.axes[1] ?? 0));
    [this.look.x, this.look.y] = stick(g.axes[2] ?? 0, g.axes[3] ?? 0);
    this.held = g.buttons.map((b) => b.pressed || b.value > 0.5);
    this.sprint = g.buttons[BTN.RT]?.value ?? 0;
  }

  down(b: number) { return !!this.held[b]; }
  pressed(b: number) { return !!this.held[b] && !this.prev[b]; }
  released(b: number) { return !this.held[b] && !!this.prev[b]; }
}
