/** 网址加 ?feel=b 换成另一组手感，只供对比试玩，默认关闭。 */
const b = typeof location !== 'undefined' && new URLSearchParams(location.search).get('feel') === 'b';

export const FEEL = {
  /** 平飞与集中时每秒飞多远。战场宽 900。 */
  fly: b ? 520 : 420,
  focus: b ? 230 : 200,
  /** 触屏每步最多跟手多远，以及来不及跟上的部分最多欠多少。 */
  drag: b ? 40 : 15.4,
  dragDebt: b ? 60 : 150,
  /** 顿帧时战机照常听操作，只有敌人和子弹停住。 */
  steerInHitstop: b,
  /** 突进出手时先顿一下再动。 */
  dashHitstop: !b,
};
