import { Progression, type CombatWorld, type DamageSource } from './progression';
import { CompanionSystem } from './companion';

export type ComboEvent = 'shoot' | 'weaponChange' | 'brushRelease' | 'seal' | 'focus';
interface Event { kind: ComboEvent; source?: DamageSource; time: number; serial: number }
export interface ComboMove { id: string; name: string; sequence: ComboEvent[]; window: number; cost: number; description: string; talent?: string }

export const COMBO_MOVES: ComboMove[] = [
  { id: 'drawcut', name: '跟笔追击', sequence: ['shoot', 'brushRelease'], window: 2.2, cost: 0.08, description: '命中 → 收笔：赤燕沿预示线追击', talent: 'W1' },
  { id: 'jade', name: '收笔护航', sequence: ['focus', 'brushRelease'], window: 3.5, cost: 0.06, description: '集中 → 收笔：老盾展开有限护盾', talent: 'Q2' },
  { id: 'prison', name: '圈封标记', sequence: ['brushRelease', 'seal'], window: 1, cost: 0.12, description: '收笔成封：墨鸢标记有效敌人', talent: 'W2' },
  { id: 'lance', name: '标记追雷', sequence: ['focus', 'weaponChange', 'shoot'], window: 2.5, cost: 0.08, description: '集中 → 换色 → 命中：墨鸢指向目标', talent: 'T1' },
];

/** 预按序列长度降序排列，避免每次 record() 分配并重排数组。 */
const SORTED_MOVES: readonly ComboMove[] = [...COMBO_MOVES].sort((a, b) => b.sequence.length - a.sequence.length);

export class ComboSystem {
  readonly moves = COMBO_MOVES;
  lastName = '';
  lastTimer = 0;
  total = 0;
  private events: Event[] = [];
  private time = 0;
  private serial = 0;
  private lastShoot = -10;
  private cooldown = new Map<string, number>();

  constructor(readonly w: CombatWorld, readonly progression: Progression, readonly companions: CompanionSystem) {}

  resetRun(): void { this.total = 0; this.resetStage(); }

  resetStage(): void {
    this.events.length = 0;
    this.lastName = '';
    this.lastTimer = 0;
    this.cooldown.clear();
    this.lastShoot = -10;
  }

  update(dt: number): void {
    this.time += dt;
    if (this.lastTimer > 0) this.lastTimer = Math.max(0, this.lastTimer - dt);
    const ev = this.events;
    let w = 0;
    const cutoff = this.time - 6;
    for (let i = 0; i < ev.length; i++) if (ev[i].time >= cutoff) ev[w++] = ev[i];
    ev.length = w;
  }

  record(kind: ComboEvent, source?: DamageSource): string | null {
    if (!this.w.player.alive) return null;
    if (kind === 'shoot') {
      if (source !== 'red' && source !== 'blue' && source !== 'purple') return null;
      const previous = this.events[this.events.length - 1];
      if (this.time - this.lastShoot < 0.18 && previous?.kind === 'shoot' && previous.source === source) return null;
      if (previous?.kind === 'shoot' && previous.source === source) { previous.time = this.time; this.lastShoot = this.time; return null; }
      this.lastShoot = this.time;
    }
    this.events.push({ kind, source, time: this.time, serial: ++this.serial });
    if (this.events.length > 24) this.events.shift();

    for (let i = 0; i < SORTED_MOVES.length; i++) {
      const move = SORTED_MOVES[i];
      if (move.talent && !this.progression.has(move.talent)) continue;
      if ((this.cooldown.get(move.id) ?? 0) > this.time) continue;
      if (!this.match(move)) continue;
      if (this.w.player.ink < move.cost) continue;
      if (!this.execute(move)) continue;
      this.w.player.ink -= move.cost;
      this.cooldown.set(move.id, this.time + 3.5);
      this.lastName = move.name;
      this.lastTimer = 2.6;
      this.total++;
      this.w.ui.popup(this.w.player.x, this.w.player.y - 95, `${move.name}！`, 'seal');
      if (move.talent) this.progression.trigger(move.talent);
      this.w.fx.shake(0.1);
      this.progression.grant('combat', 2);
      return move.id;
    }
    return null;
  }

  private match(move: ComboMove): boolean {
    const seq = move.sequence;
    let idx = seq.length - 1;
    let lastSerial = -1;
    const ev = this.events;
    for (let i = ev.length - 1; i >= 0 && idx >= 0; i--) {
      const e = ev[i];
      if (this.time - e.time > move.window) break;
      if (e.kind === seq[idx]) {
        if (idx === seq.length - 1) lastSerial = e.serial;
        idx--;
      }
    }
    return idx < 0 && lastSerial === this.serial;
  }

  private execute(move: ComboMove): boolean {
    switch (move.id) {
      case 'drawcut': return this.companions.burst('chiyan', 1);
      case 'jade': return this.companions.burst('laodun', 1);
      case 'prison':
      case 'lance': return this.companions.burst('moyuan', 1);
    }
    return false;
  }
}
