import type { Enemy } from './enemy';

// 只看本帧仍在场的目标。关卡可能提前清场、跳过某一阵或从旧检查点直接进入。
// 机关优先于领队，领队退场后立即撤下指令。机关提示本身可以是不可碰撞的道具。
export function fieldGoal(enemies: readonly Enemy[], now: number): string {
  let priority = '', fighting = false;
  for (const e of enemies) {
    const d = e.data;
    if (e.dead || d.disabled) continue;
    if (e.def.sprite === 'e_inkstone') {
      if (d.decorative) return '滚石破盾';
      if (d.falling) return '躲开落石';
      return d.aimApe ? '击猿破盾' : '碎石补墨';
    }
    switch (d.cue) {
      case 'gate': return '横划破炮';
      case 'convoy': return d.axle ? '横划断车轴' : '';
      case 'rope': return d.weakWeapon === 'blue' ? '松手放船' : '划断紫缆';
      case 'ferry': return '停在光圈内';
      case 'riverSeal': return d.ready ? '松手解锁' : '圈住锁芯';
      case 'pursuit': return d.boarding ? '靠近灯舟' : '击退追兵';
      case 'fork': return !d.passage.picked ? '横移选水道' : d.passage.path === 'shelter' ? '沿青岸走' : '击破领队';
      case 'riverEscort': {
        const run = d.crossing;
        if (run?.taken && now - run.taken.at < .55) return `已夺${run.seals + 1}印`;
        if (!run || run.leader.dead || run.taken || run.blocked) break;
        return run.shield ? '船后反击' : '打领队夺印';
      }
      case 'bounty': return '打领队夺印';
      case 'haul':
        if (d.net.timeLeft > 0 && !d.net.sweep) return d.net.side < 0 ? '拉网去右岸' : '拉网去左岸';
        break;
      case 'shoalRun':
        if (d.race.claimedAt) break;
        if (d.race.open) return '穿过金门';
        return now - d.race.start <= d.race.warning ? '拦下领梭' : '飞往青旗';
      case 'lanternRank': return '灭灯或穿缝';
      case 'lanternRun':
        if (!d.run.resolvedAt) return d.run.lamps.length > 1 ? '选一盏灯' : '飞过金灯';
        break;
      case 'lightning':
        if (d.weakWeapon === 'red') return '线外等雷落';
        if (d.ready) return '松手引雷';
        if (d.storm === 'seal') return '圈住金芯';
        if (d.storm === 'link') return '一笔连双柱';
        return '飞入青线';
      case 'bolt':
        if (d.bolt.hitAt === undefined && d.bolt.progress < 1) return '迎上金雷';
        break;
      case 'cloudWeb': return '穿过网隙';
      case 'lockOn':
        if (d.formation === 'gate') return '从中间穿过';
        if (d.formation === 'drum' || e.def.name === 'drum') return '击破战鼓';
        if (d.formation === 'coil') return '击破磁环';
        return d.mark ? '横移避光束' : '击落领队';
    }
    if (d.decorative || e.invulnerable) continue;
    if (d.weakLabel === '供墨盘') return '击破供墨盘';
    if (d.contentRole !== 'normal') continue;
    fighting = true;
    if (d.cue === 'fox') return '击破灯狐清弹';
    if (d.cue === 'mirrorPair') return '破镜消青瓣';
    if (e.def.name === 'drum') return '击破战鼓';
    else if (d.weakLabel === '供墨车') priority = '击破供墨车';
    else if (e.def.sprite === 'e_chariot') priority = d.rear !== undefined ? '击破车队' : '击破战车';
    else if (e.def.sprite === 'e_turtle') priority = '击破铜龟';
    else if (e.def.sprite === 'e_turret' && !d.linkTo) priority = '击破炮台';
    else if (e.def.name === 'balance') priority = '划断金线';
    else if (e.def.name === 'shieldkite') priority = '击破盾翼';
    else if (e.def.name === 'inksnail') priority = '打墨蜗断线';
    else if (e.def.name === 'arraydisc') priority = '击破阵盘';
    else if (d.enemyType === 'netspider') priority = '击破网蛛';
  }
  return priority || (fighting ? '避弹反击' : '');
}
