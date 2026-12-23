# 墨空开发与实战回归

先在游戏仓库里运行以下命令。首次克隆用 `npm ci` 按锁文件安装依赖。

```bash
npm run doctor
npm run check:changed -- --plan
npm run check:changed
```

`doctor` 只诊断环境。完整浏览器工具链需要 Node 22.12+、Chrome 或 Chromium。找不到系统浏览器时会查看 Playwright 和 Puppeteer 的本机缓存。可显式指定 `CHROME_PATH` 或 `PUPPETEER_EXECUTABLE_PATH`。成片和关键帧拼图需要 FFmpeg，可设置 `FFMPEG_PATH`。切图和像素对比使用系统 `python3` 与 Pillow。字体生成工具可用 `npm run fonts:setup` 单独安装到 `.venv`。

`npm run dev` 保留热更新。需要全屏试玩时可在带桌面的 Linux 或 WSL 环境运行 `npm run play`。它构建游戏，以固定的独立用户目录和 4173 端口保留存档。窗口关闭后退出预览，端口已占用时直接报错。

已有本机预览可用 `npm run shot -- "$URL" .shots/page.png` 单独截图。截取关卡拼图可用 `node tools/tour.mjs "${URL}?stage=1&autofire=1&bot=1" .shots/tour.png 1,3,5`。两条命令都需要核对所用的预览地址，在 WSL 默认使用软件渲染，设置 `SHOT_NOVK=0` 可指定 Vulkan。页面报错时保留现场并返回非零状态。

## 按改动选检查

做首领战时先看[从纸龙落地的动作和反馈方法](boss-direction.md)。优先在玩家可以进入的战斗中比较同一套操作。

| 任务 | 命令 | 主要覆盖 |
| --- | --- | --- |
| 日常开发 | `npm test` | 类型、逻辑、资源、真实键鼠开局和普通难度通关 |
| 只跑逻辑 | `npm run lab -- test logic` | 图集、攻防、成长、商店、波次和演武入口，不启动浏览器 |
| 检查游戏资源 | `npm run lab -- test assets` | 清点运行时引用、文件头、摘要、图片尺寸与透明度，检查字体许可 |
| 从标题到结局 | `npm run e2e` | 操作、输入切换、通关、重走旅途与结局 |
| 分支或战斗机制有变动 | `npm run check:gameplay` | 核心玩法与普通难度通关 |
| 火力、擦弹和回笔 | `npm run lab -- test firepower boss-builds boss-pressure graze brush-seals` | 实际命中、四级与满级站桩时间、两套横斩搭配、450 组保留受击的首领战、金羽收放和近身接弹 |
| 纸龙连战和战报 | `npm run lab -- test dragon-duel paper combat-storage combat-targets combat-log` | 六套配装连续打四段，左右两侧移位截印，拆件与救场记账，重试留档和本机导出 |
| 笔墨、命中与大招 | `npm run lab -- test ink-material combat-art dry-brush mantra-tactics mantra --shots` | 飞白、回锋、墨墙、三色集中、各阶泼墨形态与攻击判定 |
| 满级横扫 | `npm run lab -- test wave-pressure formations lantern-rank` | 三色横扫所有普通编队、基于实战碰撞遮罩统计发射与飞入下方四成的弹数、主动断阵和无伤通路 |
| 短局连战 | `npm run lab -- test nine-patterns nine nine-plates dry-nine --shots` | 三位阵主变招、六招传承、招谱九格与同招换阵、压线圈令和取消、输入阵号、手柄和触屏换色与收笔、存档隔离、主动破招与三色站桩对照 |
| 救桥和纸龙 | `npm run lab -- test bridge dragon --shots` | 多项合并去重，保留逐场证据。纸龙还会检查不同位置的出招机会 |
| 检查工具本身 | `npm run test:tools` | 命令解析、版本、资源、进程、视频、字体、坏包等独立测试 |
| 全量验收 | `npm run lab -- test all --keep-going` | 全部验证器、救桥首帧、录制预演、混音、构建版和单文件 |
| 查有哪些入口 | `npm run lab -- list` | 组合、单项和录制脚本的实时清单 |

调整武器、弹幕或首领前，先看[战斗实测](combat-balance.md)。常规检查抽测部分首领，完整对照还需跑 `--sweep`，观察不同距离、伙伴和移动后的结果。

`check:changed` 合并暂存区、未暂存和未跟踪文件。用 `npm run check:changed -- --base HEAD~1` 覆盖最近一次提交，或传入已核对的分支名，从共同祖先开始计算差异。重命名检查新旧两端。只有文档改动或空工作区会提示未运行。选测按路径归组，改共享行为时应补跑对应场景。可用 `--plan` 预览。

选测会补上通关脚本容易跳过的专项检查。修改 `src/ui/guardian.ts` 会检查首领入场提示，修改 `src/stages/stage3_metamorph.ts` 会重放鲲化鹏，修改 `src/game/impact.ts` 会验证失手回看。单独复现可以用 `npm run lab -- test guardian metamorph hit-view`。

大部分检查默认省略可选截图，招式检查按固定时钟逐步运行，保存关键动作。`--shots` 增加完整连续帧和其余可选截图。`--bench` 运行对应脚本中耗时的性能采样，如 `npm run lab -- test moves sheets --bench`。软件光栅化结果仅用于同环境对比，不能推断实机帧率。

## 看懂测试结果

- `assets` 和 `build` 使用同一份运行资源清单。安装支持 WebP 的 Pillow 后会逐张解码 PNG 与 WebP，拦截损坏和整张透明的图片，把宽高写入 `assets.json`。缺少解码支持时保留文件头、摘要与构建副本比对，报告会标明跳过。切图和对比仍需要 Pillow。
- `smoke` 在浏览器中用真实键鼠点击开始、切换光束、右移、拖画、验证配乐、暂停、恢复、二次确认回标题。不修改战斗状态。
- `boss-pressure` 在演武里给定装备，按实际出牌顺序选招。自动射击并按住集中，保留伙伴、受击和复飞。25 段首领战 × 3 种武器 × 2 套配置 × 3 个高度。每组受击、掉命、击破和计时见 `pressure.json`，与免伤测输出的 `firepower` 分开看。
- `firepower`、`boss-builds`、`wave-pressure` 分别留存 `firepower.json`、`builds.json` 和 `waves.json`。数值报告与可选的截图分开保存。
- `pilgrimage` 从空存档、默认射击和普通难度开始，固定种子 1745，保留碰撞和掉命，脚本操作三幕，下载本局画卷。跳过逐帧渲染和声音。检查 `journey.json` 和 `journey.png`。从本机读取的 `combat.json` 要与三幕掉命数、纸龙四段和当前构建版本相符。
- `dragon-duel` 把六套配装连续打纸龙的结果写进 `duel.json`。查出招看 `actions`，查官印何时被谁截下看 `stamps`，查实际扣血、装备和掉命看 `journal`。按段并列显示战斗秒、实操秒和出招数。
- `node tools/validate-dragon-duel.mjs "$GAME" --sweep --out=sweep.json` 另打 84 局，`GAME` 可填离线 HTML 路径或预览地址。54 局用六套装备轮换高度和难度，30 局主动追龙首、钩爪和亮鳞，含 15 局无敌对照。此项单独运行，不增加日常回归耗时。用 `--measure` 量旧版时会跳过新版平衡和战报断言。
- `node tools/validate-dragon-duel.mjs "$GAME" --moves --out=moves.json` 另打 108 局普通难度，验证四人同行、两种掉落序列和三种出招方式。每段的 `used` 只列成功使出的玩家招式。与 `--sweep` 分开运行。加 `--measure` 可测上次交付的版本。
- `expansion` 在本轮构建版用无敌、自动射击和脚本操作分别跑三档难度，核对首领阶段、救援、商店与结局。`expansion-hard` 等名称可单独运行。
- `nine-plates` 常规试打七个阵号，同时检查真实碰撞下传招的命中和消弹、三色站桩、结算写入。手工复测用 `node tools/validate-nine-plates.mjs "$GAME" --sweep`，把 `GAME` 设为预览地址或单文件 URL。补 0013、0010，三档难度各试九对招式，另试常规选牌和调试局不入谱。
- `test-menu` 用新构建版验收演武菜单，检查火力和追踪矢预览、换装重试和实际装配。`boss-movement` 另测四级雷弧前飞拆掉双翼。`file-test-menu` 使用新单文件。模拟手柄和模拟触摸的结果只说明输入路径可用。

## 复查玩家的一局

暂停或从标题页进「设置 → 战斗记录」。先核对版本、主线或演武、难度和开段装备。选「导出 JSON」保存单局。浏览器只在本地留最近六局，不传回开发者。存储被禁用时可在刷新前导出。

```bash
node tools/combat-report.mjs 记录.json
node tools/combat-report.mjs 旧版.json 新版.json > 前后对照.txt
```

先看「速破」所在段。它只标记实操不超过十秒、血量确实打空的击破。区分机关解围、选印、超时与停火后补救。再看实扣最多的来源，按该段的战斗时间找升级、断链、截印、破件和泼墨。遇到「计账偏差」先核对拆件折算与绕过量。日志没有逐帧输入，种子和配装只能帮助构造复现条件，不能据此还原一次操作。

## 批量复现战斗镜头

```bash
npm run lab -- scenes
npm run lab -- scene 1:RAID 1:SERPENT:3 --frames 0,60,120 --size 1440x900,1024x768,390x844
npm run lab -- scene 3:KUN:1 --cast purple --frames 0,40,80,120,165
```

场景参数是幕号、游戏检查点和可选的首领阶段，例如 `1:SERPENT:3` 是第一幕纸龙第三段。用游戏演武入口进入场景，按 60 Hz 固定步进。默认截取第 0 和第 60 帧。帧 0 从进入指定遭遇、首领阶段或成功泼墨开始，取景时移除淡出的标题页副本。招式可选 `red`、`blue`、`purple`，演武使用五级泼墨。每种视口独立启动，检查 `scene.json` 和同名 PNG。采样点之间只推进逻辑，流体残留、粒子和显示时序以连续录制为准。

## 录制、混音和切帧

给玩家单独发复盘页时，模板用 `<video controls playsinline preload="none" src="片名.mp4"></video>`。把同名的 H.264/AAC MP4 和 VP9/Opus WebM 放进素材目录，运行 `node tools/replay-pack.mjs 模板.html 素材目录 复盘.html`。脚本为每个播放器内嵌两种片源。慢放复用 `currentSrc`，首次点击尚未选源时复制所有 `source`。验收只拷贝成品 HTML 到空目录，断网后分别试点播、跳章、半速和保存片段。

录制一场不切段的纸龙连战用 `npm run lab -- record dragon-duel --offline --video --timeout 5400`。普通难度、五级火羽、二阶追踪矢，带赤燕和墨鸢。从巡检入场一直录到焚身退场。成片按入场、巡检、钩船、查封令、失控、焚身划成六章，在支持章节的播放器里可直接跳转。和 `dragon-duel` 火羽首组共用输入，`events.json` 中的 `marks` 是影片时间，`duel.bars` 是每段的独立实战记录。只想看截印、断钩等示范时选分段的 `paper-dragon`。用 `--dry` 可以先验证路线和战报是否对齐。

录制运笔、集中和双炮击破用 `npm run lab -- record brush --offline --video`。镜头从演武的铜雀开屏开始，画同一条折返笔路，停笔积墨再松手成墙。接下来用三把主武器分别前飞、集中、转向、松开，最后回主线横斩双炮。普通难度，保留受击。检查 `events.json` 里的 `wall`、三次 `hit` 和最后的 `cut`，按相同的游戏帧比较前后画面。这个脚本用固定的笔尖轨迹，实际鼠标和触屏事件另由 `combat-art` 检查。

录制三幕接弹用 `npm run lab -- record counterplay --offline --compact`。从标题进「演武 → 接弹四式」，沿用普通难度和默认的自动射击设置。依次只截一团狐火、拦一瓣镜弹、擦过一颗鼓星后按集中、等磁环出手再拦五发。预演会核对第一次接弹时的反击数和返矢数，避免把墨墙随后拦住的第二轮也算进去。把 `--compact` 换为 `--video` 可看 30 fps 版本。

录制九阵试锋用 `npm run lab -- record nine --offline --compact`。阵号 1745、普通难度，按帧输入飞行、换色、执笔和集中，两次幕间选第三张牌。检查九枚阵印、三枚金印和双狮戏珠、照水分身的实战触发及命中或消弹记录。只看画面可把 `--compact` 换成 `--keyframes`。浏览器选阵检查会固定受击和击破数量以覆盖临界条件。手柄用标准键位模拟，触屏用浏览器的触点事件。判断难度时用完整实战脚本。

```bash
npm run lab -- record all --dry --keep-going
npm run lab -- record battle mantra paper-dragon --keyframes
npm run lab -- record lifeline --compact --offline
npm run lab -- record inheritance --video
npm run lab -- test mix audio
```

- 先用 `--dry` 验证脚本和事件，无需 FFmpeg。默认 `--keyframes` 可生成 `contact.jpg`，先看构图和动作。
- `--compact` 以 960×720、20 fps 录制，`--video` 以 1280×960、30 fps 录制。录制后自动离线混音、保留片尾录音、编码并逐帧解码检查帧率、声道、长度和峰值。查看 `clip.mp4`、`mix.json` 与 `events.json`。成片需实际试听对白、拟音和音乐。
- `--offline` 让游戏从断网单文件运行。成片混音仍从同一份源码的本机服务读取配乐与音效逻辑。`test mix` 单独验证真实菜单录音到 WAV 的路径。
- 只改音量、配乐或采样时，运行 `npm run lab -- remix "$RUN/record-lifeline"`，复用旧 JPEG 和事件序列，在新目录输出视频。动作、时点或事件变化后需要重新录制。
- 透明分镜批量切帧可运行 `npm run lab -- slice ./原图 --grid 4x4 --size 256 --fps 12 --anchor bottom --keep-going`。也可列举多个 PNG 文件。仅读取指定目录第一层。可传 `--split grid`、`--count 12` 或 `--mode pingpong`。逐张检查输出目录的 `aligned/sheet.png`、`sheet.json`、独立帧、锚点抖动与首尾差异。原图、游戏素材都不会被覆盖。

## 本地出包

```bash
npm run release:local
npm run lab -- test package
```

第一条生成独立的 `build/dist/` 与 `pack/墨空.html`，验证新构建的菜单、三幕通关、三档辅助通跑和断网单文件。第二条只走离线包路径。发布目录逐项核对运行资源和许可。单文件逐项检查内嵌内容、两份字体许可、署名页和整体 SHA-256，校验通过后才替换目标。两条命令都只在本机运行。

普通 `npm run build` 仍写入项目 `dist/`。`npm run offline -- /tmp/墨空.html` 可指定单个本机 HTML。更新中文文本后用 `npm run fonts:subset`，字集、字库、配置、脚本与输出校验一致会跳过生成。没有字体工具时沿用已提交子集并提示缺字。

## 长回归分批运行

如果运行窗口短，用 `--part 1/4` 到 `--part 4/4` 交错分配用例。每批只构建自己需要的产物，必要依赖会重复执行，汇总时按检查名去重。用 `--plan` 可以先看每批的范围。

```bash
RUNSET=".shots/lab/full-$(date +%Y%m%d-%H%M%S)"
for i in 1 2 3 4; do
  npm run lab -- test all --part "$i/4" --keep-going --out "$RUNSET"
done
npm run lab -- coverage "$RUNSET"/*-test-*
```

也可以分别运行这四条命令。若某一批被强行终止，重复这一批的命令，保留相同的输出父目录。普通失败可用 `npm run lab -- retry "$FAILED" --out "$RUNSET"`。再执行最后一行汇总，点击条目可回到各批原图和日志。

`coverage` 只合并同一工作目录、分支、干净提交和相同工具环境、采样选项的检查报告。自动按开始时间排序，第一批决定范围，分批报告保留完整清单。同名检查用最后一次实际执行的结果。遗漏、失败或只有未正常结束批次的记录时，页面会提示未完成，命令返回非零。开发中有未提交改动仍可单独运行和复跑，用 `compare` 查看不同版本的结果。

## 失败复跑和前后对比

每批写入 `.shots/lab/` 下独立目录，用 `--out 路径` 可改输出父目录。打开 `index.html` 查看截图、视频、日志和耗时，`report.json` 供脚本读取。对比页引用原来的两组图片，保留两轮目录才可查看。

```bash
npm run lab -- retry "$RUN" --keep-going
npm run lab -- compare "$BEFORE" "$AFTER"
```

上面的变量替换为终端打印的实际目录。默认遇错停止，`--keep-going` 继续执行独立项，依赖失败的项明确标记。重跑会新建目录，重建必要依赖。对比页按同名图的变化面积排序，列出每组用时、救援、损失、分数和素材差异。像素变化仅用于筛图。

图形任务在同一台 Linux 机器的同一用户下排队。步骤低优先级串行执行，有 `taskset` 时子任务最多用四个可用逻辑核。用 `--timeout 600` 自定义每个子进程的秒数。Ctrl+C 取消并清理本次进程和临时浏览器，保留日志。测试不连接已运行的 Vite。排队或运行时切换分支、改动源文件会使旧结论失效，稳定后应重新核验。
