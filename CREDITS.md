# 外部素材来源与许可

音效和配乐从《墨空》网页版仓库复制，来源记录在该仓库的 `docs/audio/foley.md` 和 `public/audio/credits.html`。本文只摘录切片用到的部分。切片里只动过一个文件：`slash_1` 的开头剪掉了 55 毫秒（它的起音比另外两段刀声晚约 60 毫秒，会比画面慢半拍），其余文件原样使用。

## 配乐

| 切片内文件 | 曲目 | 原录音 | 许可 |
| --- | --- | --- | --- |
| `assets/audio/music/stage1.ogg` | 《晓山返笔》 | [斯美塔那《伏尔塔瓦河》](https://commons.wikimedia.org/wiki/File:Smetana,_M%C3%A1_vlast_-_Vltava_-_The_Moldau.ogg) | 网页版署名页记为 CC0 1.0 |

署名页说明管弦乐录音来自 [Musopen](https://musopen.org/blog/musopen-kickstarter-project-1-complete/)，游戏版本做过选段和动态调整，保留原曲演奏速度。

## 音效

文件在 `assets/audio/sfx/`，共以下各组：`shot_red`、`hit`、`explode_s`、`explode_m`、`explode_l`、`fracture`、`brush_start`、`brush_release`、`bullet_time`、`brush_loop`、`slash`、`ricochet`、`graze`、`menu_move`、`menu_ok`、`menu_back`、`warning`、`extend`。声源是现场拟音和真实乐器录音。

部分成品由其他组的旧版录音重新剪辑而成（例如连射、击中、爆炸、`fracture`、`menu_back`）。下面两张表列出 `foley.md` 中直接标给上述各组的声源；经由重剪带入的其他声源（均为同一批 CC0 录音）以 `foley.md` 的完整记录为准。

### Freesound 录音（[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)）

| 上传者 | 作品 | 用于 |
| --- | --- | --- |
| acrober | [slowpaintstrokes_1-2.aif](https://freesound.org/people/acrober/sounds/86114/) | `brush_loop` |
| BenjaminNelan | [Paper Rustle](https://freesound.org/people/BenjaminNelan/sounds/353125/) | `brush_release`、`graze`、`menu_back`、`menu_move`、`menu_ok` |
| craigsmith | [R21-40b-Bird Wings Flapping.wav](https://freesound.org/people/craigsmith/sounds/479605/) | `bullet_time`、`shot_red` |
| craigsmith | [S10-20 Heavy stone falling onto stone.wav](https://freesound.org/people/craigsmith/sounds/675741/) | `explode_s`、`explode_m`、`explode_l`、`hit` |
| felix.blume（Sara Lana 录制） | [Water Splash](https://freesound.org/people/felix.blume/sounds/434978/) | `bullet_time` |
| hanasmusic | [Fountainpen_Write_1_Texture](https://freesound.org/people/hanasmusic/sounds/841413/) | `brush_loop`、`brush_start` |
| Infinita08 | [Lightning Thunder Crack](https://freesound.org/people/Infinita08/sounds/729539/) | `explode_m`、`explode_l` |
| krokoi63 | [Painting, many short brush strokes](https://freesound.org/people/krokoi63/sounds/415518/) | `brush_loop`、`brush_release`、`brush_start`、`bullet_time`、`menu_back`、`shot_red` |
| kyles | [chain thick rattle hooked onto metal1.wav](https://freesound.org/people/kyles/sounds/452576/) | `ricochet` |
| Mihacappy | [paperrustle.wav / Notebook Page Flipping](https://freesound.org/people/Mihacappy/sounds/814247/) | `brush_start`、`menu_move` |
| Mihacappy | [wrench_impacts.wav](https://freesound.org/people/Mihacappy/sounds/835174/) | `ricochet`、`slash` |
| Nox_Sound | [Foley_Clothes_Jacket_Whoosh_Sequence_Stereo.wav](https://freesound.org/people/Nox_Sound/sounds/495390/) | `brush_release`、`graze`、`shot_red`、`slash` |
| PelicanPolice | [Fabric flaps](https://freesound.org/people/PelicanPolice/sounds/580967/) | `explode_s`、`slash` |
| qubodup | [SWOSH-01 44.1kHz](https://freesound.org/people/qubodup/sounds/59988/) | `ricochet` |
| qubodup | [Swipe Whoosh](https://freesound.org/people/qubodup/sounds/60007/) | `graze`、`ricochet`、`slash` |
| qubodup | [Swoosh Metal Rod Swing Sound made with Bamboo Stick](https://freesound.org/people/qubodup/sounds/60006/) | `graze`、`ricochet`、`slash` |
| qubodup | [Water Splash 2](https://freesound.org/people/qubodup/sounds/210427/) | `brush_release`、`brush_start`、`extend`、`ricochet` |
| qubodup | [Whoosh](https://freesound.org/people/qubodup/sounds/60013/) | `graze`、`ricochet`、`slash` |
| TheLittleCrow | [Wooden Planks Dropping on Concrete, Breaking Wood](https://freesound.org/people/TheLittleCrow/sounds/589866/) | `explode_s`、`explode_m`、`explode_l`、`hit` |
| unfa | [wood plank impact ground hits forest bouncing](https://freesound.org/people/unfa/sounds/857862/) | `explode_s`、`explode_m`、`explode_l`、`hit`、`menu_back`、`menu_ok` |

### Versilian Community Sample Library（[CC0 1.0](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/LICENSE)）

Versilian Studios LLC，[录音库固定版本](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e)。

| 实录乐器 | 录音文件 | 用于 |
| --- | --- | --- |
| 越南筝单次拨弦 | B3_mf_1、C#4_mf_1、F#4_f_1、B4_f_1、F#3_ff_1 | `menu_ok` |
| 越南筝扫弦 | Gliss_Up_Med_ff_1 | `extend` |
| 音树 | BellTree_Stroke_1_Mid | `extend` |
| 锣 | gong_f、gong_fff | `warning` |
| 对钹 | cymbal_crash1_mf1 | `warning` |
| 铁砧 | Anvil_Hit1_v2、Anvil_Hit2_v2、Anvil_Hit3_v3 | `ricochet`、`slash`、`warning` |
| 木块 | wood_click_f_rr1、wood_click_f_rr2、wood_click_ff | `menu_move` |
| 大鼓 | BDrumNew_hit_v7_rr1 | `explode_l` |
| 绳索调音小鼓 | RopeSnare_low_ns_Main_vl3_rr1、RopeSnare_low_ns_Main_vl2_rr2 | `warning` |

## 字体

朱雀仿宋（`assets/fonts/ZhuqueFangsong-Regular.ttf`），Copyright (c) 2023, Zhejiang JadeFoci Techonology Co. LTD（授权文本原文拼写），SIL Open Font License 1.1。授权文本在 `assets/fonts/Zhuque-OFL.txt`，导出时复制到 exe 旁边。

## 美术

精灵由 12-14 Godot 试验仓库的 `tools/godot/bake-assets.mjs` 从《墨空》网页版烘焙成条带，再经本工程 `tools/bake_assets.py` 整理。法线贴图 `*_n.png` 由 `bake_assets.py` 按轮廓和明暗生成。

| 切片内文件 | 原始来源 | 作者、生成工具和许可 |
| --- | --- | --- |
| `assets/sprites/player_hull.png`、`player_hull_n.png` | 网页版 `public/art/player/xiaoman/sheet.png` | 见表下说明 |
| `assets/sprites/hornet.png`、`hornet_n.png` | 网页版 `public/art/enemies/ch1/hornet/sheet.png` | 见表下说明 |
| `assets/sprites/kite.png`、`kite_n.png` | 网页版 `public/art/enemies/ch1/kite/sheet.png` | 见表下说明 |
| `assets/sprites/player_quill*.png`、`player_shoulder*.png`、`player_keel*.png` | 网页版 `src/art/zhuque.ts` 的代码绘图 | 项目自有代码 |
| `assets/sprites/player_shadow.png`、`hornet_shadow.png`、`kite_shadow.png` | `tools/bake_shadows.py` 把机体剪影模糊成影子：自机取 `tools/reference/player_silhouette.png`（网页版 `src/art/zhuque.ts` 的代码绘图），敌机取上面两张序列帧的轮廓 | 同各自的来源图 |
| `assets/sprites/player_focus.png` | 网页版 `src/art/sprites_player.ts` 的代码绘图 | 项目自有代码 |
| `assets/sprites/brush_tip.png` | 网页版 `public/art/vfx/ink-brush.webp`，外加代码画的细圈 | 网页版说明记为 OpenAI 图像生成工具为该项目创作 |
| `assets/ui/stage1_dawn.png` | 网页版 `public/art/panoramas/stage1-dawn.webp`（网页版提交 8370694，2026-12-13） | 见表下说明 |
| `assets/ui/menu_stroke.png`、`life.png`、`life_lost.png` | `tools/bake_ui.py` 按公式生成 | 项目自制 |
| `assets/textures/` | `tools/bake_assets.py` 按公式生成 | 项目自制 |

自机机身、飞蜂、铜风筝和侧栏底图这四项，网页版仓库没有单独写明来源。网页版 README 的「素材与署名」一节记载同期的毛笔、纸龙、铜雀、晓山机关等美术都是 OpenAI 图像生成工具为该项目创作的，这四项按项目的一贯做法应属同一来源，这一点是推断，对外发布前请制作人确认。网页版整体尚未声明授权。

## 引擎

Godot Engine 4.8，MIT 许可。导出的 exe 包含引擎本体。引擎的许可、它带的第三方组件清单和各许可全文由 `tools/licenses.gd` 直接向引擎取得，导出时写成 `GODOT-LICENSES.txt` 放在 exe 旁边。
