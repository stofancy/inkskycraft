// 每种玩法的规矩都写在这张表里。加一种玩法只添一行，不用到各处补「也不是它」。
export interface ModeRules {
  /** 得分算不算主线最高分。 */
  record: boolean;
  /** 残机打光后能不能续关。 */
  continues: boolean;
  /** 结算之后去下一幕，还是回标题。 */
  next: 'stage' | 'title';
  /** 打赢首领发不发墨谱。 */
  inkScore: boolean;
  /** 阵亡会掉火力，最低掉到几级。stage 按幕保底。 */
  powerFloor: number | 'stage';
  /** 横划自带火墙、竖划出枪这些三色笔效。 */
  colorStroke: boolean;
  /** 只带飞机和笔：锁朱色，不带伙伴、招式和连招，不升级，不掉东西。 */
  bare: boolean;
}

const STORY: ModeRules = { record: true, continues: true, next: 'stage', inkScore: true, powerFloor: 'stage', colorStroke: true, bare: false };

export const MODE_RULES = {
  story: STORY,
  /** 演武，含失手重练和接弹四式。 */
  practice: { ...STORY, record: false, next: 'title', inkScore: false },
  /** 幕末回援。途中得分本来就不变。 */
  returnTrip: { ...STORY, continues: false, inkScore: false },
  race: { ...STORY, record: false, continues: false, next: 'title', powerFloor: 1 },
  nine: { ...STORY, record: false, continues: false, next: 'title', inkScore: false, colorStroke: false },
  /** 试旗。 */
  flags: { record: false, continues: false, next: 'title', inkScore: false, powerFloor: 'stage', colorStroke: false, bare: true },
} satisfies Record<string, ModeRules>;
