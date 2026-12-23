# 《墨空 · INKSKY》Godot 4 原生引擎垂直切片

本分支『godot/vertical-slice』位于独立 worktree（`~/workspaces/skycraft-godot`），基于『codex/ink-bridge』提交『a26760d』切出，未修改原工作区。

## 已完成架构与交付内容

### 1. 离线美术与碰撞遮罩编译器（零重写 1.1 万行 Canvas2D）
- 入口：[bake-assets.mjs](../tools/godot/bake-assets.mjs)、[baker-entry.ts](../tools/godot/baker-entry.ts)
- 通过本机 Vite + 无头 Chromium 复用现有 `src/art/` 绘制逻辑，以 2× 分辨率离线烘焙 34 个第一幕精灵（`player` 16 帧、吞桥兽 5 部件、双炮台、飞蜂、纸鹤、风筝、运甲车、供墨盘、各类掉落物与印章/笔尖），连同独立 HDR 发光层（`*_glow.png`）与 4px 像素碰撞遮罩（`masks/*.bin`），以及 `bridgeLandscape()` 断桥长卷、两岸花灯、3 名桥工角色，输出到 `godot/assets/baked/`。
- 同步 81 个真实 OGG 录音（4 首配乐、71 段拟音、6 段中文配音）、`stage1-dawn.webp` 远景与朱雀仿宋字体 `ZhuqueFangsong-Regular.ttf`。

### 2. 原生 Godot 4.8 渲染与 Compute Shader 墨流体管线
- 工程配置：[project.godot](../godot/project.godot)（Forward+、HDR 2D、`1440×900` 桌面布局 + 居中 `900×1200` 战场视口、60 Hz 固定物理步长、键鼠与手柄输入映射）。
- **GPU Compute Shader 墨流体**：[fluid_sim.gd](../godot/scripts/fluid_sim.gd) + [fluid_composite.gdshader](../godot/shaders/fluid_composite.gdshader)
  - 在 Forward+（Vulkan / D3D12 / Metal）下通过 `RenderingDevice` 动态编译 8 个 GLSL 450 Compute Shader（批量 Splat、Curl、Vorticity、Divergence、12 轮 Jacobi Pressure、GradientSub、Velocity Advect、Dual Dye Ink+Glow Advect），经 `Texture2DRD` 直接合成到 2D 战场，带能量自动休眠。
  - 在无头测试或兼容模式下自动降级为 CPU 网格，保证 CI 可回归。
- **水墨晓山动态背景**：[stage1_mountain.gdshader](../godot/shaders/stage1_mountain.gdshader)，移植自 `src/bg/stage1.ts`，支持蜿蜒山径、山涧水波、量化水墨皴法山体、谷雾与 16 盏实时战斗动态光源。
- **HDR 后处理**：[post_process.gdshader](../godot/shaders/post_process.gdshader)，包含冲击波扭曲、执笔 0.25× 子弹时间水墨晕染与微缩放、宣纸细纹、暗角与 Neutral 色调映射。

### 3. 音频四总线混音系统
- [default_bus_layout.tres](../godot/default_bus_layout.tres) + [audio_director.gd](../godot/scripts/audio_director.gd)
- 还原 `src/audio/engine.ts` 的 `Music` / `Combat`（带低通滤波器）/ `Hero` / `Voice` → `Master`（`-5 dB` 限制器）结构；支持多版本拟音轮询、配乐平滑交叉淡入淡出、执笔收暗远景声场以及对白/大招动态压低。

### 4. 第一幕可玩垂直切片
- [stage1_slice.gd](../godot/scripts/stage1_slice.gd)、[bridge_raid.gd](../godot/scripts/bridge_raid.gd)、[brush_system.gd](../godot/scripts/brush_system.gd)、[bullet_pool.gd](../godot/scripts/bullet_pool.gd)、[main_controller.gd](../godot/scripts/main_controller.gd)
- **三阶段串联可玩**：
  1. **横斩双炮**：一笔横斩两座金圈炮台，或用 1/2/3 切换火羽、光束、雷弧破阵。
  2. **断桥救援与吞桥兽**：俯冲砸断旧桥 → 一笔连起两岸金灯贴合曲线铺桥 → 3 名桥工过桥 → 红线金圈火球预警，支持横划留墨墙或按住笔接住火球松手展翼回击 → 漏接触发桥工失足，可一笔连灯与岸绳拽回桥面 → 紫弹扇可画圈封敌。
  3. **供墨盘断供与编队**：击破紫线相连的供墨盘立刻清弹并令两侧炮台哑火，衔接纸鹤慢弹与重甲运车。
- **快捷键**：`F1`/`F2`/`F3` 跳转三阶段，`F4` 开关实时性能遥测面板，`F5` 切换流体画质档位。

## 试玩与验收命令

### 从 WSL 一键拉起 Windows 原生 RTX 5070 Ti（Vulkan Forward+，推荐）
脚本会自动定位活跃的 `/run/WSL/*_interop` 套接字、切到 `/mnt/c` 并重定向 `</dev/null`，直接调用装在 Windows NTFS 本地盘（`%LOCALAPPDATA%\Godot4\Godot_v4.8-stable_win64.exe`）上的原生 Godot 4.8：

```bash
cd ~/workspaces/skycraft-godot
./tools/godot/run-slice.sh --win          # 交互试玩（Windows 原生 GPU）
./tools/godot/run-slice.sh --win-shots    # 在 Windows GPU 自动抓取三阶段实机 Vulkan 截图
./tools/godot/run-slice.sh --test         # Linux 无头确定性玩法回归（< 1s）
node tools/godot/bake-assets.mjs          # 重新烘焙离线图集与 4px 碰撞遮罩
```

也可以在 Windows 资源管理器直接双击 [play-win.cmd](../tools/godot/play-win.cmd)。

## 本轮实测结果

- **离线烘焙**：34 个精灵 + 8 份断桥美术 + 81 个真实 OGG 音频 + 朱雀仿宋字体与远景，经 `godot4 --headless --import` 导入 139 项资源零报错。
- **无头确定性玩法回归（`run-slice.sh --test`）**：全部通过（`baked_assets=34`、`pixel_mask_4px=ok`、`phase1_gate_slash=2/2`、`phase2_bridge_built=ok(43 pts)`、`phase2_escort_rescued=3/3(defended=4,ripostes=4,advanced_to_p3)`、`phase2_lifeline_recovery=ok`、`phase3_supply_cutoff=2/2`、`mantra_cast=ok`）。
- **Windows 真机硬件 Vulkan 实拍（`run-slice.sh --win-shots`）**：
  - GPU：`NVIDIA GeForce RTX 5070 Ti`（`Vulkan 1.4.357 - Forward+`）
  - 帧率：`60.0 FPS (16.67 ms)` 满帧稳锁
  - 墨流体：`Vulkan Compute (192x256 / 384x512)` 活跃求解耗时 **`0.22–0.23 ms`**，8 个 GLSL 450 Compute Shader 全部编译执行通过，退出零 Vulkan 报错。
  - 三阶段实拍图已核对（`.shots/godot-slice/phase1.png`、`phase2.png`、`phase3.png`）。
- **剩余缺口**：
  - 当前为第一幕核心机制与渲染验证切片（横斩双炮、断桥救援与吞桥兽、供墨盘断供与基础编队）；完整第一幕的纸龙四段、铜雀六诀、商店成长以及二三幕、九阵试锋与百灯竞渡尚未迁移。
  - 退出日志偶见少量 `RefCounted` 测试对象退出清理提示，交互试玩期间不影响运行，后续全量迁移时随场景节点化统一收口。
