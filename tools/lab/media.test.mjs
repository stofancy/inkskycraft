// 不启动浏览器。使用项目现有截图和配音，实际编码、解码几帧。
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { encodeClip, media, verifyClip } from './media.mjs';

const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const skip = !process.env.FFMPEG_PATH && spawnSync(ffmpeg, ['-version']).error?.code === 'ENOENT'
  ? '未安装 FFmpeg' : false;
const run = (...args) => execFileSync(ffmpeg, ['-nostdin','-v','error','-threads','1','-filter_threads','1',...args]);
const image = 'docs/showcase/ink-bridge/title.jpg';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), '墨空 media '));
  t.after(() => rm(dir, {recursive:true, force:true}));
  return dir;
}

test('只跑输入时保持事件文件原样，拒绝猜帧率或放过断帧', async t => {
  const dir = await fixture(t), input = join(dir, 'events.json');
  const data = {events:[], duration:.1, marks:[[0,'开场']], errors:0};
  await writeFile(input, JSON.stringify(data));
  await assert.rejects(media(dir), /缺少 capture/);
  data.capture = {mode:'dry', width:960, height:720, frames:0, fps:0};
  await writeFile(input, JSON.stringify(data));
  assert.equal((await media(dir)).output, input);
  assert.deepEqual(await readdir(dir), ['events.json']);
  assert.deepEqual(JSON.parse(await readFile(input)), data);
  Object.assign(data.capture, {mode:'compact', frames:2, fps:20});
  await writeFile(input, JSON.stringify(data));
  for (const name of ['0000.jpg','0002.jpg']) await copyFile(image, join(dir,name));
  await assert.rejects(media(dir), /0001.jpg/);
});

test('不连续的关键帧按游戏时间拼图，无需浏览器或混音', {skip}, async t => {
  const dir = await fixture(t);
  const capture = {mode:'keyframes', width:1280, height:960, frames:2, fps:0, ticks:[36,60]};
  await writeFile(join(dir,'events.json'), JSON.stringify({duration:1, errors:0, events:[], capture}));
  for (const name of ['0036.jpg','0060.jpg']) await copyFile(image, join(dir,name));
  const {output} = await media(dir);
  assert.equal(output, join(dir,'contact.jpg'));
  assert.ok((await readFile(output)).length > 0);
  assert.ok(!(await readdir(dir)).includes('mix.json'));
});

for (const fps of [20, 30]) test(fps + ' fps 实录留出余韵，验片发现缺帧', {skip}, async t => {
  const dir = await fixture(t), work = join(dir,'work');
  await mkdir(work);
  const capture = {script:fps===30 ? 'record-dragon-duel' : 'record-lifeline', width:160, height:120, frames:10, fps};
  const first = join(dir,'0000.jpg'), output = join(work,'master.wav');
  run('-i',image,'-vf','scale=160:120,setsar=1','-threads:v','1','-update','1',first);
  for (let i=1; i<capture.frames; i++) await copyFile(first,join(dir,'000'+i+'.jpg'));
  run('-i','public/audio/voice/xiaoman-bridge.ogg','-ar','48000','-ac','2','-t','1.2',output);
  const mix = {output, duration:1.2, soundEnd:.51, rate:48000, channels:2, starts:[{id:'raid'}],
    voices:['xiaoman-bridge'], clipped:0, peakDBFS:'-8.7'};
  const data = {capture, duration:capture.frames/fps};
  await assert.rejects(encodeClip(work, data, {...mix, clipped:1}), /混音削波/);
  await assert.rejects(encodeClip(work, data, {...mix, soundEnd:1.1}), /片尾录音/);
  if (fps===30) {
    await assert.rejects(encodeClip(work, data, mix), /分段标记/);
    data.marks = [[1/fps,'起段',1],[2/fps,'决死','red'],[3/fps,'起段',2],[5/fps,'起段',3],
      [7/fps,'起段',4],[7/fps,'离场','broken']];
    await assert.rejects(encodeClip(work, data, mix), /章节超出/);
    data.marks.at(-1)[0] = 9/fps;
  }
  const clip = await encodeClip(work, data, mix);
  const meta = run('-i',join(work,'clip.mp4'),'-f','ffmetadata','-').toString();
  const chapters = meta.split('[CHAPTER]').slice(1).map(c => [Number(c.match(/START=(\d+)/)[1]),c.match(/title=(.+)/)[1]]);
  assert.deepEqual(chapters, fps===30 ? [[0,'入场'],[33,'巡检'],[100,'钩船'],[167,'查封令'],[233,'失控'],[300,'焚身']] : []);
  assert.ok(clip.duration >= .91 && clip.duration < .91 + 1/fps);
  assert.match(clip.comment, /NACTA-3.wav.*CC BY 4.0/);
  assert.match(clip.comment, /小满配音/);
  assert.ok(clip.peakDBFS < 0 && clip.peakDBFS > -60);
  await assert.rejects(verifyClip(work, {...clip, frames:clip.frames+1}), /视频解码帧数/);
  run('-i',join(work,'clip.mp4'),'-c:v','copy','-af','volume=0','-c:a','aac',
    '-t',String(clip.duration),join(dir,'clip.mp4'));
  await assert.rejects(verifyClip(dir, clip), /音轨无声/);
});
