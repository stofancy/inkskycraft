// node tools/lab/media.mjs /绝对录制目录 http://127.0.0.1:5173/
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const mixer = fileURLToPath(new URL('../render-mix.mjs', import.meta.url));
const titles = {
  'record-brush': '运笔、集中与破阵', 'record-battle': '护桥初战', 'record-highlights': '灯河与云垣', 'record-routes': '分岔打法',
  'record-counterplay': '截灯火、返镜瓣、擦鼓星与挡磁环',
  'record-inheritance': '纸龙传招与三幕落笔', 'record-cloud-escort': '云梭回援',
  'record-bosses': '六场破招', 'record-paper-dragon': '纸龙四式', 'record-dragon-duel': '纸龙四段连战', 'record-lifeline': '断桥救人',
  'record-mantra': '火凤水龙八卦雷阵', 'record-race': '百灯竞渡', 'record-nine': '九阵试锋',
};

function ffmpeg(cwd, args) {
  const bin = process.env.FFMPEG_PATH || 'ffmpeg';
  return run(bin.includes('/') ? resolve(bin) : bin, [
    '-nostdin', '-hide_banner', '-nostats', '-v', 'error', '-xerror', '-n',
    '-threads', '1', '-filter_threads', '1', ...args,
  ], {cwd, maxBuffer: 4 << 20});
}

function checkFrames({duration, events, capture, errors}, files) {
  assert.ok(capture, 'events.json 缺少 capture，请用当前录制脚本重新取帧');
  const {mode, frames, fps, ticks, width, height} = capture;
  assert.ok(Number.isFinite(duration) && duration > 0 && Array.isArray(events) && errors === 0,
    '录制未正常结束，请检查 events.json');
  assert.ok(['dry','keyframes','compact','standard'].includes(mode), '录制模式无效');
  assert.ok(Number.isInteger(frames) && (mode === 'dry' ? frames === 0 : frames > 0), '帧数无效');
  assert.ok([width,height].every(n => Number.isInteger(n) && n > 0 && !(n % 2)), '画面尺寸无效');
  if (mode === 'keyframes') {
    assert.ok(Array.isArray(ticks) && ticks.length === frames && ticks.every((t,i) => Number.isInteger(t) && t > (ticks[i-1] ?? 0))
      && ticks.at(-1) === Math.round(duration * 60), '关键帧时间不完整');
  } else if (mode !== 'dry') {
    assert.equal(fps, mode === 'compact' ? 20 : 30, '录制帧率无效');
    assert.ok(Math.abs(duration * fps - frames) <= 1, '录制帧数与游戏时间不符');
  }
  const names = files.filter(f => /^\d+\.jpg$/.test(f.name)).map(f => {
    assert.ok(f.isFile(), '录制帧必须是普通文件 ' + f.name);
    return f.name;
  }).sort();
  assert.equal(names.length, frames, '录制目录的 JPEG 数量与 events.json 不符');
  for (let i = 0; i < frames; i++) {
    const expected = String(mode === 'keyframes' ? ticks[i] : i).padStart(4, '0') + '.jpg';
    assert.equal(names[i], expected, '缺少录制帧 ' + expected);
  }
  return names;
}

async function contact(work, names) {
  const cols = Math.ceil(Math.sqrt(names.length)), rows = Math.ceil(names.length / cols);
  // 文件名已逐项校验，只把顺序确定的数字帧交给 concat。
  await writeFile(join(work, 'frames.txt'), names.map(n => 'file ../' + n).join('\n'));
  await ffmpeg(work, ['-f','concat','-safe','0','-i','frames.txt',
    '-vf','scale=320:240,tile=' + cols + 'x' + rows + ':padding=4:margin=4:color=0x111d20',
    '-frames:v','1','-q:v','2','-threads:v','1','-update','1','contact.jpg']);
  await ffmpeg(work, ['-i','contact.jpg','-map','0:v:0','-f','null','-']);
}

// 曲名、原录音链接均取自游戏署名页，按这段演出实际起播的曲目列出。
async function attribution({starts, voices}) {
  const html = await readFile(new URL('../../public/audio/credits.html', import.meta.url), 'utf8');
  const tracks = [...html.matchAll(/href="music\/(\w+)\.ogg">([^<]+)<\/a><span>(.*?)<\/span>/g)];
  const parts = [...new Set(starts.map(s => s.id))].map(id => {
    const row = tracks.find(m => m[1] === id);
    assert.ok(row, 'public/audio/credits.html 缺少曲目 ' + id);
    return row[2] + ' · ' + row[3].replaceAll('<br>', ' / ').replace(/<a href="([^"]+)">([^<]+)<\/a>/g, '$2 $1');
  });
  if (parts.some(p => p.includes('commons.wikimedia.org'))) parts.push('管弦乐录音 Musopen（公有领域或 CC0，详见各曲来源）');
  if (parts.some(p => p.includes('freesound.org'))) parts.push('上述民族器乐选段经剪辑、调音与混合，CC BY 4.0 https://creativecommons.org/licenses/by/4.0/');
  parts.push('拟音 Freesound、Versilian Community Sample Library (CC0)');
  const cast = {xiaoman:'小满', worker:'工头', kun:'衡天'};
  const roles = [...new Set(voices.map(v => cast[v.split('-')[0]]).filter(Boolean))];
  if (roles.length) parts.push(roles.join('、') + '配音 MiniMax Speech 2.8 HD');
  if (voices.some(v => !cast[v.split('-')[0]])) parts.push('伙伴与铜雀沿用项目旧版配音');
  return parts.join(' | ');
}

// 逐帧解码成校验和，按两个流的实际时间戳检查丢帧和音画长度。无需 ffprobe。
export async function verifyClip(work, {width, height, frames, fps}) {
  const {stdout, stderr} = await ffmpeg(work, ['-v','info','-i','clip.mp4',
    '-map','0:v:0','-map','0:a:0','-fps_mode','passthrough','-threads:v','1',
    '-af','volumedetect','-f','framecrc','pipe:1']);
  assert.match(stderr, /Video: h264\b/, '视频编码错误');
  assert.match(stderr, /Audio: aac\b.*48000 Hz, stereo/, '音轨应为 48 kHz 双声道 AAC');
  const rows = stdout.split(/\r?\n/);
  assert.ok(rows.includes('#dimensions 0: ' + width + 'x' + height) && rows.includes('#tb 0: 1/' + fps),
    '成片分辨率或帧率不符');
  assert.ok(rows.includes('#tb 1: 1/48000'), '音轨采样时钟不符');
  const lengths = [0, 0];
  for (const row of rows) {
    if (!/^[01],/.test(row)) continue;
    const [stream,, pts, count] = row.split(',', 4).map(Number);
    assert.equal(pts, lengths[stream], '音视频时间戳不连续');
    if (!stream) assert.equal(count, 1, '视频帧时长不符');
    lengths[stream] += count;
  }
  assert.equal(lengths[0], frames, '视频解码帧数不符');
  // AAC 末尾允许补齐一个 1024 采样的编码块。
  const samples = frames * (48000 / fps);
  assert.ok(lengths[1] >= samples && lengths[1] < samples + 1024, '音画长度不符');
  const peak = Number(stderr.match(/max_volume: ([-.\d]+) dB/)?.[1]);
  assert.ok(peak > -70 && peak < 0, '音轨无声或触顶');
  return {samples: lengths[1], peakDBFS: peak};
}

// 影片有执笔慢放、决死和转场。用实拍标记定位，不能把战斗时钟累加当作影片秒数。
async function duelChapters(work, marks, capture, frames) {
  if (capture.script !== 'record-dragon-duel') return [];
  const points = (marks ?? []).filter(([, name]) => name === '起段' || name === '离场');
  assert.deepEqual(points.map(([, name, id]) => [name, id]),
    [['起段',1],['起段',2],['起段',3],['起段',4],['离场','broken']], '纸龙分段标记缺失或错序');
  const names = ['入场','巡检','钩船','查封令','失控','焚身'];
  const starts = [0, ...points.map(([s]) => Math.round(s * capture.fps))];
  assert.ok(starts.every((f, i) => f < capture.frames && (!i || f > starts[i-1])), '纸龙章节超出画面或重叠');
  const time = frame => Math.round(frame * 1000 / capture.fps);
  const chapters = names.map((name, i) => [
    '[CHAPTER]','TIMEBASE=1/1000','START=' + time(starts[i]),'END=' + time(starts[i+1] ?? frames),'title=' + name,
  ].join('\n'));
  await writeFile(join(work,'duel.ffmeta'), [';FFMETADATA1',...chapters,''].join('\n'));
  return ['-f','ffmetadata','-i','duel.ffmeta','-map_chapters','2',
    '-force_key_frames',starts.map(f => f / capture.fps).join(',')];
}

export async function encodeClip(work, {capture, duration, marks}, mix, framesDir = '..') {
  const {width, height, fps, script} = capture;
  assert.ok(mix.clipped === 0 && Number.isFinite(+mix.peakDBFS) && mix.channels === 2 && mix.rate === 48000,
    '混音削波、无声或格式错误');
  const fade = Math.ceil(.4 * fps);
  const frames = Math.max(capture.frames, Math.ceil(Math.max(duration, mix.soundEnd) * fps)) + fade;
  assert.ok(frames / fps <= mix.duration, '混音预留不足，片尾录音会被截断');
  const title = '墨空 · ' + (titles[script] ?? '实战演出');
  const comment = await attribution(mix);
  const gain = Math.min(2, -2 - Number(mix.peakDBFS));
  const video = ['scale=iw:ih:in_range=full:out_range=limited:out_color_matrix=bt709','format=yuv420p',
    'tpad=stop_mode=clone:stop=' + (frames - capture.frames),
    'fade=t=out:s=' + (frames - fade) + ':n=' + (fade - 1)];
  const audio = ['atrim=end_sample=' + frames * (48000 / fps), 'volume=' + gain + 'dB',
    'afade=t=out:st=' + (frames - fade) / fps + ':d=' + fade / fps];
  const sequence = join(framesDir.replaceAll('%','%%'),'%04d.jpg');
  const chapters = await duelChapters(work, marks, capture, frames);
  await ffmpeg(work, ['-framerate',String(fps),'-start_number','0','-i',sequence,'-i',mix.output,...chapters,
    '-map','0:v:0','-map','1:a:0','-vf',video.join(','),'-af',audio.join(','),
    '-c:v','libx264','-threads:v','1','-preset','fast','-crf','16','-pix_fmt','yuv420p',
    '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
    '-c:a','aac','-b:a','192k','-movflags','+faststart','-metadata','title=' + title,
    '-metadata','comment=' + comment,'clip.mp4']);
  const clip = {width, height, fps, frames, duration: frames / fps, title, comment};
  return {...clip, ...await verifyClip(work, clip)};
}

export async function media(dir, base, destination = dir) {
  assert.ok(dir && isAbsolute(dir), '请指定绝对录制目录');
  const input = join(dir, 'events.json');
  const data = JSON.parse(await readFile(input, 'utf8'));
  const files = await readdir(dir, {withFileTypes:true});
  const names = checkFrames(data, files);
  const {mode} = data.capture;
  if (destination !== dir) assert.ok(['standard','compact'].includes(mode),'重新混音需要完整视频帧');
  if (mode === 'dry') return {mode, output:input};
  const output = mode === 'keyframes' ? 'contact.jpg' : 'clip.mp4';
  const existing = destination === dir ? files : await readdir(destination,{withFileTypes:true});
  assert.ok(!existing.some(f => f.name === output || f.name === 'mix.json'), '已有成片，请使用独立录制目录');
  const work = await mkdtemp(join(destination, '.media-'));
  try {
    if (mode === 'keyframes') await contact(work, names);
    else {
      assert.ok(base, '混音需要本机 Vite URL');
      const {stdout} = await run(process.execPath, [mixer, input, join(work, 'master.wav'), base, '--tail']);
      const mix = JSON.parse(stdout);
      const clip = await encodeClip(work, data, mix, dir);
      delete mix.output;
      const report = {source:dir===destination?'events.json':input, duration:data.duration, capture:data.capture, mix, clip};
      await writeFile(join(destination, 'mix.json'), JSON.stringify(report, null, 2), {flag:'wx'});
    }
    await rename(join(work, output), join(destination, output));
    return {mode, output:join(destination, output)};
  } finally {
    await rm(work, {recursive:true, force:true});
  }
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  console.log(JSON.stringify(await media(...process.argv.slice(2))));
}
