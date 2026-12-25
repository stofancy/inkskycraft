// 同一播放器验证流式曲目、录音完整性、静音和高密度事件。使用开发服务器。
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
});
try {
  const page = await browser.newPage();
  const errors = [];
  let blockBoss = false;
  let releaseRace;
  const raceGate = new Promise(resolve => { releaseRace = resolve; });
  await page.setRequestInterception(true);
  page.on('request', r => {
    const path = new URL(r.url()).pathname;
    if (path.endsWith('/@vite/client')) return r.respond({contentType:'text/javascript',body:'export {}'});
    if (path.endsWith('/audio/music/race.ogg')) return raceGate.then(() => r.continue());
    if (blockBoss && path.endsWith('/audio/music/boss.ogg')) return r.abort();
    return r.continue();
  });
  page.on('pageerror', err => errors.push(err.message));
  await page.evaluateOnNewDocument(() => {
    window.oscillators = 0;
    const create = BaseAudioContext.prototype.createOscillator;
    BaseAudioContext.prototype.createOscillator = function() {
      window.oscillators++;
      return create.call(this);
    };
  });
  await page.goto(new URL('tools/audio.html', process.argv[2] ?? 'http://127.0.0.1:5173/').href);
  await page.click('#music button');
  await page.evaluate(() => window.audioPreview.init());
  await page.waitForFunction(() => window.audioPreview.diagnostics().playing?.deck.el.currentTime > 0);
  const { status, short, tracks, moyuan, pcmMiB } = await page.evaluate(async () => {
    const { SFX_MATERIALS, MUSIC_IDS, VOICE_EVENTS } = await import('../src/audio/materials.ts');
    const { status, buffers } = window.audioPreview.diagnostics();
    const bytes = [...buffers.values()].reduce((n, b) => n + 4 * b.length * b.numberOfChannels, 0);
    return { status, short: SFX_MATERIALS.map(m => m.id), pcmMiB: +(bytes / 1048576).toFixed(2),
      tracks: MUSIC_IDS, moyuan: VOICE_EVENTS['companion:moyuan'] };
  });
  assert.deepEqual(moyuan, ['moyuan-bind']);
  assert.ok(!short.includes('moyuan-hit'));
  for (const id of tracks) assert.equal(status['music:' + id], id === 'title' ? 'ready' : 'idle', id);
  for (const id of short) assert.equal(status[id], 'ready', id);

  const peaks = await page.evaluate(async () => {
    const audio = window.audioPreview, graph = audio.diagnostics().G;
    const meter = graph.ctx.createAnalyser();
    meter.fftSize = 16384;
    graph.master.connect(meter);
    const data = new Float32Array(meter.fftSize);
    const wait = ms => new Promise(r => setTimeout(r, ms));
    async function measure(m, level) {
      audio.setVolumes(m, 0, level);
      await wait(720);
      audio.sfx('laser_fire', { vol: .7 });
      await wait(195);
      meter.getFloatTimeDomainData(data);
      return data.reduce((peak, v) => Math.max(peak, Math.abs(v)), 0);
    }
    return { muted: await measure(1, 0), masterOff: await measure(0, 1), audible: await measure(1, 1) };
  });
  assert.ok(peaks.muted < 1e-5 && peaks.masterOff < 1e-5 && peaks.audible > .01, JSON.stringify(peaks));

  const cues = await page.evaluate(async () => {
    const { SoundDirector } = await import('../src/audio/sfx.ts');
    const { EFFECTS } = await import('../src/audio/materials.ts');
    const director = new SoundDirector();
    const count = (id, step, n) => {
      const key = EFFECTS[id];
      let played = 0;
      for (let i = 0; i < n; i++) if (director.cue(id, key, i * step)) played++;
      return [played, !!director.cue(id, key, n * step + .5)];
    };
    const volleys = new SoundDirector();
    let heavy = 0;
    for (let i = 0; i < 60; i++) {
      volleys.cue('enemy_shot', EFFECTS.enemy_shot, i / 60);
      if (volleys.cue('enemy_shot_big', EFFECTS.enemy_shot_big, i / 60)) heavy++;
    }
    const audio = window.audioPreview;
    const samples = audio.diagnostics();
    const picked = [];
    audio.setSlowmo(1);
    audio.setBrushLoop(true, 720);
    for (let i = 0; i < 20; i++) audio.sfx('ricochet');
    // 冷却中的第二句喊声应让开，突进与斩击的动静都要保留。
    for (const id of ['plank', 'brush_release', 'roar', 'rush', 'move:cut', 'move:dash']) audio.sfx(id);
    await Promise.resolve();
    for (const take of [1,2,3]) {
      audio.sfx('safe', { take });
      picked.push(samples.log.at(-1).material);
      await new Promise(resolve => setTimeout(resolve, 275));
    }
    const rate = samples.playing.deck.el.playbackRate;
    audio.setBrushLoop(false);
    audio.setSlowmo(0);
    // 一份录音缺失时只能选同类另一份。整组都缺失时保持安静。
    const backup = new Map(samples.buffers);
    samples.buffers.delete('shot_blue_1');
    audio.sfx('shot_blue');
    samples.buffers.delete('menu_ok_1');
    audio.sfx('menu_ok');
    // 开火后才收到录音，下一发就该能响，不能一直等到玩家松手。
    for (let i = 1; i <= 4; i++) samples.buffers.delete('shot_red_' + i);
    audio.sfx('shot_red');
    samples.buffers = backup;
    audio.sfx('shot_red');
    return { rate, picked, heavy, events: samples.log.map(e => e.material),
      red: count('shot_red', 7 / 60, 90), blue: count('shot_blue', 9 / 60, 90),
      purple: count('shot_purple', 8 / 60, 90), missile: count('missile', .75, 12), hit: count('hit_blue', .05, 100),
      armor: count('hit_armor', .05, 100), weak: count('hit_weak', .05, 100),
      coins: count('medal', .05, 20) };
  });
  assert.equal(cues.rate, 1);
  assert.equal(cues.heavy, 3);
  // 60 帧下红羽跟每轮齐射，水束和雷弧隔次接续。持续命中既不能静音，也不能每帧都敲。
  assert.deepEqual(cues.red, [90, true]);
  for (const result of [cues.blue, cues.purple]) assert.deepEqual(result, [45, true]);
  assert.deepEqual(cues.missile, [12, true]);
  assert.deepEqual(cues.hit, [25, true]);
  assert.deepEqual(cues.armor, [17, true]);
  assert.deepEqual(cues.weak, [8, true]);
  assert.deepEqual(cues.coins, [1, true]);
  assert.deepEqual(cues.picked, ['safe_1', 'safe_2', 'safe_3']);
  assert.deepEqual(cues.events, ['music:title','laser_fire_1','laser_fire_2','ricochet_1','plank_1','roar_1','rush_1',
    'xiaoman-cut','graze_1','slash_1',...cues.picked,'shot_blue_2','shot_red_1']);

  // 敌弹、擦弹、掉落和爆炸的尾音尚未结束，下一轮开火、命中和击破仍要发声。
  const crowded = await page.evaluate(async () => {
    const { buildGraph } = await import('../src/audio/engine.ts');
    const { SampleAudio } = await import('../src/audio/samples.ts');
    const samples = new SampleAudio(buildGraph(new OfflineAudioContext(2, 48000, 48000)));
    samples.buffers = window.audioPreview.diagnostics().buffers;
    for (const id of ['enemy_shot', 'missile', 'graze', 'item_ink', 'bullet_time', 'explode_s', 'explode_m', 'hit_armor',
      'shot_red', 'hit_red', 'explode_l']) samples.sfx(id);
    return samples.log.slice(-3).map(e => e.event);
  });
  assert.deepEqual(crowded, ['shot_red', 'hit_red', 'explode_l']);

  const priority = await page.evaluate(async () => {
    const audio = window.audioPreview, { log } = audio.diagnostics();
    const start = log.length;
    // 竞渡收笔晚于接灯。封印、引雷则可能晚于同一次操作的收笔和发射。
    audio.sfx('festival');
    audio.sfx('brush_release');
    await new Promise(resolve => setTimeout(resolve, 170));
    for (const id of ['counter_success','brush_release','seal','laser_charge','laser_fire','thunder']) audio.sfx(id);
    await new Promise(resolve => setTimeout(resolve, 170));
    for (const id of ['counter_success','brush_release','laser_fire']) audio.sfx(id);
    await Promise.resolve();
    return log.slice(start).map(e => e.event);
  });
  assert.deepEqual(priority, ['festival','seal','laser_charge','thunder','counter_success','brush_release','laser_fire']);

  // 同一次泼墨中调节音效，已排定的配乐避让也应当跟着变。
  const duck = await page.evaluate(async () => {
    const audio = window.audioPreview, gain = audio.diagnostics().G.musicFocus.gain;
    const levels = [];
    for (const vol of [.05, .8, 0]) {
      audio.setVolumes(.8, .7, vol);
      if (vol === .05) audio.sfx('bomb');
      await new Promise(resolve => setTimeout(resolve, 100));
      levels.push(+gain.value.toFixed(2));
    }
    audio.setVolumes(.8, .7, .8);
    return levels;
  });
  assert.deepEqual(duck, [.98, .71, 1]);

  // 同一段实录分送左右声道，分别量配乐和战场声。短口令结束后，只有后者仍给五字让位。
  const phrase = await page.evaluate(async () => {
    const { buildGraph, focusCue } = await import('../src/audio/engine.ts');
    const { SoundDirector } = await import('../src/audio/sfx.ts');
    const clip = window.audioPreview.diagnostics().buffers.get('bomb_red_1');
    const ctx = new OfflineAudioContext(2, clip.sampleRate, clip.sampleRate);
    const graph = buildGraph(ctx), pair = ctx.createChannelMerger(2), src = ctx.createBufferSource();
    graph.master.disconnect();
    src.buffer = clip;
    src.connect(graph.musicIn);
    src.connect(graph.combatFocus);
    graph.musicFocus.connect(pair, 0, 0);
    graph.combatFocus.connect(pair, 0, 1);
    pair.connect(ctx.destination);
    focusCue(graph, .15, .27, 'voice');
    focusCue(graph, ...new SoundDirector().cue('mantra_start', 'mantra_start', 0).focus);
    src.start();
    const result = await ctx.startRendering();
    const level = (data, t) => data.subarray(Math.floor(t * ctx.sampleRate), Math.floor((t + .05) * ctx.sampleRate))
      .reduce((s, v) => s + Math.abs(v), 0);
    return [.08, .82].map(t => [0, 1].map(c => level(result.getChannelData(c), t) / level(clip.getChannelData(0), t)));
  });
  const [[talkScore, talkBattle], [spellScore, spellBattle]] = phrase;
  assert.ok(talkScore > .65 && talkScore < .8 && talkBattle < .31 && spellScore > .97 &&
    spellBattle > .28 && spellBattle < .4, JSON.stringify(phrase));

  // 尾声刚出现就退回标题，第二桨不应在菜单里响起。
  const oars = await page.evaluate(async () => {
    const audio = window.audioPreview, samples = audio.diagnostics();
    audio.music('ending', 2);
    audio.sfx('ending_oars');
    audio.sfx('ending_oars');
    const ended = new Promise(resolve => samples.oars.src.addEventListener('ended', () => resolve(true)));
    audio.music('title', .05);
    const stopped = await Promise.race([ended, new Promise(resolve => setTimeout(() => resolve(false), 1000))]);
    return [samples.log.filter(e => e.event === 'ending_oars').length, stopped];
  });
  assert.deepEqual(oars, [1, true]);

  // 在下载完成前撤销一次切歌，随后扣住竞渡请求。菜单的曲子不等新曲，自己先停。
  const held = await page.evaluate(async () => {
    const audio = window.audioPreview, samples = audio.diagnostics();
    audio.music('stage1', .05);
    const first = samples.decks.get('stage1').el;
    audio.music('title', .05);
    const title = samples.decks.get('title');
    audio.music('race', .05);
    await new Promise(resolve => setTimeout(resolve, 250));
    const result = [first.paused, samples.playing?.id ?? null, title.el.paused, samples.pending?.id];
    audio.setMusicPaused(true);
    return result;
  });
  releaseRace();
  assert.deepEqual(held, [true, null, true, 'race']);
  await page.waitForFunction(() => window.audioPreview.diagnostics().status['music:race'] === 'ready');
  assert.ok(await page.evaluate(() => [...window.audioPreview.diagnostics().decks.values()].every(d => d.el.paused)));
  await page.evaluate(() => window.audioPreview.setMusicPaused(false));
  await page.waitForFunction(() => window.audioPreview.diagnostics().playing?.id === 'race');

  // 旧曲先收完，新曲才进，两首不叠着响。看真实增益包络，录音本身的强弱不参与判定。
  const blend = await page.evaluate(async () => {
    const audio = window.audioPreview, samples = audio.diagnostics();
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const old = samples.playing.deck;
    await wait(100);
    audio.prepareMusic('stage1');
    for (let i = 0; i < 300 && samples.status['music:stage1'] !== 'ready'; i++) await wait(12);
    const next = samples.decks.get('stage1'), from = performance.now();
    audio.music('stage1', 1.5);
    let overlap = 0, entered = 0;
    while (performance.now() - from < 900) {
      const a = old.gain.gain.value, b = next.gain.gain.value;
      overlap = Math.max(overlap, Math.min(a, b));
      if (!entered && b > .9) entered = performance.now() - from;
      await wait(8);
    }
    return { overlap, entered };
  });
  assert.ok(blend.overlap < .05 && blend.entered > 300 && blend.entered < 750, JSON.stringify(blend));

  // 晓山曲中途进断桥和纸龙战，只保留这首曲子的断点。
  for (const id of ['raid', 'paper', 'ashes']) {
    await page.evaluate(id => window.audioPreview.music(id, .05), id);
    await page.waitForFunction(id => {
      const samples = window.audioPreview.diagnostics();
      return samples.playing?.id === id && samples.decks.get('stage1')?.el.paused;
    }, {timeout: 8000}, id);
    const resumed = await page.evaluate(() => {
      const audio = window.audioPreview, samples = audio.diagnostics();
      const { el } = samples.decks.get('stage1'), position = el.currentTime;
      audio.music('stage1', .05);
      return samples.playing.deck.el === el && position > .1 && el.currentTime >= position - .01;
    });
    assert.ok(resumed, id);
  }

  // 逐一切曲，检查音源真实推进，切回上一曲时不能被旧的延迟停止误杀。
  for (const id of [...tracks.filter(id => !['title', 'boss'].includes(id)), 'title','stage1','title']) {
    await page.evaluate(id => window.audioPreview.music(id, .08), id);
    await page.waitForFunction(id => {
      const audio = window.audioPreview, song = audio.diagnostics().playing;
      return song?.id === id && !song.deck.el.paused && song.deck.el.currentTime > .08 && audio.beat().phase > 0;
    }, {timeout: 8000}, id);
  }
  await page.waitForFunction(() => [...window.audioPreview.diagnostics().decks].every(([id,d]) => d.el.paused === (id !== 'title')));
  await page.waitForFunction(() => window.audioPreview.diagnostics().decks.size === 1);
  const report = await page.evaluate(() => window.audioTest());
  assert.equal(report.split('\n').length, tracks.length + short.length + 1);
  assert.match(report.split('\n').at(-1), /PROBLEMS: none/);

  // 关配音应立刻截住台词，后续调节音量仍保持静音。音乐和实录音效继续。
  const voice = await page.evaluate(async () => {
    const audio = window.audioPreview, samples = audio.diagnostics();
    const { VOICE_EVENTS } = await import('../src/audio/materials.ts');
    const { el } = samples.playing.deck;
    const from = el.currentTime;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    audio.sfx('line:bridge');
    await wait(90);
    let stopped = false;
    samples.voice.addEventListener('ended', () => { stopped = true; });
    audio.setVolumes(.8, .7, .8, false);
    audio.setVolumes(.8, .7, .6);
    // 先检验配音衰减已解除。随后合击有自己的控音，不能混作对白衰减。
    audio.sfx('explode_s');
    await wait(160);
    const restored = [samples.G.musicFocus, samples.G.combatFocus].every(bus => bus.gain.value > .98);
    const start = samples.log.length;
    for (const id of Object.keys(VOICE_EVENTS)) audio.sfx(id);
    await Promise.resolve();
    const actions = samples.log.slice(start).map(e => e.material);
    const afterMoves = samples.log.length;
    audio.sfx('menu_ok');
    // 菜单声走前景。再让战场声实际通过混音器，避免读取空闲节点上次的增益。
    audio.sfx('explode_l');
    await wait(160);
    const events = samples.log.slice(afterMoves).map(e => e.event);
    audio.setVolumes(.8, .7, .8, true);
    audio.sfx('line:bridge');
    const resumed = !!samples.voice;
    audio.music('title');
    await wait(60);
    return { stopped, actions, events, restored, resumed, titleSilent: !samples.voice, music: el.currentTime > from };
  });
  assert.deepEqual(voice, { stopped: true, actions: ['guard_1', 'graze_2', 'assist_1', 'counter_1', 'slash_2'], events: ['menu_ok', 'explode_l'],
    restored: true, resumed: true, titleSilent: true, music: true });

  // 五字最快相隔 140 毫秒，末字和收印同时响。禁用配音仍应听到断链和划名签。
  const battle = await page.evaluate(async () => {
    const audio = window.audioPreview, { log } = audio.diagnostics();
    const { EFFECTS } = await import('../src/audio/materials.ts');
    const start = log.length;
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    audio.setVolumes(.8, .7, .8, false);
    audio.sfx('mantra_start');
    for (let take = 1; take <= 5; take++) {
      await wait(140);
      audio.sfx('mantra_hit', { take });
      audio.sfx('mantra_hit', { take });
    }
    audio.sfx('mantra_finale');
    for (const take of [1, 2]) {
      await wait(250);
      audio.sfx('brush_release');
      audio.sfx('slash');
      audio.sfx('move:cut');
      audio.sfx('boss:paper_cut', { take });
      audio.sfx('boss:paper_cut', { take });
      await Promise.resolve();
    }
    // 破招紧接着危险提示时，两者都能发声，且各自过滤重复事件。
    for (const id of ['boss_phase', 'boss_phase', 'warning', 'warning']) audio.sfx(id);
    // 落笔后立即中弹，慢动作、长锣与笔声都不能占掉决死锣的发声间隔。
    const first = log.length;
    audio.sfx('bullet_time', { vol: .45 });
    audio.setSlowmo(.85);
    audio.sfx('move:deathbomb');
    audio.sfx('move:deathbomb');
    audio.setSlowmo(0);
    audio.setVolumes(.8, .7, .8, true);
    return { colors: ['bomb_red', 'bomb_blue', 'bomb_purple'].map(id => EFFECTS[id]),
      sounds: log.slice(start, first).map(e => e.material), critical: log.slice(first).map(e => e.event) };
  });
  assert.deepEqual(battle.colors, ['bomb_red', 'bomb_blue', 'bomb_purple']);
  assert.deepEqual(battle.critical, ['bullet_time', 'move:deathbomb']);
  assert.deepEqual(battle.sounds.map(id => id.replace(/^boss_break_\d/, 'boss_break')), ['mantra_start_1', 'mantra_hit_1', 'mantra_hit_2', 'mantra_hit_3',
    'mantra_hit_4', 'mantra_hit_5', 'mantra_finale_1', 'paper_cut_1', 'paper_cut_2', 'boss_break', 'warning_1']);

  // 关配音后，新学来的招式、救援和三次收卷均要听得清。收笔与结果同帧时留结果声。
  const scenes = await page.evaluate(async () => {
    const audio = window.audioPreview, samples = audio.diagnostics();
    // 日志只留最近 120 条，先清空，下标才对得上。
    samples.log.length = 0;
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    audio.setVolumes(.8, .7, .8, false);
    for (const id of ['move:paper_decoy', 'boss:cloud_tow', 'boss:bridge_break', 'boss:bridge_splash', 'boss:light_street']) audio.sfx(id);
    for (const id of ['boss:paper_swift', 'boss:boat_free', 'boss:join_wings', 'boss:return_names', 'boss:bind_sky']) {
      await wait(300);
      audio.sfx('brush_release');
      audio.sfx('slash');
      audio.sfx(id);
      if (id !== 'boss:paper_swift') audio.sfx('counter_success');
      if (id !== 'boss:paper_swift' && id !== 'boss:boat_free') audio.sfx('seal');
      await Promise.resolve();
    }
    audio.setVolumes(.8, .7, .8, true);
    return samples.log.map(e => e.event);
  });
  assert.deepEqual(scenes, ['move:paper_decoy', 'boss:cloud_tow', 'boss:bridge_break', 'boss:bridge_splash', 'boss:light_street',
    'boss:paper_swift', 'boss:boat_free', 'boss:join_wings', 'boss:return_names', 'boss:bind_sky']);

  const pressure = await page.evaluate(async () => {
    const audio = window.audioPreview, samples = audio.diagnostics();
    const levels = [];
    for (const speed of [260, 920, 0]) {
      audio.setBrushLoop(true, speed);
      await new Promise(resolve => setTimeout(resolve, 200));
      const { filter, gain } = samples.brush;
      levels.push([filter.frequency.value, gain.gain.value]);
    }
    audio.setBrushLoop(false);
    return levels;
  });
  assert.ok(pressure[0][0] < pressure[1][0] && pressure[0][1] > 0 &&
    pressure[0][1] < pressure[1][1] && pressure[2][1] < .002, JSON.stringify(pressure));

  // 竞渡暂停进度与标签页可见性相互独立。重开回到第一阵，曲终后切回页面也不能抢结算重播。
  await page.evaluate(() => window.audioPreview.music('race', .08));
  await page.waitForFunction(() => {
    const song = window.audioPreview.diagnostics().playing;
    return song?.id === 'race' && song.deck.el.currentTime > .4;
  });
  const pausedAt = await page.evaluate(() => {
    window.audioPreview.setMusicPaused(true);
    return window.audioPreview.diagnostics().playing.deck.el.currentTime;
  });
  const other = await browser.newPage();
  async function background() {
    await other.bringToFront();
    await page.waitForFunction(() => document.hidden && window.audioPreview.diagnostics().G.ctx.state === 'suspended', {polling: 50});
    assert.equal(await page.evaluate(() => window.audioPreview.diagnostics().playing.deck.el.paused), true);
    await page.bringToFront();
    await page.waitForFunction(() => !document.hidden && window.audioPreview.diagnostics().G.ctx.state === 'running');
  }
  await background();
  await page.evaluate(() => window.audioPreview.init());
  assert.deepEqual(await page.evaluate(() => {
    const { el } = window.audioPreview.diagnostics().playing.deck;
    return [el.paused, el.currentTime];
  }), [true, pausedAt]);
  await page.evaluate(() => window.audioPreview.setMusicPaused(false));
  await page.waitForFunction(t => window.audioPreview.diagnostics().playing.deck.el.currentTime > t + .1, {}, pausedAt);
  await background();
  await page.waitForFunction(() => !window.audioPreview.diagnostics().playing.deck.el.paused);
  assert.equal(await page.evaluate(() => {
    window.audioPreview.setMusicPaused(true);
    window.audioPreview.music('race', .08);
    return window.audioPreview.diagnostics().playing.deck.el.currentTime;
  }), 0);
  await page.waitForFunction(() => window.audioPreview.diagnostics().playing.deck.el.currentTime > .1);
  await page.evaluate(() => {
    const { el } = window.audioPreview.diagnostics().playing.deck;
    el.currentTime = el.duration - .1;
  });
  await page.waitForFunction(() => window.audioPreview.diagnostics().playing.deck.el.ended, {timeout: 4000});
  await background();
  assert.equal(await page.evaluate(() => window.audioPreview.diagnostics().playing.deck.el.ended), true);
  await other.close();

  await page.setCacheEnabled(false);
  blockBoss = true;
  await page.evaluate(() => window.audioPreview.music('boss'));
  await page.waitForFunction(() => window.audioPreview.diagnostics().status['music:boss'] === 'failed');
  blockBoss = false;
  await page.evaluate(() => window.audioPreview.music('boss', .1));
  await page.waitForFunction(() => window.audioPreview.diagnostics().playing?.id === 'boss');

  // 算珠飞到之前得到补给时保持安静。实际送达才喊，二次补墨不重复喊。
  const delivery = await page.evaluate(async () => {
    const { CompanionSystem } = await import('../src/game/companion.ts');
    const player = { alive: true, x: 160, y: 700, entering: 0, ink: .2 };
    const sent = [];
    const team = new CompanionSystem({ player, brush: {}, input: { down: () => false },
      audio: { sfx: (id, opts) => sent.push([id, opts]) } }, { has: () => false });
    team.team[3].level = 2;
    team.burst('suanpan');
    player.ink = .9;
    team.update(.7);
    const missed = sent.length;
    team.resetStage();
    player.ink = .2;
    team.burst('suanpan');
    team.update(.5);
    const early = sent.length;
    team.update(.15);
    team.update(.65);
    const audio = window.audioPreview, samples = audio.diagnostics();
    samples.buffers.delete('suanpan-supply');
    for (const [id, opts] of sent) audio.sfx(id, opts);
    return { missed, early, delivered: sent.length, line: samples.log.at(-1).material };
  });
  assert.deepEqual(delivery, { missed: 0, early: 0, delivered: 1, line: 'suanpan-buff' });
  assert.equal(await page.evaluate(() => window.oscillators), 0);
  assert.deepEqual(errors, []);
  console.log({ short: short.length, tracks: tracks.length, pcmMiB, peaks, cues, blend, pressure, scenes, delivery, recoveredTrack: 'boss', oscillators: 0 });
} finally {
  await browser.close();
}
