// 入口：创建渲染器、音频、UI、输入，烘焙精灵后进入主循环。
// 调试参数：?stage=0|1|2|3 直接开始某关（0 为引擎测试关）  god=1 无敌  power=1..8
//   weapon=red|blue|purple  autofire=1 自动射击  bot=1 自动移动  skip=秒 快进关卡脚本
//   go=river 等在标题页给出直达按钮，名字见 game/direct.ts
//   diff=easy|normal|hard 覆盖难度（默认读 localStorage，缺省为普通）
import { OPS } from './core/ops';
import { bootScreen } from './ui/boot';
import { createAudio } from './audio/index';
import { plan, settled } from './core/preload';
import { DetailEase, FrameSnap, HighRefresh } from './core/frame-pace';
import { Input } from './core/input';
import { loadSettings } from './core/settings';
import { directEntry } from './game/direct';
import { Game, type DebugOpts } from './game/game';
import { itinerary, nineRoute, raceRoute, type Route } from './game/itinerary';
import { readJourney } from './game/journey';
import { loadDifficulty } from './core/difficulty';
import { Renderer } from './gl/renderer';
import { createUI } from './ui/index';
import { TouchControls } from './ui/touch';

declare const __INK_VERSION__: string;

const q = new URLSearchParams(location.search);
const debug: DebugOpts = {
  stage: q.has('stage') ? Number(q.get('stage')) : undefined,
  god: q.get('god') === '1',
  power: q.has('power') ? Number(q.get('power')) : undefined,
  weapon: (q.get('weapon') as DebugOpts['weapon']) ?? undefined,
  autofire: q.get('autofire') === '1',
  bot: q.get('bot') === '1',
  skip: q.has('skip') ? Number(q.get('skip')) : undefined,
  diff: q.get('diff') ?? undefined,
};

let cover: ReturnType<typeof bootScreen>;

async function boot(): Promise<void> {
  const paper = q.get('paper') === '1' || import.meta.env.VITE_PAPER === '1';
  cover = bootScreen(paper);
  cover.progress(.6);
  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  const uiRoot = document.getElementById('ui') as HTMLElement;
  const settings = loadSettings();
  const input = new Input();
  const audio = createAudio();
  const direct = directEntry(q.get('go'));
  const ui = createUI(paper, direct);
  // 上下文丢失（驱动重置、浏览器冷启动时 GPU 通道重建）后整页重载；5 秒内不重复，避免循环
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); console.warn('WebGL 上下文丢失'); });
  canvas.addEventListener('webglcontextrestored', () => {
    const last = Number(sessionStorage.getItem('inksky.reload') ?? 0);
    if (Date.now() - last > 5000) { sessionStorage.setItem('inksky.reload', String(Date.now())); location.reload(); }
  });
  const r = new Renderer(canvas);
  r.quality = settings.quality;
  r.renderScale = settings.renderScale;

  let game: Game | null = null;
  let loading = true;
  // 图集正在下的时候只带上标题曲，图都到了再按行程往后取。
  let fetched = false, ahead: Route | undefined;
  const travel = (route: Route) => {
    ahead = route;
    plan(fetched ? route.all : ['audio/music/title.ogg']);
  };
  const home = () => {
    const o = direct?.options(), saved = readJourney(loadDifficulty());
    const next = o ? itinerary(o.chapter, o.checkpoint, o.bossPhase) : paper ? itinerary(1, 'SERPENT')
      : itinerary(saved ? saved.next + 1 : 1);
    return { head: next.head, all: [...new Set(['audio/music/title.ogg', ...next.head, ...itinerary(1).head, ...next.all])] };
  };
  // 战场、开场配乐和底图还没备齐时先记下玩家的选择，备齐后立即开局。网太慢时最多多等几秒。
  let pending = false;
  let settle!: () => void;
  const booted = new Promise<void>(done => { settle = done; });
  const begin = (start: () => void, route: Route, patience = 6) => {
    if (pending) return;
    if (game && game.state !== 'title') return start();
    travel(route);
    const late = loading ? booted.then(() => settled(route.head, patience)) : settled(route.head, patience);
    // 自动化脚本自己拨时钟，等不到真实的网络，直接开局。
    if (!late || !loading && navigator.webdriver) return start();
    pending = true;
    cover.cover();
    void late.then(() => {
      pending = false;
      start();
      cover.open();
    });
  };
  const events = {
    onStart: (resume?: import('./game/journey').Journey) => begin(() => game?.onStart(resume), itinerary(resume ? resume.next + 1 : 1)),
    onRaceStart: () => begin(() => game?.onRaceStart(), raceRoute(), 30),
    onNineStart: (seed: number) => begin(() => game?.onNineStart(seed), nineRoute()),
    onFlagsStart: () => begin(() => game?.onFlagsStart(), itinerary(1)),
    onTestStart: (options: import('./game/test-options').TestRunOptions) => begin(() => game?.onTestStart(options), itinerary(options.chapter, options.checkpoint, options.bossPhase)),
    onBrowse: (page: 'title' | 'race' | 'nine') => {
      travel(page === 'race' ? raceRoute() : page === 'nine' ? nineRoute() : home());
      // 灯阵踩着拍子排，配乐先装进播放器，按下就响。
      if (page === 'race') audio.prepareMusic?.('race');
    },
    onPause: () => game?.onPause(),
    onResume: () => game?.onResume(),
    onQuitToTitle: () => game?.onQuitToTitle(),
    onContinue: (y: boolean) => game?.onContinue(y),
    onResultsDone: () => game?.onResultsDone(),
    onChoice: (id: string) => game?.onChoice(id),
    onDifficultyChange: (d: 'easy' | 'normal' | 'hard') => game?.onDifficultyChange(d),
    onSettingsChange: (s: typeof settings) => game?.onSettingsChange(s),
    onDialogueSound: () => audio.sfx('menu_ok', { vol: .45 }),
    onDialogueStop: () => audio.stopDialogue?.(),
    onMenuSound: (k: 'move' | 'ok' | 'back') => game?.onMenuSound(k),
  };
  ui.mount(uiRoot, events);
  const touch = navigator.maxTouchPoints > 0 ? new TouchControls(uiRoot.querySelector('.ik')!, input, q.get('stick') === '1') : null;
  if (touch) r.playInsets = (w, h) => touch.layout(w, h);
  const layout = () => {
    ui.layout(r.playCss, { w: window.innerWidth, h: window.innerHeight - (touch?.bottom ?? 0) });
    touch?.place(r.playCss, window.innerHeight);
  };
  let redraw = true;
  r.onResize = () => { layout(); redraw = true; };

  const unlock = () => { audio.init().catch((e) => console.warn('音频初始化失败', e)); };
  input.onFirstGesture = unlock;
  // 手机浏览器只在手指抬起时放行声音，按下那一刻解锁会被拒绝。
  if (touch) window.addEventListener('touchend', unlock);
  if (q.has('stage')) unlock();

  const extraSprites = import.meta.env.MODE !== 'offline' && q.get('pipeline') === '1' ? (await import('./art/sprites_pipeline')).PIPELINE_SPRITES : undefined;
  // 把版本写在标题页角落，换机器试玩或反馈问题时一眼能对上是哪一版。
  if (typeof __INK_VERSION__ === 'string') {
    const tag = document.createElement('div');
    tag.style.cssText = 'position:fixed;left:8px;bottom:6px;z-index:99;font:12px sans-serif;color:#cfe;opacity:.75;pointer-events:none';
    tag.textContent = '版本 ' + __INK_VERSION__;
    document.body.append(tag);
    setInterval(() => { tag.hidden = !!game && game.state !== 'title'; }, 500);
  }
  r.resize();
  game = new Game(r, audio, ui, input, settings, debug);
  if (debug.stage === undefined) {
    game.toTitle();
    let polled = 0;
    const lobby = (now: number) => {
      if (!loading) return;
      if (now - polled > 15) {
        polled = now;
        input.poll();
        if (!pending) ui.menuInput(input);
      }
      requestAnimationFrame(lobby);
    };
    requestAnimationFrame(lobby);
    await cover.titleReady();
    cover.open();
  }
  cover.progress(0);
  // 图集的图片一到，趁烘焙的工夫接着下开局要用的。
  r.onFetched = () => { fetched = true; if (ahead) travel(ahead); };
  const strike = ui.rehearse?.();
  await r.init(p => cover.progress(p), extraSprites);
  strike?.();
  loading = false;
  sessionStorage.removeItem('inksky.retry');
  console.info('GPU:', r.gpuName());
  // 调试入口等泼墨贴图也到齐才开放，脚本拿到的始终是完整状态。
  const ready = game;
  void r.spell.loaded.finally(() => { (window as unknown as { __game: Game }).__game = ready; });

  // 指针直接落在画面上，键盘和手柄沿战机轨迹落笔。
  const brush = game.world.brush;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('touchstart', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  const point = (e: PointerEvent): [number, number] => {
    const { x, y, w, h } = r.playCss;
    return [(e.clientX - x) * 900 / w, (e.clientY - y) * 1200 / h];
  };
  canvas.addEventListener('pointerdown', e => {
    if (game?.state !== 'playing' || e.button !== 0) return;
    const [x, y] = point(e);
    if (x >= 0 && x <= 900 && y >= 0 && y <= 1200 && brush.pointerDown(e.pointerId, x, y, e.timeStamp)) {
      canvas.setPointerCapture(e.pointerId);
      unlock();
    }
  });
  const dragPoint = (e: PointerEvent, end = false) => {
    const [x, y] = point(e);
    brush.pointerMove(e.pointerId, Math.max(0, Math.min(900, x)), Math.max(0, Math.min(1200, y)), end, e.timeStamp);
  };
  const drag = (e: PointerEvent) => {
    // 右键还按着时先松开左键，浏览器只报移动不报抬起。
    const lifted = OPS.on && e.pointerType === 'mouse' && !(e.buttons & 1);
    if (game?.state !== 'playing') return brush.cancelPointer(e.pointerId);
    if (!brush.active) return;
    // 浏览器常把一帧内的多个笔尖位置合并。逐点还原转折，避免快画的弧线被切成直线。
    const samples = e.type === 'pointermove' ? e.getCoalescedEvents?.() : undefined;
    if (samples?.length && !lifted) {
      for (const sample of samples) dragPoint(sample);
    } else dragPoint(e, lifted || e.type === 'pointerup');
  };
  canvas.addEventListener('pointermove', drag);
  canvas.addEventListener('pointerup', drag);
  canvas.addEventListener('lostpointercapture', e => brush.cancelPointer(e.pointerId));
  canvas.addEventListener('pointercancel', e => brush.cancelPointer(e.pointerId));
  const release = () => { touch?.clear(); brush.interrupt(); };
  window.addEventListener('blur', release);
  window.addEventListener('pagehide', () => { release(); game?.world.journal.save(); });
  if (touch) window.addEventListener('resize', release);

  if (debug.stage !== undefined) {
    game.world.newGame();
    game.startStage(Math.max(0, debug.stage - 1));
    if (debug.skip) {
      const w = game.world;
      w.player.invuln = debug.skip + 3;
      w.debugAuto = true;
      for (let i = 0; i < debug.skip * 60 && game.state === 'playing'; i++) w.tick(1 / 60);
      w.debugAuto = !!debug.bot;
    }
  }
  if (q.get('pipeline') === '1') {
    const { installAnimationScene } = await import('../tools/anim-scene');
    installAnimationScene(game);
  }

  // 自动操作（截图/测试用）
  if (debug.autofire || debug.bot) {
    const fake = input as unknown as { down: (a: string) => boolean; axisX: number; axisY: number };
    const orig = input.down.bind(input);
    fake.down = (a) => (a === 'shoot' && debug.autofire) || orig(a as never);
    if (debug.bot) {
      let t = 0;
      const origPoll = input.poll.bind(input);
      input.poll = () => {
        origPoll();
        t += 1 / 60;
        fake.axisX = Math.sin(t * 0.9) * 0.8;
        fake.axisY = Math.sin(t * 0.5) * 0.35;
      };
      input.steer = out => { out.x = fake.axisX; out.y = fake.axisY; };
    }
  }

  const STEP = 1 / 60;
  let acc = 0;
  let last: number | undefined;
  let drawnState = game.state;
  let fpsAcc = 0, fpsN = 0;
  const snap = new FrameSnap();
  const refresh = new HighRefresh(q.get('hz') !== '60');
  let unpainted = 0;
  /** 离上次画过了几步逻辑。 */
  let steps = 0;
  const ease = new DetailEase(level => {
    game!.easeDetail(level);
    console.info('画质临时调整到第几档', level, r.quality, r.renderScale);
  }, 3);
  game.onSettings = () => { ease.reset(); refresh.retry(); };
  const resetClock = () => {
    last = undefined;
    acc = fpsAcc = fpsN = unpainted = 0;
    snap.reset();
    refresh.pause();
    redraw = true;
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { release(); game?.world.journal.save(); }
    resetClock();
  });
  let lostFocus = false;
  window.addEventListener('blur', () => { lostFocus = !document.hasFocus(); resetClock(); });
  window.addEventListener('focus', () => { lostFocus = false; resetClock(); });
  window.addEventListener('pageshow', resetClock);

  const frame = (now: number) => {
    if (document.hidden) {
      requestAnimationFrame(frame);
      return;
    }
    // 并排窗口或点击地址栏时仍有动画帧，玩家却收不到按键。保留现场，回焦后手动续战。
    if (lostFocus && game!.state === 'playing') game!.onPause();
    const dt = last === undefined ? 0 : Math.max(0, (now - last) / 1000);
    last = now;
    if (game!.world.mantra.cast) game!.world.mantra.observeFrameTime(dt * 1000);
    // 最多追四步。
    const advance = Math.min(snap.take(dt), 4 * STEP);
    let skipped = !lostFocus && drawnState === 'playing' && game!.state === 'playing' ? Math.max(0, dt - 4 * STEP) : 0;
    acc += advance;
    while (acc >= STEP - 0.0002) {
      input.poll();
      if (skipped > 0) {
        if (!input.pressed('pause')) game!.world.journal.addFrameDelay(skipped);
        skipped = 0;
      }
      game!.update(STEP);
      acc -= STEP;
      steps++;
      redraw = true;
    }
    // 落笔途中切换输入设备，等收笔后再调整画幅，保持指尖和墨线对齐。
    const playing = game!.state === 'playing';
    if ((!playing || !brush.active) && touch?.sync(playing, !!game!.settings.autoFire || !!game!.world.reply)) {
      if (!playing) brush.interrupt();
      r.resize();
    }
    // 高刷屏上每次刷新都把画面推到此刻。60 赫兹、菜单和跟不上的机器走下面的老路径。
    const smooth = refresh.beat(dt, playing && drawnState === 'playing' && !lostFocus && ease.full);
    if (r.carry.on !== smooth) { r.carry.on = smooth; r.carry.forget(); game!.world.lead.reset(); redraw = true; }
    if (smooth) {
      unpainted += dt;
      if (refresh.due) {
        // 归整欠下的几毫秒也算进来，所以会略小于 0 或略大于 1。
        const phase = Math.min(1.25, Math.max(-.25, (acc + snap.owed) / STEP));
        if (redraw) game!.render(steps, phase, unpainted);
        else game!.carry(phase, unpainted);
        redraw = false;
        steps = unpainted = 0;
        fpsN++;
      }
    // 高刷空帧保留上一次合成结果。切屏和重设画布尺寸无需等下一次模拟。
    } else if (redraw || drawnState !== game!.state) {
      drawnState = game!.state;
      redraw = false;
      steps = 0;
      game!.render();
      if (dt > 0) fpsN++;
      if (playing) ease.painted(unpainted + dt);
      unpainted = 0;
    } else unpainted += dt;
    fpsAcc += dt;
    if (fpsAcc >= 0.5) { game!.fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  settle();
  if (!pending) cover.open();
}

boot().catch((e) => {
  console.error(e);
  cover?.fail();
  document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;left:20px;top:20px;color:#f66;font:14px monospace;white-space:pre-wrap;z-index:99">启动失败：${String(e?.message ?? e)}</pre>`);
});
