---
name: inksky-dev
description: 在墨空 INKSKY 仓库内开发和验收关卡、操作、角色、演出、资源、音频和离线试玩，或复现回归、批量录制和比较两轮实拍时使用。范围限本地工具和游戏，不包含发布或分支合并。
---

# 墨空开发与验收

从仓库根目录运行命令。先读 [开发手册](../../../docs/development.md) 中对应的流程。有变动时以 `npm run lab -- list` 和 `npm run lab -- scenes` 为准。

1. 用 `git status --short --branch`、`git rev-parse --show-toplevel HEAD` 核对目录、分支、提交和本地改动。首次进工作目录运行 `npm run doctor`。旧的预览端口、离线 HTML、截图和历史报告都可能来自另一个分支。
2. 先跑 `npm run check:changed -- --plan`。已提交内容用 `--base <已核对的共同基线>`。按风险补最小复现。优先保留失败证据，修好后用 `npm run lab -- retry <报告目录>`。分支切换或公共战斗逻辑变化时加跑 `npm run check:gameplay`。
3. 对玩家操作，用 `npm run lab -- test smoke` 走标题、进入战场、切色、移动、拖画、暂停与返回。对结局，用 `pilgrimage` 核对三幕通关、画卷和救援数。前者不改游戏状态，后者固定输入并跳过逐帧渲染和声音。三档 `expansion` 开了辅助，不能据此判断通关难度。
4. 对卡点和演出，先用 `scene` 从指定检查点或首领阶段定帧，再用 `record 名称 --dry` 检查动作脚本。用 `--keyframes` 检查构图，用 `--compact` 检查连续动作及音画关系。用 `compare 旧目录 新目录` 排查变化，查看实际图片和视频。可读性、操作反馈、停顿、遮挡与音色都要单独判断。
5. 每轮只跑一批图形任务，多个名称写在同一命令。报告中确认目标是源码、构建版还是单文件。交付前查看 `sourceChanged`、未执行项和实拍文件，明确记录没有验证的部分。Ctrl+C 可取消，禁止按进程名结束浏览器。除非用户明确要求，不推送、不发布、不改共享分支。
6. 长任务曾在执行中收到终止信号。需要全量验收且代码已提交时，按开发手册用 `test all --part 1/4` 至 `4/4` 分开运行。按时间顺序用 `coverage` 汇总各批和复跑报告，检查有没有遗漏、失败或缺少结束版本记录的项目。

## 需要重点保留的演出

- 做首领时先读[首领动作与实战反馈](../../../docs/boss-direction.md)。先做出一个完整招式的预备、出手、反制和收势，听游戏混音，看近身和远景。按变化选择最小实战复测，兼容性与重复跑全套优先级最低。

- 救桥要看第一笔落下、松手反馈、拦截、回击、过桥和失败补救。用 `test bridge --shots` 和 `record lifeline`，不要只读结算数字。
- 纸龙以[画卷实战](../../../docs/boss-direction.md)为准。保留纸扎中国龙的长吻、须角、篾骨、红线与山水纸面。先看破卷远近和连续回头，再看扑爪落点、断绳反制、夺印撕令、穿鳞、双焰与纸替身。可用 `?paper=1` 或 `npm run offline -- /tmp/inksky-dragon.html --paper` 直接选段。调整伤害优先用 `test dragon-duel` 对齐装备和实操时钟。演出按需用 `record paper-dragon inheritance`。六场破招可用 `record bosses --compact`。掌上幼龙也须为无翼中国龙，参见[美术说明](../../../docs/art/scroll-dragon.md)。
- 三色泼墨要看完整火凤、水龙、八卦雷阵。用 `test mantra mantra-tactics` 和 `record mantra`，逐个验证施放、命中与收招。
- 配乐偏史诗交响和中国风。使用有来源的真实录音，避免 MIDI 感、纯电子合成音效和短促低频噗声。音频时长、峰值和解码检查通过后仍需试听，尤其听对白、拟音与音乐是否互相遮挡。
