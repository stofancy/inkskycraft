# 墨空 · Godot 切片

《墨空》是水墨风纵版射击游戏。这个仓库是 Godot 4.8 的试验切片，内容是第一章开头约一分钟（朱雀自机、飞蜂、铜风筝、敌弹、命中、爆炸、执笔一笔）和一个特效陈列室，用来回答：用引擎现成的系统，能不能做出制作人认可的子弹、爆炸和手感。

网页版在同级目录 `../skycraft`，只作参考。给制作人看的操作说明是 [试玩说明.txt](试玩说明.txt)，素材来源见 [CREDITS.md](CREDITS.md)。

## 运行

- 编辑器：用 Godot 4.8 打开 `project.godot`，按 F5。
- 命令行（Windows）：`Godot_v4.8-stable_win64.exe --path <工程目录>`。工程默认全屏。
- 在 WSL 里开发时：
  - `tools/godot.sh` 用 Linux 版 Godot 做无窗口检查，默认取 `~/.local/bin/godot4`，可用 `GODOT_BIN` 改。
  - 要看画面用 `tools/shot.sh`（见下文），它在隐藏桌面上运行，不抢焦点、不占屏幕。

改完脚本、场景或着色器后检查一次，没有输出就是通过（Godot 出错时退出码也可能是 0，以输出为准）：

```bash
tools/godot.sh --headless --import 2>&1 | grep -E "ERROR|SCRIPT|Parse|error|SHADER"
```

## 导出 Windows 版

```bash
tools/export.sh              # 输出到 build/win/
tools/export.sh <输出目录>    # 可以是 /mnt/c/... 下的目录，含中文和空格时加引号
```

需要 Godot 4.8 的 Windows x86_64 导出模板（`~/.local/share/godot/export_templates/4.8.stable/`）。输出是一个内嵌资源的 `墨空-Godot切片.exe`，旁边放 `试玩说明.txt`、`CREDITS.md`、字体授权 `Zhuque-OFL.txt` 和引擎许可全文 `GODOT-LICENSES.txt`（由 `tools/licenses.gd` 向引擎取得）。脚本先导入再导出，引擎输出里出现 `ERROR:` 或 `Parse Error` 就以非零状态退出，并保留上一次的包。

预设在 `export_presets.cfg`：名为 `Windows`，不带控制台包装程序，不签名；`tools/`、`build/`、`*.md`、`*.txt` 不进包；`scripts/dev/` 要进包，因为 `Capture` 是自动加载。

无窗口导出查不出显卡上的问题，出包后实际跑一遍。`--exe` 要给 Windows 路径，先把 exe 复制到 Windows 盘上：

```bash
tools/shot.sh exe_check --exe='C:\...\墨空-Godot切片.exe' -- --scene=play --god --demo=weave --shots=5,15 --quit=16
```

## 目录

| 位置 | 内容 |
| --- | --- |
| `project.godot` | 工程设置、自动加载、按键绑定（`[input]`） |
| `default_bus_layout.tres` | 音频总线 |
| `export_presets.cfg` | 导出预设 |
| `scenes/main.tscn` | 主场景：三维山水背景、战场、界面分层合成 |
| `scenes/stage`、`player`、`enemies`、`bg`、`ui`、`gallery` | 战场、自机、两种敌机、背景、界面、特效陈列室 |
| `scenes/dev` | 试验和测性能用的场景 |
| `scripts/core` | `clock`、`game`、`audio`、`fx`（自动加载）和 `main` |
| `scripts/stage`、`player`、`enemies` | 敌机编排、敌弹、自机弹、自机、执笔 |
| `scripts/fx`、`shaders/` | 特效脚本和着色器（`bg` 背景、`fx` 特效、`ink` 墨迹、`ui` 界面） |
| `scripts/bg`、`ui`、`gallery` | 背景、界面、陈列室的脚本 |
| `scripts/dev` | 截图、自动演示、性能和颜色试验 |
| `assets/` | `audio`、`fonts`、`sprites`、`textures`、`ui` |
| `tools/` | 见下 |
| `build/` | 导出结果，不进仓库 |

`tools/` 里有：`godot.sh`（无窗口运行）、`shot.sh` 与 `win/deskrun.ps1`（隐藏桌面截图）、`sheet.py`（拼对照图）、`export.sh`（导出）、`api.py`（查接口）、`bake_assets.py`（从网页版和 `../skycraft-godot` 整理贴图，需要 numpy 和 Pillow）、`bake_ui.py`（生成菜单选中底和残机图标）、`bake_shadows.py`（把机体轮廓模糊成影子图）、`mix.sh` 与 `mix_measure.py`（录一局的声音并量响度）、`licenses.gd`（导出引擎许可全文）、`reference/`（场景和资源文件的格式样例、自机整机剪影）。

自动加载的顺序固定：`Clock`（时间、慢镜、顿帧）、`Game`（状态与分数；状态是 `title`、`play`、`gallery`、`clear`、`over`）、`Audio`、`Fx`（特效出口）、`Capture`（截图与演示，不带参数时什么都不做）。

## 坐标和时间

- 战场逻辑坐标 900×1200，原点在左上，y 向下。窗口拉伸是 `canvas_items` / `expand`：16:9 时逻辑视口 2133×1200，战场居中，两侧各约 616 宽是侧栏；4:3 时侧栏各约 350，21:9 时各约 950。
- 执笔慢镜和顿帧由 `Clock` 每帧设置 `Engine.time_scale`，粒子和补间会一起变慢。其他脚本不要直接改 `Engine.time_scale`；要整体慢放用 `Clock.extra_scale`。

## 截图和自动演示

```bash
tools/shot.sh <名字> [--res=1920x1080] [--timeout=60] [--real] [--full] [--solo] [--exe=<Windows 路径>] -- <游戏参数>
```

需要 WSL、Windows 版 Godot（默认 `~/.local/bin/godot4-win/`，可用 `GODOT_WIN_BIN` 改）和独立显卡。输出在 `/mnt/c/Users/<WINUSER>/AppData/Local/Temp/inksky-slice-cap/<名字>/`：`run.log`、`shot_秒.png`、`seq_秒.png`、`perf.json`。同名目录每次先清空，几路同时跑时用不同的名字。默认按固定 60 帧步长运行；测性能加 `--real --solo`。

常用游戏参数（全部说明在 `scripts/dev/capture.gd` 开头）：

| 参数 | 作用 |
| --- | --- |
| `--scene=title\|play\|gallery` | 启动后进入的状态 |
| `--god` | 自机不中弹 |
| `--demo=<名字>` | 自动操作脚本 |
| `--shots=1.5,3` | 这些秒数各截一张 |
| `--seq=起,止,帧率` | 连续截图 |
| `--quit=<秒>` | 到点退出 |
| `--win=宽x高` | 窗口大小（`shot.sh` 用 `--res` 传入） |
| `--fx=<名字>` | 陈列室里先选中哪个特效 |
| `--probe=res://某场景.tscn` | 把场景挂进战场层做试验 |
| `--bench` | 统计帧时间，写 `perf.json` |
| `--env=名:值,名:值` | 启动后改主场景环境的属性，做对比用，例 `--env=glow_enabled:false` |

拼对照图：

```bash
python3 tools/sheet.py <截图目录> <输出.png> [--crop=x0,y0,x1,y1] [--cols=6] [--pick=seq|shot] [--from=秒] [--to=秒] [--scale=1.0]
```

### 写演示脚本

`--demo=weave` 这类不带前缀的名字在 `scripts/dev/demos.gd` 里找；`--demo=前缀:名字` 读 `scripts/dev/demos_<前缀>.gd`。新文件提供一个静态函数，返回按 `t`（秒）升序的事件数组：

```gdscript
extends RefCounted

static func get_demo(demo_name: String) -> Array:
	return [
		{"t": 1.0, "do": "move", "x": -1.0, "y": 0.0},
		{"t": 1.5, "do": "move", "x": 0.0, "y": 0.0},
		{"t": 2.0, "do": "stroke", "dur": 0.45, "pts": [Vector2(250, 620), Vector2(660, 600)]},
	]
```

事件类型：`move`（x、y）、`focus`（on）、`key`（action、on）、`tap`（action）、`stroke`（dur、pts，鼠标沿战场坐标画一笔）、`god`（on）、`call`（node、method、args）、`log`（text）。现成写法见 `demos.gd`、`demos_brush.gd`、`demos_fx.gd`。

## HDR 画布的颜色规则

渲染用 Forward+，开了二维 HDR 和泛光。以下结论来自 `scripts/dev/color_probe.gd` 的读回实验：

- 原样当线性值用：着色器里不带 `source_color` 的 uniform、MultiMesh 实例颜色、`INSTANCE_CUSTOM`、`CUSTOM0`。
- 引擎会做 sRGB 到线性的转换（大于 1 的值会被放大，2.2 变成 6.2）：`modulate`、顶点色、`Line2D` 和 `draw_*` 的颜色、带 `source_color` 的 uniform。要给这些入口传线性 HDR 值时用 `Hdr.enc(r, g, b, a)`（`scripts/fx/hdr.gd`）。
- 界面（画布层 1 及以上）不吃泛光，按普通 sRGB 颜色写。
- 全屏泛光只取线性值超过 1 的部分往外晕（`scenes/main.tscn` 里环境的背景模式必须是「画布」，泛光才作用到二维画面）。该发光的东西给到 1 以上，不该晕的留在 1 以内；白芯给得太高会晕出一圈白，把本色冲淡。

## 查引擎接口

写 Godot 接口前先查：

```bash
python3 tools/api.py <类名> [关键字...]
```

它读 `tools/.apidoc/` 里的 4.8 类参考（不进仓库）。目录不存在时先导出一次：

```bash
godot4 --headless --doctool tools/.apidoc
```
