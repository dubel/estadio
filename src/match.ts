import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Lighting } from './lighting';
import { Team, makeBall, type Ball } from './team';

/**
 * Mecze (przycisk „Graj!”): na razie derby z Widzewem. Obie drużyny wybiegają razem z tunelu harmonijkowego dwiema
 * kolumnami (ŁKS bliżej południa), stają w dwóch rzędach przy linii środkowej przodem do trybuny głównej, potem
 * ustawiają się do rozpoczęcia: ŁKS w południowej połowie (rozpoczyna), Widzew w północnej; piłka na środku.
 */
export type Fixture = 'derby';

export const FIXTURES: Record<Fixture, { title: string; subtitle: string }> = {
  derby: { title: 'Derby z Widzewem', subtitle: 'ŁKS Łódź – Widzew Łódź' }
};

export class Match {
  active: Fixture | null = null;
  private readonly home: Team;
  private readonly away: Team;
  private ball: Ball | null = null;

  constructor(private readonly scene: THREE.Scene, lighting: Lighting, loader: GLTFLoader) {
    this.home = new Team(scene, lighting, loader, 'lks', 1);
    this.away = new Team(scene, lighting, loader, 'widzew', -1);
  }

  async start(fixture: Fixture) {
    this.active = fixture;
    // (kolumny 1,2 m od siebie w tunelu szerokim na 2,8 m; goście ruszają pół kroku później)
    await Promise.all([this.home.enterMatch(0.6, 0, true), this.away.enterMatch(-0.6, 0.35, false)]);
    if (!this.ball) {
      this.ball = makeBall();
      this.scene.add(this.ball.mesh);
    }
    this.ball.rest(new THREE.Vector3(0, 0, 0));
    this.ball.mesh.visible = true;
  }

  stop() {
    this.active = null;
    this.home.hide();
    this.away.hide();
    if (this.ball) this.ball.mesh.visible = false;
  }

  update(dt: number) {
    if (!this.active) return;
    this.home.update(dt);
    this.away.update(dt);
    this.ball?.update(dt);
  }
}
