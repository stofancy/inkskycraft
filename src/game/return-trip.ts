import type { Co } from './api';
import type { World } from './world';
import { PRACTICE_MISSIONS } from './test-options';
import { TEST_CHECKPOINTS, waveCheckpoint } from '../stages/checkpoints';
import { STAGE2_ENCOUNTERS } from '../stages/stage2';
import { rescue } from '../stages/stage2_rescue';
import { STAGE3_ENCOUNTERS } from '../stages/stage3';
import { stormEncounter } from '../stages/stage3_storm';

type Visit = typeof PRACTICE_MISSIONS[number][number];

/** 连续三人过桥取一趟最好成绩。舟和街逐处记录，不能反复救同一艘船。 */
export function missedVisits(w: World): Visit[] {
  if (w.stageIndex === 1) return w.rescued < 3 ? [PRACTICE_MISSIONS[0][0]] : [];
  const visits = PRACTICE_MISSIONS[w.stageIndex - 1] ?? [];
  return visits.filter(v => !w.rescuedAt.has(v.id)).slice(0, visits.length - w.rescued);
}

export class ReturnTrip {
  done = false;
  constructor(readonly visit: Visit, readonly finish: () => void) {}

  *run(w: World): Co {
    const id = this.visit.id;
    w.currentCheckpoint = id;
    w.scroll = TEST_CHECKPOINTS[w.stageIndex].find(p => p.id === id)!.scroll;
    w.scrollSpeed(32);
    w.caption('小满',this.visit.hint,3);
    if (id === 'RAID') {
      w.bg(2,.45);
      yield* w.bridgeRaid();
    } else if (w.stageIndex === 2) {
      const wave = STAGE2_ENCOUNTERS.find((_,i) => waveCheckpoint(2*i) === id)!;
      w.bg(2, .24 + .17*w.rescued);
      yield* w.wait(.65);
      if ('mission' in wave) {
        const team = yield* rescue(w, wave.mission);
        if (team) {
          w.caption('老盾', '接到这艘船了，走！', 1.6);
          yield* team.boat.moveBy(0,-485,1.32);
        }
      }
    } else {
      const index = STAGE3_ENCOUNTERS.findIndex((_,i) => waveCheckpoint(2*i) === id);
      const wave = STAGE3_ENCOUNTERS[index];
      w.bg(5, w.rescued);
      w.bg(4, .5);
      yield* w.wait(.45);
      if ('storm' in wave) yield* stormEncounter(w,wave.storm,wave.guards,index);
      yield* w.wait(1.25);
    }
    // 由 Game.update 在世界更新结束后收回控制权，避免 World.tick 遍历时清空敌机。
    this.done = true;
  }
}
