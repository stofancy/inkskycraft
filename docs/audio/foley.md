# 飞行与救援拟音来源

[成品目录](../../public/audio/sfx/organic/)共有 52 组、103 个 Ogg Vorbis 文件。全部以现场拟音或真实乐器的录音为声源，使用 44.1 kHz 单声道，左右位置留给游戏控制。下表只涵盖这个目录，配乐另见[游戏署名页](../../public/audio/credits.html)。

## 剪辑和播放

每段从下列录音中取材。剪辑时截取不同动作，清理话筒低频风噪，按需要调整速度、频段和力度，分层错开起音，加淡入淡出，最后编码为 OGG。没有用振荡器、生成噪声或 MIDI 音序填补声音。

| 游戏动作 | 剪辑方式 |
| --- | --- |
| 三种攻击 | 红色取衣袖、羽翅和短刷声，蓝色取水花和纸面摩擦，紫色取抖布、翻纸和羽翅的两次错拍。每种四份，取自不同时间的动作。 |
| 命中、撞甲和反弹 | 普通命中用木片和石块。撞甲叠入金属碰撞和链节，反弹以竹竿掠风和水沫为主，铁砧余响和链节退到后面。 |
| 击破和爆发 | 小目标破裂用木板落地、石块碰撞和布料。大目标叠入现场雷声、大鼓和钹。灵墨爆发用越南筝真实上行扫弦，以鼓、锣和水声收束。 |
| 首领破招与预警 | 击破首领一个阶段时，爆裂声上叠一段 `extend` 的筝扫弦。危险预警单独用 `warning` 的鼓和长锣，两者独立计时。 |
| 吞桥兽 | 叠合狮吼和犬类咆哮，起声处加入水花和扑翼。 |
| 鲲化鹏 | 鲲低头时，木片和链节先扣紧，近处的入水声随后展开，水沫退去时露出换羽的摩擦声。鹏展翼和下扑分别取自两组鸟翼扑动，外套掠过和阵风补足气流，关节处保留木片与链节的轻响。 |
| 架桥和过桥 | 木板先后落地，最后一块叠入闷击框鼓。每人上岸时先响木地板脚步，约 60 毫秒后拨弦，随后响起手持音条的余韵。按顺序原速播放 `safe_1`、`safe_2`、`safe_3`，三个音高已写入录音。 |
| 运笔和蓄势 | 起落笔用真笔刷、钢笔、翻纸和泼水。运笔循环用 128 毫秒交叉淡化。慢动作和蓄势中倒放部分水声、拍翅或锣钹尾音，形成吸气般的渐强。 |
| 飞身追击和一笔破阵 | 飞身用 `graze` 的衣袖、竹竿掠风，约 0.21 秒，独立于擦弹计时。破阵沿用 `slash` 的挥击与金属余响，空斩也能听见。若同一击切断纸龙锁链或划掉名签，优先保留断链或撕纸声。 |
| 决死泼墨 | 单独播放 `warning` 中的锣。跳过前 155 毫秒的鼓点，响起 265 毫秒后迅速淡出。落笔、普通预警和慢动作都不会挡住决死提示。 |
| 百灯竞渡 | 接灯是纸响、木块轻击和水花。收齐五灯才响筝弦，过完五阵时换成扫弦与排铃。 |
| 循声寻舟 | 取河上划桨录音中的两次划水，略微加快，叠入船内录下的桨架声。削弱低频风噪与近处的水花高频，让第二桨在琴声中淡出。整段长 4.65 秒，只在寻舟结局播放一次。 |
| 菜单和拾取 | 移动光标时翻动纸页，轻敲木块，确认时先听到纸页擦过木面，随后是越南筝较低的 B3 拨弦。道具和奖牌使用钱币落在木面和布上的录音，轻碰声中留有手铃余音。 |

## 五字泼墨与纸龙

离火用鼓点和纸刷落字。坎水起手用 `metamorph_dive`，第一、三字用 `water`。震雷第一、三字用 `ricochet`，第五字接 `explode_l` 的雷声。四个调用各自计时，避免普通战斗音效抢掉落笔的节拍。

以下 19 段从本目录既有录音中再次剪辑混合，沿用下方两张来源表中的 CC0 录音。右栏给出取材的成品组，可据此查到原作者、原录音和许可。

| 成品组 | 动作和声音 | 所用录音组 |
| --- | --- | --- |
| `mantra_start` | 起笔时鼓、纸和木片同时轻响 | `plank`、`warning`、`brush_start`、`metamorph_wings`、`hit` |
| `mantra_hit` 第 1 至 4 字 | 纸面短刷与衣袖掠风交替，第三、四字相隔约 140 毫秒 | `brush_start`、`brush_release`、`brush_loop`、`shot_red`、`shot_purple`、`graze`、`hit` |
| `mantra_hit` 第 5 字 | 框鼓与木板重落，补一声金属余响 | `plank`、`seal`、`hit_armor`、`explode_s`、`menu_back` |
| `mantra_finale` | 末字收印后掠风，淡入筝扫弦 | `extend`、`rush`、`bullet_time`、`seal` |
| `bomb_red` | 两次扑翼后羽梢擦过 | `metamorph_wings`、`shot_red`、`shot_purple`、`bullet_time`、`brush_loop`、`seal` |
| `bomb_blue` | 入水、卷浪与水滴 | `metamorph_dive`、`water`、`metamorph_wings`、`ending_oars`、`shot_blue` |
| `bomb_purple` | 金石先响，雷声两次错开 | `explode_l`、`ricochet`、`laser_fire`、`explode_boss`、`hit_armor`、`slash` |
| `paper_wind` | 风筝放线时纸与布迎风翻动 | `shot_purple`、`laser_charge`、`metamorph_wings`、`bullet_time`、`menu_back`、`brush_release`、`shot_red` |
| `paper_open` | 纸鳞依次展开，约 440 毫秒后木扣卡紧。两段轮换 | `shot_purple`、`menu_move`、`menu_back`、`lamp`、`brush_start`、`shot_red`、`seal`、`hit`、`plank`、`hit_armor` |
| `paper_grab`、`paper_stamp` | 落爪接短刮擦，大印落下保留框鼓余振 | `explode_s`、`warning`、`hit_armor`、`plank`、`hit`、`brush_start`、`explode_m`、`shot_purple`、`menu_back`、`seal` |
| `paper_hook` | 挂钩入木，链节收紧 | `plank`、`hit_armor`、`slash`、`water`、`item`、`ricochet` |
| `paper_cut_1` | 断链时一声金响 | `graze`、`slash`、`hit_armor`、`item`、`ricochet`、`counter_success` |
| `paper_cut_2` | 划掉名签时的撕纸与木击 | `graze`、`menu_back`、`brush_release`、`shot_purple`、`hit`、`plank`、`lamp`、`brush_start` |
| `paper_burn` | 以纸面摩擦、拍翼与碎纸声表现逐节烧尽，爆裂声由每节消散动作另行触发 | `shot_purple`、`brush_release`、`metamorph_wings`、`brush_loop`、`explode_boss`、`menu_back`、`laser_charge`、`menu_move`、`brush_start`、`shot_red`、`graze` |

## Freesound 录音

以下 28 段在各自作品页标为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。取材使用作品页公开提供的高质量预听文件。链接指向标题、上传者、说明与许可所在的原作品页。表内保留上传名，已知实际录音者另列。

| 上传者 | 作品与许可 | 声源 | 用于成品组 |
| --- | --- | --- | --- |
| acrober | [slowpaintstrokes_1-2.aif](https://freesound.org/people/acrober/sounds/86114/) | 缓慢涂刷 | `brush_loop` |
| Anthousai | [coins - in cloth 03.wav](https://freesound.org/people/Anthousai/sounds/336573/) | 硬币落在布上 | `item`、`medal` |
| BenjaminNelan | [Paper Rustle](https://freesound.org/people/BenjaminNelan/sounds/353125/) | 纸页摩擦 | `lamp`、`brush_release`、`graze`、`menu_back`、`menu_move`、`menu_ok` |
| craigsmith | [R11-45-Growling Dog.wav](https://freesound.org/people/craigsmith/sounds/479637/) | 大型犬近处低吼 | `roar` |
| craigsmith | [R21-40b-Bird Wings Flapping.wav](https://freesound.org/people/craigsmith/sounds/479605/) | 室内鸟翼扑动 | `bomb`、`bullet_time`、`roar`、`rush`、`shot_purple`、`shot_red`、`metamorph_wings` |
| craigsmith | [S01-09_Short lion roars.wav](https://freesound.org/people/craigsmith/sounds/675443/) | 短促狮吼 | `roar` |
| craigsmith | [S10-20 Heavy stone falling onto stone.wav](https://freesound.org/people/craigsmith/sounds/675741/) | 重石落在石面 | `explode_boss`、`explode_l`、`explode_m`、`explode_s`、`hit`、`hit_armor` |
| felix.blume | [Water Splash](https://freesound.org/people/felix.blume/sounds/434978/) | Sara Lana 在罗马尼亚录制的近距离入水声 | `bomb`、`bullet_time`、`laser_fire`、`roar`、`water`、`metamorph_dive` |
| Fenodyrie | [rowing boat from inside.wav](https://freesound.org/people/Fenodyrie/sounds/588307/) | 船内的桨架吱响及桨叶入水声 | `ending_oars` |
| fran_marenco | [Paddling 3](https://freesound.org/people/fran_marenco/sounds/796427/) | El Manso 河上的划桨声 | `ending_oars` |
| hanasmusic | [Fountainpen_Write_1_Texture](https://freesound.org/people/hanasmusic/sounds/841413/) | 钢笔接触纸面 | `brush_loop`、`brush_start` |
| IENBA | [Footsteps on wood floor](https://freesound.org/people/IENBA/sounds/485421/) | 木地板脚步 | `safe` |
| Infinita08 | [Lightning Thunder Crack](https://freesound.org/people/Infinita08/sounds/729539/) | 近场雷声 | `bomb`、`explode_boss`、`explode_l`、`explode_m`、`laser_fire` |
| krokoi63 | [Painting, many short brush strokes](https://freesound.org/people/krokoi63/sounds/415518/) | 短促笔刷 | `brush_loop`、`brush_release`、`brush_start`、`bullet_time`、`medal`、`menu_back`、`seal`、`shot_blue`、`shot_red` |
| kyles | [chain thick rattle hooked onto metal1.wav](https://freesound.org/people/kyles/sounds/452576/) | 粗链撞击金属 | `hit_armor`、`ricochet`、`metamorph_dive`、`metamorph_wings` |
| Mihacappy | [paperrustle.wav / Notebook Page Flipping](https://freesound.org/people/Mihacappy/sounds/814247/) | 笔记本连续翻页 | `brush_start`、`counter_fail`、`item`、`menu_move`、`shot_purple` |
| Mihacappy | [wrench_impacts.wav](https://freesound.org/people/Mihacappy/sounds/835174/) | 扳手碰击 | `hit_armor`、`ricochet`、`slash` |
| nicoproson | [Couple of coins on wood top](https://freesound.org/people/nicoproson/sounds/776504/) | 硬币落在木台 | `medal` |
| Nox_Sound | [Foley_Clothes_Jacket_Whoosh_Sequence_Stereo.wav](https://freesound.org/people/Nox_Sound/sounds/495390/) | 外套快速掠过 | `brush_release`、`graze`、`shot_blue`、`shot_red`、`slash`、`metamorph_wings` |
| PelicanPolice | [Fabric flaps](https://freesound.org/people/PelicanPolice/sounds/580967/) | 抖动布料 | `explode_s`、`laser_charge`、`laser_fire`、`shot_purple`、`slash` |
| qubodup | [SWOSH-01 44.1kHz](https://freesound.org/people/qubodup/sounds/59988/) | 竹竿掠风 | `ricochet` |
| qubodup | [Swipe Whoosh](https://freesound.org/people/qubodup/sounds/60007/) | 竹竿掠风 | `graze`、`ricochet`、`slash` |
| qubodup | [Swoosh Metal Rod Swing Sound made with Bamboo Stick](https://freesound.org/people/qubodup/sounds/60006/) | 竹竿掠风 | `graze`、`ricochet`、`slash` |
| qubodup | [Water Splash 2](https://freesound.org/people/qubodup/sounds/210427/) | 浇水声 | `lamp`、`festival`、`brush_release`、`brush_start`、`counter_success`、`extend`、`plank`、`ricochet`、`rush`、`safe`、`shot_blue`、`water`、`metamorph_dive` |
| qubodup | [Whoosh](https://freesound.org/people/qubodup/sounds/60013/) | 竹竿掠风 | `graze`、`ricochet`、`slash` |
| SamsterBirdies | [Heavy gusts of wind](https://freesound.org/people/SamsterBirdies/sounds/565140/) | 阵风 | `laser_charge`、`metamorph_dive`、`metamorph_wings` |
| TheLittleCrow | [Wooden Planks Dropping on Concrete, Breaking Wood](https://freesound.org/people/TheLittleCrow/sounds/589866/) | 木板撞地与断裂 | `counter_fail`、`explode_boss`、`explode_l`、`explode_m`、`explode_s`、`hit`、`plank`、`metamorph_wings` |
| unfa | [wood plank impact ground hits forest bouncing](https://freesound.org/people/unfa/sounds/857862/) | 木板从不同高度落地 | `counter_fail`、`explode_l`、`explode_m`、`explode_s`、`hit`、`item`、`menu_back`、`menu_ok`、`plank`、`safe`、`seal`、`metamorph_dive` |

## Versilian Studios 乐器录音

另有 27 个片段来自 Versilian Studios LLC 的 [Versilian Community Sample Library](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e)，采用 [CC0 1.0](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/LICENSE)。下表列出取样所用的录音文件，链接固定到同一版录音库。筝声来自越南筝 đàn tranh。

| 实录乐器 | 录音文件 | 用于成品组 |
| --- | --- | --- |
| 越南筝单次拨弦 | [B3_mf_1.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Chordophones/Zithers/Dan%20Tranh/Normal/B3_mf_1.wav)、[C#4_mf_1.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Chordophones/Zithers/Dan%20Tranh/Normal/C%234_mf_1.wav)、[F#4_f_1.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Chordophones/Zithers/Dan%20Tranh/Normal/F%234_f_1.wav)、[B4_f_1.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Chordophones/Zithers/Dan%20Tranh/Normal/B4_f_1.wav)、[F#3_ff_1.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Chordophones/Zithers/Dan%20Tranh/Normal/F%233_ff_1.wav) | `festival`、`counter_success`、`menu_ok`、`safe` |
| 越南筝扫弦 | [Gliss_Up_Med_ff_1.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Chordophones/Zithers/Dan%20Tranh/Gliss/Gliss_Up_Med_ff_1.wav) | `festival`、`extend`、`rush` |
| 手持音条 | [sus_D5_r01_main.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Hand%20Chimes/sus_D5_r01_main.wav)、[sus_E5_r01_main.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Hand%20Chimes/sus_E5_r01_main.wav)、[sus_A4_r01_main.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Hand%20Chimes/sus_A4_r01_main.wav) | `safe` |
| 尼泊尔手铃 | [HB_1.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Hand%20Bells%2C%20Nepalese/HB_1.wav)、[HB_2.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Hand%20Bells%2C%20Nepalese/HB_2.wav)、[HB_3.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Hand%20Bells%2C%20Nepalese/HB_3.wav) | `counter_success`、`item`、`medal` |
| 音树 | [BellTree_Stroke_1_Mid.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Bell%20Tree/Stroke/BellTree_Stroke_1_Mid.wav) | `festival`、`extend`、`safe` |
| 锣 | [gong_f.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Gong%201/gong_f.wav)、[gong_fff.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Gong%201/gong_fff.wav) | `bomb`、`explode_boss`、`laser_charge`、`rush`、`seal`、`warning` |
| 对钹 | [cymbal_crash1_mf1.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Clash%20Cymbals%201/cymbal_crash1_mf1.wav) | `bomb`、`explode_boss`、`laser_charge`、`laser_fire`、`rush`、`warning` |
| 铁砧 | [Anvil_Hit1_v2_rr1_Mid.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Anvil/Anvil_Hit1_v2_rr1_Mid.wav)、[Anvil_Hit2_v2_rr1_Mid.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Anvil/Anvil_Hit2_v2_rr1_Mid.wav)、[Anvil_Hit3_v3_rr1_Mid.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Anvil/Anvil_Hit3_v3_rr1_Mid.wav) | `counter_success`、`hit_armor`、`ricochet`、`seal`、`slash`、`warning` |
| 木块 | [wood_click_f_rr1.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Woodblock/wood_click_f_rr1.wav)、[wood_click_f_rr2.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Woodblock/wood_click_f_rr2.wav)、[wood_click_ff.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Woodblock/wood_click_ff.wav) | `lamp`、`menu_move`、`plank` |
| 框鼓 | [HDrumL_Hit_v3_rr1_Sum.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Membranophones/Struck%20Membranophones/Frame%20Drum/HDrumL_Hit_v3_rr1_Sum.wav)、[HDrumL_HitMuted_v3_rr2_Sum.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Membranophones/Struck%20Membranophones/Frame%20Drum/HDrumL_HitMuted_v3_rr2_Sum.wav) | `plank`、`seal` |
| 大鼓 | [BDrumNew_hit_v7_rr1_Sum.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Membranophones/Struck%20Membranophones/Bass%20Drum%201/BDrumNew_hit_v7_rr1_Sum.wav) | `bomb`、`explode_boss`、`explode_l`、`rush` |
| 绳索调音小鼓 | [RopeSnare_low_ns_Main_vl3_rr1.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Membranophones/Struck%20Membranophones/Snare%20Drum%2C%20Rope%20Tension/Low/RopeSnare_low_ns_Main_vl3_rr1.wav)、[RopeSnare_low_ns_Main_vl2_rr2.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Membranophones/Struck%20Membranophones/Snare%20Drum%2C%20Rope%20Tension/Low/RopeSnare_low_ns_Main_vl2_rr2.wav) | `warning` |
