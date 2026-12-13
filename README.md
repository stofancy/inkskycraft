# 墨空 · INKSKYCRAFT

《墨空》是一款水墨风纵版射击游戏。你驾驶朱雀飞进山谷，三名桥工正等你一笔接起断桥。桥一通，吞桥兽就会瞄准过桥的人。护住他们，稍后他们会回来帮你破阵。

**`codex/ink-bridge` 尚未发布。** 本页截图来自本地构建。试玩这一版请使用当前分支的源码，旧版网站和录像见[历史资料](#历史资料)。

![《墨空》标题画面，小满回望断桥](docs/showcase/ink-bridge/title.jpg)

## 本地试玩

准备 Node.js 22.12 或更高版本，以及支持 WebGL 2 的浏览器。在当前分支的项目根目录运行以下命令。

```bash
npm ci
npm run dev
```

打开[本地游戏](http://127.0.0.1:5173/)，等标题菜单亮起，点「开始」或按 Enter。按 ← → 可以切换难度。若 5173 端口已被占用，改用 `npm run dev -- --port 5180`，打开终端显示的地址。

离线试玩可在安装依赖后运行 `npm run offline`，按终端显示的路径打开 HTML 文件。画面卡顿时，试试开启浏览器硬件加速，或在「设置」里调低渲染精度。

## 第一场怎么打

新玩家默认自动射击。用 WASD 飞行，鼠标左键在战场拖画，松开落笔。触屏可用左拇指在左下方滑动，另一根手指同时画墨。

1. **横斩双炮。** 一笔划过两座炮台的金圈，松手。笔迹扫过补给也能把它收回来。
2. **画桥。** 从一岸的灯拖到对岸，两灯都亮再松开。用键盘时按住 C 向右画。卡住时，等「请老盾搭桥」出现，按泼墨键求助。一直等待，桥工会撤离。
3. **护送桥工。** 红线尽头的金圈就是火球落点。横划红线，松手留下墨墙，把火球打回去。要是有人从桥板滑落，立刻用一笔连起他手里的灯和右岸的绳头，松手把人拉回桥上。紫弹成群时也能圈住反击。
4. **打供墨盘。** 离开断桥后留意左侧的新目标。看到紫线就顺着它找到圆盘，击破圆盘能让相连的炮台停火。

拦弹和圈弹都能蓄势，近身拦一枚算两枚。蓄满 12 格会回满墨，自动追击 5 秒。普通弹逼近时可以按「护身」反弹，硬弹和激光要躲开。中弹瞬间若出现「泼墨自救」，马上按泼墨键。

## 操作

| 动作 | 键鼠 | 标准手柄 |
| --- | --- | --- |
| 飞行 | WASD / 方向键 | 左摇杆 / 十字键 |
| 集中慢飞 | 按住 Shift | 按住 LB / LT |
| 执笔 | 鼠标左键拖画，或按住 C / L 加方向 | 按住 RT / RB / X 加方向 |
| 护身 | E | L3 |
| 泼墨 | X / K | B |
| 切换火羽、光束、雷弧 | V / Tab，或 1、2、3 直选 | Y |
| 出招 | F / U | R3 |
| 手动射击 | 按住 Z / J / 空格 | 按住 A |
| 暂停 | Esc / P | Start |

执笔时战场减速。按键执笔时方向控制笔尖，用鼠标画时还能用键盘飞行。需要圈印或完成每幕最后一笔时，也可以松开方向键，按住 C 或手柄 RT 沿范本走笔，看到「松手」再放开。触屏右下方可换色、集中、护身和泼墨，关闭自动射击后会出现射击键。

键盘可按 E 护身、4 破阵、Q 或 5 沿飞行方向突进、6 伙伴合击、7 回身反击。键盘和手柄也可以先输入方向指令再出招。打开「暂停 → 单键出招」可以固定一招，触屏初始为「一笔破阵」。招式的方向、墨耗和冷却时间见「操作说明 → 进阶出招表」。

## 三色泼墨和纸龙

按 1、2、3 选火羽、光束或雷弧，再按 X 或 K 泼墨。手柄用 Y 换色、B 泼墨。触屏点「换色」和「泼墨」。一级就能唤出火凤、水龙或八卦雷阵。四级达到完整形态，五级的基础伤害比一级高 40%。

朱雀适合横排，青龙能贯穿纵列，紫微雷阵会追着散开的敌人打。横斩后接朱雀、纵划后接青龙、圈封后接紫微，收笔后 0.9 秒内泼墨，五个墨字会优先追打刚才命中的普通敌机。

![朱雀火凤展翼、青龙卷浪、八卦阵落雷](docs/showcase/ink-bridge/mantra.jpg)

从标题页进「演武」，选第一幕，在「纸龙」一行按左右键切换阶段。先看龙爪要落在哪里。它钩住云梭时，横划锁链救船。遇到「查封令」，圈住大印只能挡下这一次，还要划掉或射穿卷轴上两行名字。进入「失控」，整条龙都可以打。

![纸龙四段，巡检、钩船、查封令、失控](docs/showcase/ink-bridge/paper-dragon.jpg)

击破失控的纸龙会看见纸身从尾到头焚解。撑过时限，它会收灯退巡。两条路都能学会**纸替身**。之后每场首领战，小纸龙能替你挡一次致命攻击。挡下后 2.4 秒内可以免费出一招，冷却中的招式也能用。遇到持续光柱，立即按方向和 Q 冲出光柱。

![小满从纸龙手里接过一条盘曲的小纸龙](public/art/panoramas/inheritance.webp)

## 三幕旅程

| 晓山返笔 · 护送三人过桥 | 灯河还名 · 救出四艘灯舟 | 云垣断律 · 引五道雷 |
| --- | --- | --- |
| ![吞桥兽瞄准桥工，沿箭头横划拦截火球](docs/showcase/ink-bridge/bridge.jpg) | ![灯河夜战，用雷弧击破蜃的楼锁](docs/showcase/ink-bridge/mirage.jpg) | ![云垣上空，鹏展开双翼](docs/showcase/ink-bridge/peng.jpg) |

**晓山**。过桥的人会驾云梭回来拔供墨桩。保住一半船甲，云梭就能挡两次光。光束发射时飞进青帆下方，借它把光送回桩上。铜雀停火后，横过金心接回两翼。

**灯河**。划断紫缆放船。青灯水道可以跟在船后等它弹回攻击。金灯水道两岸夹击，每击败一名领队，得三枚勋章和一枚能削掉两成塔心的印。也能留在中路。蜃停火后，竖划两道封条，把名字还给船家。

**云垣**。飞进青线，变红就横移出去，在线外等雷落。取到友印后，横划正在蓄力的敌印，可以抢先打断。最后圈住金心，合拢鹏翼。三幕都保留了圈住核心的旧打法。尾声点「看画卷」，可将三次实际落笔和这局的救援记录保存为 PNG。

- **回援**　幕末若有遗漏，可在结算页重试救援。护桥取最好的一趟，救舟和引雷逐处补齐。回援保留原来的得分和行囊。
- **存档**　前两幕结算后，浏览器按难度保存下一幕的起点。下次用同一浏览器打开同一地址，选回该难度，点「继续」。
- **失手回看**　掉命后打开暂停菜单，能慢放最后一击。青线是机心，朱线是撞上的敌弹或敌机，金色虚线表示光束预警。续关和战败时自动显示近景。
- **战败**　10 秒内选「原地续战」会保留进度和招式，得分清零，另有两条备用命。结束本局后也可选「重试本幕」，恢复本幕开场时的装备和得分。「就地演武」会带着中弹前的武器、招式、伙伴和行囊，从失手的波次或首领阶段开始练习。练习沿用本幕救援，命和泼墨重置，得分独立。
- **演武**　从标题页直接练护桥、救舟、引雷或某一阶段的首领战。「演武准备」可以调整招式和伙伴，演武不计入主线纪录。
- **百灯竞渡**　90 秒内挑战 20 组灯阵。飞过花灯或用笔划亮它们，一组五盏全亮就能清屏。三秒内集齐五盏，追上跃出的锦鲤再得 8,888 分。先比收灯数，同数再比得分。

## 构建与验证

游戏采用 TypeScript、WebGL 2 和 Vite。游戏逻辑、关卡和界面在 [src](src/)，运行时素材在 [public](public/)。

```bash
npm run typecheck
npm run build
npm run preview
```

构建输出到 `dist/`，预览默认使用 [4173 端口](http://127.0.0.1:4173/)。仓库附带字体子集。改动中文文案后，可在 Linux 或 WSL 下用 Python 3 运行 `npm run fonts:setup`，再运行 `npm run fonts:subset` 更新字形。

可用 `CHROME_PATH` 指定本机 Chrome 或 Chromium。换分支后先运行 `npm run check:gameplay`。它会从当前目录启动独立服务，检查三色五级及接招、纸龙四段及传招、护桥和补救、快捷出招、圈封、分支复练、键盘和手柄走笔。最后以普通难度、空存档、默认射击，关闭无敌，用脚本操作通关并下载本局画卷。见[本轮实测与分支决策](docs/ink-homecoming.md)和[前一轮盘点](docs/gameplay-review.md)。

也可以用 `npm run dev` 启动开发服务后，在另一个终端按需运行以下检查。最后一项用无敌和自动操作检查沿途关卡。

```bash
node tools/validate-mantra.mjs http://127.0.0.1:5173/
node tools/validate-paper.mjs http://127.0.0.1:5173/
node tools/validate-inheritance.mjs http://127.0.0.1:5173/
node tools/validate-lifeline.mjs http://127.0.0.1:5173/
node tools/validate-drill-path.mjs
node tools/validate-raid.mjs http://127.0.0.1:5173/
node tools/validate-touch.mjs http://127.0.0.1:5173/
node tools/validate-expansion.mjs http://127.0.0.1:5173/
```

要复看开场，可在预览服务启动后运行 `node tools/record-battle.mjs .shots/bridge http://127.0.0.1:4173/ --keyframes`。另有[二、三幕录制脚本](tools/record-highlights.mjs)、[分岔打法对照](tools/record-routes.mjs)和[竞渡录制脚本](tools/record-race.mjs)。分岔脚本用同一套演武装备分别验证碎石补墨、撞盾、青灯单岸和金灯双岸夺印。加 `--dry` 只跑输入与断言。

## 素材与署名

- 配乐选用 Musopen 的管弦乐录音，含 Czech National Symphony Orchestra 的演奏。古琴、琴箫和京剧锣鼓录音来自 RafaelCaro 与 xserra。原曲、剪辑说明及许可见[配乐与音效署名](public/audio/credits.html)，游戏尾声也可打开试听。
- 战场拟音取自 Freesound 和 Versilian Studios 的 Versilian Community Sample Library，详见[录音来源与用途](docs/audio/foley.md)。
- 纸龙前三段沿用项目的 `boss-zhilong.ogg`，第四段接回断桥的管弦乐。纸龙旧曲的独立作者信息和对外分发许可待核。
- 小满、工头、衡天的 15 段中文配音使用 MiniMax Speech 2.8 HD 生成，还启用了项目已有的 8 段配音。可在设置里单独关闭[配音](docs/audio/dialogue.md)。
- 字体许可见[朱雀仿宋](assets/fonts/Zhuque-OFL.txt)和 [Noto Serif CJK](assets/fonts/Noto-OFL.txt)。

项目整体尚未声明授权。转载、分发或商用前请联系作者，第三方素材遵循各自许可。

## 截图来源

[本页截图](docs/showcase/ink-bridge/)来自 `codex/ink-bridge` 本地构建。标题和三幕画面使用 Chromium 以 1440 × 900 截取。标题使用默认设置，三幕画面取自普通难度演武，开启无敌并模拟操作，依次为吞桥兽、蜃第三阶段和鹏第一阶段。

[三色泼墨](tools/record-mantra.mjs)和[四段纸龙](tools/record-paper-dragon.mjs)的两组连图从普通难度演武录像中截取战场区域。分段起练，使用脚本操作，无伙伴，关闭无敌。

## 历史资料

旧版发布曾将脱敏后的源码快照同步到 GitHub 和 Cloudflare Pages。[SOURCE.json](SOURCE.json) 记录的是旧版源提交。以下网址按历史记录列出，当前部署内容未经核验。

- [旧版试玩](https://inkskycraft.pages.dev/) 曾对应 `v2` / GitHub `main`，[旧版 Beta](https://beta.inkskycraft.pages.dev/) 曾对应 `p4-int3` / [dev](https://github.com/stofancy/inkskycraft/tree/dev)。
- [旧版三幕录像](docs/showcase/gameplay.mp4) · [旧站 MP4](https://inkskycraft.pages.dev/showcase/gameplay.mp4) · [录制记录](docs/showcase/recording.json)。该录像来自 `v2` 的 `5fa8b16`，使用自动操作和无敌模式。
- 旧版截图保留在 [标题](docs/showcase/title.png)、[第一幕](docs/showcase/chapter1.png)、[第二幕](docs/showcase/chapter2.png)、[第三幕](docs/showcase/chapter3.png)。[旧录制工具](tools/showcase.mjs) 依赖 Chrome 和 FFmpeg，默认会覆盖该目录，重录时请另指定输出目录。
