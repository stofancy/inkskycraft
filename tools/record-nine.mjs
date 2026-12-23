// 普通九阵全程。固定阵号 1745，只用方向、集中、换色和鼠标笔画，不改玩家/敌人状态。
import assert from 'node:assert/strict';
import {record} from './record-game.mjs';
import {playNine} from './lab/nine-player.mjs';

const result = await record(playNine,175);
assert.equal(result.route,1745);
assert.deepEqual(result.stamps,Array(9).fill(true));
assert.deepEqual(result.gold,[true,true,true]);
assert.deepEqual(result.skills.map(t=>t.id),['nine-brocade','nine-twin']);
assert.ok(result.skills.every(t=>t.triggers>0));
assert.equal(result.contact,3,'两招都要命中或消弹');
