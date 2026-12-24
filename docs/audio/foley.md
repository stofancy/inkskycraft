# 飞行与救援拟音来源

[成品目录](../../public/audio/sfx/organic/)共有 105 组、190 个 Ogg Vorbis 文件，以现场拟音、真实乐器和 CC0 音效录音为声源，使用 44.1 kHz 单声道，左右位置留给游戏控制。下表只涵盖这个目录，配乐另见[游戏署名页](../../public/audio/credits.html)。

## 剪辑和播放

每段从下列录音中取材。剪辑时截取不同动作，清理话筒低频风噪，按需要调整速度、频段和力度，分层错开起音，加淡入淡出，最后编码为 OGG。没有用振荡器、生成噪声或 MIDI 音序填补声音。战斗与首领的声音 12-24 重做过，见[下一节](#战斗与首领的声音)，这张表里的攻击、追踪矢和爆炸条目以那一节为准。

| 游戏动作 | 剪辑方式 |
| --- | --- |
| 三种攻击 | 红色取衣袖、羽翅和短刷声，蓝色取水花和纸面摩擦，紫色取抖布、翻纸和羽翅的两次错拍。每种四份，取自不同时间的动作。 |
| 追踪矢 `missile` | 三次不同的木击和链扣，接竹竿掠风、扑翼和纸声。取自 `hit`、`paper_hook`、`graze`、`metamorph_wings`、`ricochet`、`paper_wind`。两翼每次齐射合成一声，与雷弧分开。 |
| 命中、撞甲和反弹 | 普通命中用木片和石块。水束命中有音条、水花，雷弧命中有纸裂与铁砧声。撞甲叠入金属碰撞和链节，反弹以竹竿掠风和水沫为主，铁砧余响和链节退到后面。 |
| 撕开弱点 | `hit_weak` 复用 `paper_cut` 第二份撕纸录音。连续穿甲时至少相隔 0.65 秒，真正断链、撕卷、救舟的声音优先。 |
| 击破和爆发 | 小目标破裂用木板落地、石块碰撞和布料。大目标叠入现场雷声、大鼓和钹。灵墨爆发用越南筝真实上行扫弦，以鼓、锣和水声收束。 |
| 首领破招与预警 | 击破首领一个阶段时，爆裂声上叠一段 `extend` 的筝扫弦。危险预警单独用 `warning` 的鼓和长锣，两者独立计时。 |
| 吞桥兽 | 叠合狮吼和犬类咆哮，起声处加入水花和扑翼。 |
| 鲲化鹏 | 鲲低头时，木片和链节先扣紧，近处的入水声随后展开，水沫退去时露出换羽的摩擦声。鹏展翼和下扑分别取自两组鸟翼扑动，外套掠过和阵风补足气流，关节处保留木片与链节的轻响。 |
| 架桥和过桥 | 木板先后落地，最后一块叠入闷击框鼓。每人上岸时先响木地板脚步，约 60 毫秒后拨弦，随后响起手持音条的余韵。按顺序原速播放 `safe_1`、`safe_2`、`safe_3`，三个音高已写入录音。 |
| 运笔和蓄势 | 起落笔用真笔刷、钢笔、翻纸和泼水。运笔循环用 128 毫秒交叉淡化。行笔越快，摩擦声越亮、越响。停笔时让它淡出，竞渡时降低音量，留出接灯提示。慢动作和蓄势中倒放部分水声、拍翅或锣钹尾音，形成吸气般的渐强。 |
| 飞身追击和一笔破阵 | 飞身用 `graze` 的衣袖、竹竿掠风，约 0.21 秒，独立于擦弹计时。破阵沿用 `slash` 的挥击与金属余响，空斩也能听见。若同一击切断纸龙锁链或划掉名签，优先保留断链或撕纸声。 |
| 决死泼墨 | 单独播放 `warning` 中的锣。跳过前 155 毫秒的鼓点，响起 265 毫秒后迅速淡出。落笔、普通预警和慢动作都不会挡住决死提示。 |
| 百灯竞渡 | 接灯是纸响、木块轻击和水花。收齐五灯才响筝弦，过完五阵时换成扫弦与排铃。 |
| 循声寻舟 | 取河上划桨录音中的两次划水，略微加快，叠入船内录下的桨架声。削弱低频风噪与近处的水花高频，让第二桨在琴声中淡出。整段长 4.65 秒，只在寻舟结局播放一次。 |
| 菜单和拾取 | 移动光标时翻动纸页，轻敲木块，确认时先听到纸页擦过木面，随后是越南筝较低的 B3 拨弦。道具和奖牌使用钱币落在木面和布上的录音，轻碰声中留有手铃余音。 |

## 看着画面生成的战斗声与环境声

12-24 制作人对比后选定：三种武器发射与命中、撞甲、小弹、激光、小中大三档爆炸，以及三段环境循环，改用 OpenAI Sound。先录一段无声实战给 Codex，让它看着画面列出发声时刻、生成素材、剪进去听过再改，定下质感后按清单补齐其余。这些条目以本节为准，上下两张表里的旧做法不再使用。

- `python3 tools/sound-set.py 素材目录 public/audio/sfx/organic` 把 WAV 编成游戏文件，响度按组对齐旧录音。起音太尖时宁可轻一点，不压扁。
- 环境声 `amb_mountain`、`amb_river`、`amb_cloud` 是立体声循环，跟着配乐切换，对应关系写在 [`materials.ts`](../../src/audio/materials.ts) 的 `AMBIENCE`。喊话时和战斗声一起让开，暂停时收住。
- 配乐不用它写：试过灯河整首和三段小样，乐器音色不对、有跑调，全部退回。
- 标题曲《墨空》由 Google Lyria 4 生成（2026-12-24），管弦乐团加二胡、琵琶，约 84 BPM，带 SynthID 水印。取自一次生成的五分钟组曲第一段，119 秒，有完整的开头和收尾，放完停一口气再从头来。
- 雷公第一形态的《雷公执法》由 Google Lyria 4 生成（2026-12-24），管弦乐团、战鼓群和男声合唱，实测 131.35 BPM，带 SynthID 水印。按小节剪成 152 秒的循环，文件从第一拍起，雷公的招式按它对拍。换曲子要重量速度。
- 雷公第二形态的《雷公决胜》由 Google Lyria 4 在本项目旧曲上改编（2026-12-24），带 SynthID 水印。原速 131.45 BPM，制作人嫌慢，升半音并提速到 156 BPM，剪成 78 小节、120 秒的循环，文件从第一拍起。后两段的招式按它对拍，所以只整体提速，不做快慢起伏。
- 尾声《山河旧约》由 Google Lyria 4 生成（2026-12-24），管弦乐团加二胡、笛子、古琴和无词吟唱，带 SynthID 水印，提速 6%，约 93 BPM，160 秒。
- 灯河配乐《灯河还名》由 Google Lyria 4 生成（2026-12-24），民乐编制，130 BPM，带 SynthID 水印。成品按小节线剪成 96 小节、177 秒的循环：第一遍用开头的主题，第二遍用后段情绪更高的再现。

## 战斗与首领的声音

激光、喷火、导弹、爆炸、雷、炮、箭、浪和各首领的叫声，共 34 组 71 段。除锁链里叠了一层已有的 `paper_hook`，其余都由 [Freesound](https://freesound.org/) 上的 CC0 录音剪成，2026-12-24 逐条打开录音页核对过许可。激光、光束和电弧类录音出自作者的科幻音效，本身带合成成分，其余为实录。

把下表的录音下载成 `素材目录/<编号>.ogg` 后可以重剪，切点、频段、速度和电平都写在[剪辑脚本](../../tools/battle-foley.py)里：

```bash
python3 tools/battle-foley.py 素材目录 public/audio/sfx/organic [只剪哪几段…]
```

- 爆炸分四档。越小越短越亮，120 Hz 以下留给大爆炸和首领爆炸，几十架小飞机一起炸也不会糊成一片。
- 响度按 150 Hz 以上、最响的四分之一秒对齐，小喇叭上也能分出轻重。
- 一直在响的主炮、敌弹做短做轻，首领出招做重。节流间隔、音量和让位写在 [sfx.ts](../../src/audio/sfx.ts)。
- 铜雀、蜃、雷公、鲲、鹏各有自己的叫声，锁名塔用钟、锁链和垮塌声。
- 要和画面同拍的录音，开头不能留空。2026-12-24 剪掉了 `gale`、`suction`、`quake`、`heavy_swing`、`thunder_charge` 开头的静音；`explode_boss` 开头叠了一声 `explode_l`，原先要 0.25 秒才响起来，现在 15 毫秒。
- `node tools/film.mjs 首领:段 目录 --heard=目录` 能记下一段战斗里的全部声音事件，`tools/render-mix.mjs` 再把它渲染成整场混音。

| 录音 | 作者 | 用在 |
| --- | --- | --- |
| [Metal Door Slam_SoundSmith.wav](https://freesound.org/people/Lunardrive/sounds/48980/) | Lunardrive | `metal_slam` |
| [Fire Breath.wav](https://freesound.org/people/bspiller5/sounds/157616/) | bspiller5 | `fire_breath`、`fire_burst`、`phoenix` |
| [AGM-114 Hellfire Rocket Missile Launch.flac](https://freesound.org/people/qubodup/sounds/162368/) | qubodup | `missile` |
| [Flames 1](https://freesound.org/people/shastrocks/sounds/182120/) | shastrocks | `fire_breath`、`fire_burst`、`shot_red` |
| [Cannon Shot](https://freesound.org/people/qubodup/sounds/187767/) | qubodup | `cannon` |
| [Melee Weapon Swings](https://freesound.org/people/deleted_user_3656686/sounds/215160/) | deleted_user_3656686 | `chain_shoot`、`heavy_swing` |
| [Thunderstorm lightning strike](https://freesound.org/people/foad/sounds/243614/) | foad | `thunder`、`quake` |
| [rpg launcher  three shots.wav](https://freesound.org/people/klangfabrik/sounds/249298/) | klangfabrik | `missile` |
| [SFX Metal Shed Door - Hits, Clangs, Rattle](https://freesound.org/people/EpicWizard/sounds/264889/) | EpicWizard | `metal_slam` |
| [Dino Hiss Dragon Roar](https://freesound.org/people/999999990/sounds/320345/) | 999999990 | `cry_shen` |
| [Hammer and anvil](https://freesound.org/people/Duasun/sounds/321889/) | Duasun | `cry_sparrow` |
| [06/10/2014 close lightning strike](https://freesound.org/people/supercell10/sounds/336314/) | supercell10 | `thunder_charge` |
| [Whalesong.wav](https://freesound.org/people/taure/sounds/361423/) | taure | `cry_kun` |
| [Crashing Waves into Rocks 3](https://freesound.org/people/amholma/sounds/376794/) | amholma | `wave`、`shot_blue` |
| [Crashing Waves into Rocks 1](https://freesound.org/people/amholma/sounds/376799/) | amholma | `wave`、`suction`、`shot_blue`、`dragon` |
| [Waves Crashing Against Wall/Break Water 2](https://freesound.org/people/Ali_6868/sounds/384360/) | Ali_6868 | `wave` |
| [Longbow Release 1.wav](https://freesound.org/people/saturdaysoundguy/sounds/394178/) | saturdaysoundguy | `arrows` |
| [Arrow Loose and Flyby](https://freesound.org/people/saturdaysoundguy/sounds/394180/) | saturdaysoundguy | `arrows` |
| [Montbell (Bonshō) von Japan](https://freesound.org/people/Vurca/sounds/397352/) | Vurca | `bell_toll` |
| [laser blast.wav](https://freesound.org/people/pointparkcinema/sounds/407251/) | pointparkcinema | `laser_fire`、`shot_blue` |
| [Generic roar.wav](https://freesound.org/people/Tmd17/sounds/411755/) | Tmd17 | `cry_leigong` |
| [Missile](https://freesound.org/people/Jacco18/sounds/428360/) | Jacco18 | `missile` |
| [Very close lightning strike.](https://freesound.org/people/Simon%20Spiers/sounds/437243/) | Simon Spiers | `thunder`、`thunder_strike` |
| [chain thick rattle hooked onto metal1.wav](https://freesound.org/people/kyles/sounds/452576/) | kyles | `chain_shoot` |
| [Dragon: Snarl, Roar + Attack](https://freesound.org/people/Breviceps/sounds/466830/) | Breviceps | `cry_peng`、`dragon` |
| [Dragon: Several roars, growls and snarls](https://freesound.org/people/Breviceps/sounds/479380/) | Breviceps | `cry_leigong`、`cry_peng` |
| [R09-01-Metal Door Slam.wav](https://freesound.org/people/craigsmith/sounds/483191/) | craigsmith | `metal_slam` |
| [R29-04-Crashing Collapse of Wood Building.wav](https://freesound.org/people/craigsmith/sounds/487142/) | craigsmith | `collapse` |
| [Flamethrower](https://freesound.org/people/SamsterBirdies/sounds/490166/) | SamsterBirdies | `fire_breath` |
| [Flamethrower.wav](https://freesound.org/people/sidequesting/sounds/494085/) | sidequesting | `fire_breath` |
| [Dragon Roar](https://freesound.org/people/Mateusz_Chenc/sounds/504747/) | Mateusz_Chenc | `cry_leigong`、`dragon` |
| [Thunder, Close](https://freesound.org/people/Fission9/sounds/505113/) | Fission9 | `thunder`、`thunder_strike` |
| [Sci-Fi Weapon Charging 01.wav](https://freesound.org/people/Tim_Verberne/sounds/514082/) | Tim_Verberne | `laser_charge` |
| [High Quality Monster Screech](https://freesound.org/people/NaturesTemper/sounds/518297/) | NaturesTemper | `cry_shen`、`cry_peng` |
| [Rocket Launch](https://freesound.org/people/Jarusca/sounds/521377/) | Jarusca | `missile` |
| [Fireball, Woosh, Pass, fast](https://freesound.org/people/julianmateo_/sounds/522705/) | julianmateo_ | `fire_breath`、`fire_burst`、`heavy_swing` |
| [Electric Zap Loop](https://freesound.org/people/Resaural/sounds/531421/) | Resaural | `thunder_charge` |
| [Thunderclap](https://freesound.org/people/Fission9/sounds/534023/) | Fission9 | `thunder` |
| [Hit Swing Sword](https://freesound.org/people/CogFireStudios/sounds/547038/) | CogFireStudios | `heavy_swing` |
| [Monster screech](https://freesound.org/people/Khrinx/sounds/565024/) | Khrinx | `cry_shen`、`cry_peng` |
| [Heavy gusts of wind](https://freesound.org/people/SamsterBirdies/sounds/565140/) | SamsterBirdies | `gale`、`suction` |
| [Bricks/Stones/Rocks/Gravel Falling](https://freesound.org/people/iwanPlays/sounds/567249/) | iwanPlays | `explode_m`、`explode_l`、`collapse`、`quake` |
| [Metal Door Slam Heavy Reverb 2](https://freesound.org/people/Sheyvan/sounds/570003/) | Sheyvan | `metal_slam` |
| [Metal Door Slam Heavy Reverb 1](https://freesound.org/people/Sheyvan/sounds/570004/) | Sheyvan | `metal_slam` |
| [Explosion large](https://freesound.org/people/SamsterBirdies/sounds/587886/) | SamsterBirdies | `explode_m`、`explode_boss` |
| [Explosion in a can](https://freesound.org/people/SamsterBirdies/sounds/587887/) | SamsterBirdies | `explode_s` |
| [Huge big explosion](https://freesound.org/people/SamsterBirdies/sounds/591999/) | SamsterBirdies | `explode_l` |
| [Large explosion](https://freesound.org/people/SamsterBirdies/sounds/592000/) | SamsterBirdies | `explode_l`、`explode_boss` |
| [Cannon explosion sound](https://freesound.org/people/SamsterBirdies/sounds/621000/) | SamsterBirdies | `explode_s` |
| [Cannon explosion sound 2](https://freesound.org/people/SamsterBirdies/sounds/621001/) | SamsterBirdies | `cannon`、`explode_m`、`explode_l`、`explode_boss` |
| [Cannon explosion sound 3](https://freesound.org/people/SamsterBirdies/sounds/621002/) | SamsterBirdies | `explode_s`、`explode_l` |
| [Cannon explosion sound 4](https://freesound.org/people/SamsterBirdies/sounds/621003/) | SamsterBirdies | `explode_s`、`explode_m`、`explode_l` |
| [Eagle Sound Effect.mp3](https://freesound.org/people/GreenW03/sounds/635419/) | GreenW03 | `cry_sparrow`、`cry_peng`、`phoenix` |
| [Large energy beam 3](https://freesound.org/people/LPHypeR/sounds/651108/) | LPHypeR | `laser_charge`、`laser_fire` |
| [temple bell 001.wav](https://freesound.org/people/tec_studio/sounds/668646/) | tec_studio | `bell_toll` |
| [Eagle s.mp3](https://freesound.org/people/GrayEpic/sounds/697363/) | GrayEpic | `cry_sparrow`、`phoenix` |
| [Big falling debris (crash)](https://freesound.org/people/xkeril/sounds/703247/) | xkeril | `explode_m`、`explode_l`、`explode_boss`、`collapse`、`quake` |
| [Lightning Thunder Crack](https://freesound.org/people/Infinita08/sounds/729539/) | Infinita08 | `thunder`、`thunder_strike` |
| [HUGE EXPLOSION](https://freesound.org/people/SamsterBirdies/sounds/733120/) | SamsterBirdies | `explode_boss` |
| [Beefy Explosions](https://freesound.org/people/SamsterBirdies/sounds/745549/) | SamsterBirdies | `explode_m`、`explode_l` |
| [Metal Plate Hit 6](https://freesound.org/people/loganzsound/sounds/784157/) | loganzsound | `bell_toll`、`chain_shoot`、`metal_slam` |
| [Weapon Swings - Variations](https://freesound.org/people/SecureSubset/sounds/784302/) | SecureSubset | `heavy_swing` |
| [Wood Collapse](https://freesound.org/people/modusmogulus/sounds/794522/) | modusmogulus | `collapse` |
| [Sea Creature Roar](https://freesound.org/people/Bikkit99/sounds/837799/) | Bikkit99 | `cry_shen`、`cry_kun` |
| [Laser Beam Continuous](https://freesound.org/people/Qvantor/sounds/881254/) | Qvantor | `laser_fire` |
| [Blaster Shot](https://freesound.org/people/Qvantor/sounds/881256/) | Qvantor | `salvo` |
| [Plasma Cannon Blast](https://freesound.org/people/Qvantor/sounds/881259/) | Qvantor | `laser_fire`、`shot_red`、`salvo` |
| [Ion Cannon Blast](https://freesound.org/people/Qvantor/sounds/881260/) | Qvantor | `laser_fire` |
| [Railgun Shot](https://freesound.org/people/Qvantor/sounds/881261/) | Qvantor | `laser_fire` |
| [Weapon Charge Up](https://freesound.org/people/Qvantor/sounds/881263/) | Qvantor | `laser_charge` |
| [Charge Up and Fire](https://freesound.org/people/Qvantor/sounds/881264/) | Qvantor | `laser_charge` |
| [Electric Zap](https://freesound.org/people/Qvantor/sounds/881272/) | Qvantor | `thunder`、`shot_purple` |
| [Electric Shock Buzz](https://freesound.org/people/Qvantor/sounds/881273/) | Qvantor | `shot_purple` |
| [Electric Sparks](https://freesound.org/people/Qvantor/sounds/881276/) | Qvantor | `shot_purple` |
| [Lightning Gun Shot](https://freesound.org/people/Qvantor/sounds/881279/) | Qvantor | `thunder`、`shot_purple`、`thunder_strike` |
| [Jacobs Ladder Climbing Arc](https://freesound.org/people/Qvantor/sounds/881280/) | Qvantor | `thunder_charge` |

## 五字泼墨与纸龙

离火用鼓点和纸刷落字。坎水起手用 `metamorph_dive`，第一、三字用 `water`。震雷第一、三字用 `ricochet`。第五字「敕」跟着小满那声口令落下，约 0.2 秒后神兽才叫：朱雀用 `phoenix`，青龙用 `dragon`，紫微用 `thunder_strike`，都绕过人声对动作声的衰减。四个调用各自计时，避免普通战斗音效抢掉落笔的节拍。

以下 19 段是五字泼墨和纸龙的初版剪辑，沿用下方两张来源表中的 CC0 录音。右栏给出取材的成品组，可据此查到原作者、原录音和许可。新版沿用这些剪辑，重剪的片段见下一节。

| 成品组 | 动作和声音 | 所用录音组 |
| --- | --- | --- |
| `mantra_start` | 起笔时鼓、纸和木片同时轻响 | `plank`、`warning`、`brush_start`、`metamorph_wings`、`hit` |
| `mantra_hit` 第 1 至 4 字 | 纸面短刷与衣袖掠风交替，第三、四字相隔约 140 毫秒 | `brush_start`、`brush_release`、`brush_loop`、`shot_red`、`shot_purple`、`graze`、`hit` |
| `mantra_hit` 第 5 字 | 框鼓与木板重落，补一声金属余响 | `plank`、`seal`、`hit_armor`、`explode_s`、`menu_back` |
| `mantra_finale` | 末字收印后掠风，淡入筝扫弦 | `extend`、`rush`、`bullet_time`、`seal` |
| `bomb_red` | 两次扑翼后羽梢擦过 | `metamorph_wings`、`shot_red`、`shot_purple`、`bullet_time`、`brush_loop`、`seal` |
| `bomb_blue` | 入水、卷浪与水滴 | `metamorph_dive`、`water`、`metamorph_wings`、`ending_oars`、`shot_blue` |
| `bomb_purple` | 金石先响，雷声两次错开 | `explode_l`、`ricochet`、`laser_fire`、`explode_boss`、`hit_armor`、`slash` |
| `paper_wind` | 掀起长卷时纸与布迎风翻动 | `shot_purple`、`laser_charge`、`metamorph_wings`、`bullet_time`、`menu_back`、`brush_release`、`shot_red` |
| `paper_open` | 纸鳞依次展开，约 440 毫秒后木扣卡紧。两段轮换 | `shot_purple`、`menu_move`、`menu_back`、`lamp`、`brush_start`、`shot_red`、`seal`、`hit`、`plank`、`hit_armor` |
| `paper_grab`、`paper_stamp` | 落爪接短刮擦，大印落下保留框鼓余振 | `explode_s`、`warning`、`hit_armor`、`plank`、`hit`、`brush_start`、`explode_m`、`shot_purple`、`menu_back`、`seal` |
| `paper_hook` | 挂钩入木，链节收紧 | `plank`、`hit_armor`、`slash`、`water`、`item`、`ricochet` |
| `paper_cut_1` | 断链时一声金响 | `graze`、`slash`、`hit_armor`、`item`、`ricochet`、`counter_success` |
| `paper_cut_2` | 划掉名签时的撕纸与木击 | `graze`、`menu_back`、`brush_release`、`shot_purple`、`hit`、`plank`、`lamp`、`brush_start` |
| `paper_burn` | 以纸面摩擦、拍翼与碎纸声表现逐节烧尽，末尾交给小龙的扫弦 | `shot_purple`、`brush_release`、`metamorph_wings`、`brush_loop`、`explode_boss`、`menu_back`、`laser_charge`、`menu_move`、`brush_start`、`shot_red`、`graze` |

### 破卷与归袖

用 `node tools/paper-foley.mjs` 可以从游戏中已有的实录重新剪出下面四段。传入目录可把试剪单独保存。各层的取材、切点、频段、速度和电平在[剪辑脚本](../../tools/paper-foley.mjs)中。

| 录音 | 画面上的起点和声音 |
| --- | --- |
| `paper_roar` | 卷面开裂先响撕纸。龙首露出时接入低吼、实录鼓点和布片掠风。 |
| `paper_fold` | 一段击破时篾架松开，纸片、木扣与印章声从击破处响起。 |
| `paper_stream` | 第一对焰心出膛。水浪、布匹和火凤扑翼错开起音，留出截焰的撕纸声。 |
| `paper_gift` | 纸身烧到额印时，翻纸和扫弦带出替身。归袖时单独触发 `decoy`，后续首领战挡击仍用同一声。 |

### 巡检与查封令的配乐

点睛到破卷的 1.48 秒对齐德沃夏克末乐章里定音鼓和铜管齐入的一拍。巡检用这段 66.34 秒的《破卷》，第二段钩船用《锁江》，弦乐三连音一路追着跑；第三段甩柱用《折山》，铜管主题一层层往上顶。两首都从同一次演奏里剪，提速 6%、音高不变，各走两遍，第二遍锣鼓更密，接口落在拍上由锣盖住。查封时先锣后琴，给落印和笔锋腾出声场。末段《逆鳞》用同一交响曲的另一段。

一段打破时旧曲 0.38 秒内收住，`paper_turn` 的鼓越滚越密，1.2 秒后一锣砸下，新一段从第一拍进来；这 1.2 秒就是换段的停顿，改停顿要一起改。打到时间到才换段的，两曲照常交叠。珠子掉出来时放 `paper_chase`，京剧锣鼓急急风催着两边去抢。下一首在上一段开打时就先下载。分段演武从对应段起乐，回到晓山时接着原先的乐句演奏。

[配乐剪辑](../../tools/paper-score.py)只用实录，依赖 NumPy、SciPy 和 SoundFile。可在游戏目录运行以下命令试剪，不改动安装包。《查封令》要用旧的琴箫标题曲，先从提交 `24d4800` 取出 `public/audio/music/title.ogg`。把[署名页](../../public/audio/credits.html)《破卷》所列 Musopen 原录音存成 `allegro.ogg`，xserra 的 NACTA-3 录音解码成 `opera.wav`。命令末尾可以只写要剪的段名：`scroll`、`edict`、`hook`、`pillar`、`turn`、`chase`；提速用到 ffmpeg 的 rubberband。将文末乐器表中的 `BDrumNew_hit_v7_rr1_Sum.wav`、`HDrumL_Hit_v3_rr1_Sum.wav` 和 `gong_f.wav` 放在同一目录。

```bash
python3 tools/paper-score.py /tmp/recordings /tmp/instruments public/audio/music /tmp/inksky-score
for name in paper edict; do
  ffmpeg -i "/tmp/inksky-score/$name.wav" -c:a libvorbis -q:a 5 -metadata album=墨空 "/tmp/inksky-score/$name.ogg"
done
```

## 伙伴、救援和三幕收笔

下表前 12 段为新增拟音，后 6 段为重剪。右栏均指本目录在 `4413b45` 的版本，同名表示保留原声中的部分动作。剪辑时分离近处的起音和远处的余响，各层独立调整频段，在 28、47、83、126 毫秒处混入同一片段的少量反射声。反射声已混入文件，播放时不用额外的混响器。

| 成品 | 动作和声音 | 所用录音组 |
| --- | --- | --- |
| `bridge_break` | 吞桥兽双爪砸断旧桥，梁木裂开，碎木坠落 | `paper_grab`、`plank`、`explode_s`、`hit`、`explode_m`、`paper_cut` |
| `guard` | 回墨护身接住来弹，袖风里两道金属声相扣 | `graze`、`hit_armor`、`seal`、`paper_open`、`ricochet` |
| `counter` | 回身时笔锋逆扫，另留清脆的金响给反击成功 | `bullet_time`、`brush_loop`、`laser_charge`、`item` |
| `assist` | 伙伴合击时双翼掠过，扣甲后带一声扫弦 | `metamorph_wings`、`graze`、`paper_open`、`hit_armor`、`rush`、`safe` |
| `decoy` | 纸替身挡击时纸鳞翻开，碎纸从落印处飞散 | `paper_open`、`graze`、`hit_armor`、`paper_wind`、`paper_cut`、`seal`、`shot_purple`、`menu_move`、`shot_red` |
| `cloud_tow` | 云梭拖桩，两次绷紧钩扣后带起水花 | `plank`、`hit_armor`、`paper_hook`、`item`、`paper_cut`、`ricochet`、`water` |
| `paper_swift` | 纸龙掷印前撕卷，撕纸后约 160 毫秒响铃 | `paper_cut`、`paper_open`、`shot_red`、`counter_success`、`safe`、`ricochet`、`graze`、`menu_move` |
| `boat_free` | 船工脱险，木船离岸，两次短促划桨 | `plank`、`hit`、`ending_oars`、`festival`、`safe`、`water` |
| `light_street` | 引雷点亮一街，灯纸轻抖，筝弦与铃声依次上扬 | `lamp`、`festival`、`safe`、`medal` |
| `join_wings` | 第一幕接回双翼，金属关节依次咬合，翅膀张开 | `paper_hook`、`hit_armor`、`plank`、`slash`、`seal`、`metamorph_wings`、`safe`、`graze`、`paper_wind` |
| `return_names` | 第二幕划破封条，筝声从水面升起，一桨送还姓名 | `brush_release`、`paper_open`、`paper_cut`、`seal`、`water`、`extend`、`safe`、`ending_oars` |
| `bind_sky` | 第三幕落印，锣声压住远雷，羽翼渐远 | `paper_wind`、`seal`、`warning`、`metamorph_wings`、`explode_boss`、`festival`、`safe` |
| `menu_back` | 退回菜单，纸页拂过木面，带半声低弦 | `menu_move`、`menu_back`、`brush_loop`、`menu_ok` |
| `mantra_start` | 起笔，纸面摩擦从鼓锣声中浮出 | `mantra_start`、`paper_open`、`warning`、`brush_loop`、`bullet_time` |
| `mantra_hit_5` | 第五字落定，收短木击，放出金属余韵 | `mantra_hit`、`plank`、`seal`、`safe`、`shot_red` |
| `bomb_red` | 火凤两次振翅，羽尖带起火纸声 | `metamorph_wings`、`paper_wind`、`bomb_red`、`shot_red`、`seal`、`brush_loop`、`paper_burn`、`bullet_time`、`graze` |
| `bomb_blue` | 水龙翻身，近处水花退成桨波 | `ending_oars`、`water`、`bomb_blue`、`seal`、`metamorph_dive`、`shot_blue` |
| `bomb_purple` | 雷阵先响金石，雷声由近及远滚开 | `paper_cut`、`hit_armor`、`bomb_purple`、`seal`、`explode_l`、`ricochet`、`warning`、`explode_boss` |

断桥掉木入水复用 `water_1`，单独计时。三幕收笔和普通落印共享计时，避免一笔敲两次锣。撕卷与救船时，泛用的挥击和收笔声给动作结果让位。

## 连射、击破与纸龙动作

本轮重剪 37 段。下表的录音组均取自 `769c6cc`，同名表示保留原动作的一部分。可沿用前文的取材表追溯到下方两组 CC0 录音。未增加新的外部声源。表中延时已剪入录音。

| 成品 | 动作和声音 | 所用录音组 |
| --- | --- | --- |
| `shot_red` 四段 | 筝弦拨响后迅速回落，带出羽片弹开的风声。每段 145 毫秒，第一、三段重，第二、四段轻 | `shot_red`、`shot_purple`、`hit`、`graze`、`menu_ok`、`plank` |
| `shot_blue` 四段 | 泼水后接入水声，每段 428 毫秒，前后两段水流交叠 | `shot_blue`、`water`、`ricochet`、`metamorph_dive` |
| `shot_purple` 四段 | 木裂和链扣错开数十毫秒，碎纸接出电弧的噼啪声 | `shot_purple`、`hit`、`paper_cut`、`laser_fire`、`paper_hook`、`paper_burn`、`bridge_break`、`hit_armor`、`explode_s` |
| `hit` 四段 | 提前木石撞击的起音，保留轻微碎裂声 | `hit`、`explode_s`、`plank`、`paper_cut_2` |
| `hit_armor` 四段 | 短击擦过甲片，带链节余响 | `hit_armor`、`hit`、`slash`、`paper_hook` |
| `explode_s`、`explode_m`、`explode_l`、`explode_boss` 共十一段 | 木石先崩裂，近雷随后滚开。小型和中型分别从 167 和 241 毫秒起分次落下碎屑，录音中混入 28 至 225 毫秒的衰减反射声 | `explode_s`、`explode_m`、`explode_l`、`explode_boss`、`bridge_break`、`hit`、`laser_fire`、`plank`、`paper_hook`、`paper_burn` |
| `paper_cut_2` | 露金或划签时，撕纸中带一声短促的金响 | `paper_cut_2`、`hit`、`paper_swift`、`paper_open` |
| `paper_wind` | 风里先有纸响，随后露出一声兽吼 | `paper_wind`、`paper_open`、`roar`、`paper_cut_2` |
| `paper_open` 两段 | 纸鳞分三次翻开，最后链扣合拢 | `paper_open`、`paper_cut_2`、`shot_purple`、`hit_armor`、`paper_hook` |
| `paper_grab` | 链节刮过，落爪后约 90 毫秒接一声短吼 | `paper_grab`、`hit_armor`、`paper_hook`、`roar` |
| `paper_stamp` | 框鼓落印，衬以木裂、纸响和锣的尾音 | `paper_stamp`、`bridge_break`、`seal`、`paper_cut_2` |

红羽随齐射发声，水束和雷弧约每两次脉冲接续一段。普通命中、擦甲和撕开弱点分别至少间隔 170、260 和 650 毫秒，连续命中不必松手才会再响。间隔由各类声音独立控制，密集爆裂的尾音不会占掉下一发。落爪时短暂压低战场声，给链扣和短吼留出位置。

## 听声辨招

以下 13 组 27 段继续用下表的 CC0 录音。文件名对应 [声音表](../../src/audio/materials.ts)。表中短名指 `a99820a` 的已有录音。乐器直接从下方列出的 Versilian 原录音裁切。

| 动作 | 成品 | 取材和同步 |
| --- | --- | --- |
| 水束、雷弧命中 | `hit_blue`、`hit_purple` 各四份 | 水束用音条、水花、入水和反弹，雷弧用铁砧、纸裂、金属碰撞和延后约 55 毫秒的小爆裂。保留原来击木的短头。 |
| 敌方齐射、机关破碎 | `salvo`、`fracture` 各两份 | 木击、衣袖与扑翼。断件时另有断桥、中爆裂、对钹、铁砧和链节。轻、重齐射和断件独立计时。 |
| 铜雀开翼炮 | `bronze` 两份 | 链扣、撞甲、铁砧和对钹接在第一根飞羽，后两根共用这段挥翼和掠风声。 |
| 宝塔落檐、蜃开瓣 | `hinge`、`pearl` 各两份 | 一侧木锁扣下有木板、链、手铃和水声，实珠出手用音条、手铃与水花。开瓣时打断便没有这一响。 |
| 雷公落锤、鼓震 | `thunder_drum` 两份 | 框鼓、大鼓和绳索调音小鼓同拍，约 70 毫秒后引出雷阵、锣和大破的滚雷尾音。 |
| 鲲拍鳍、蜃掀浪、真鲤回身 | `surf` 两份 | 木击接入水声与两道水花。照水鲤的紫影接实珠的铃音。 |
| 鲲吞天 | `jaws` 一份 | 兽吼叠倒放的水浪和扑翼，锁定后以断桥、木板、撞甲与落水收口。挣脱反噬的结果音随后接手。 |
| 醒狮扑咬 | `lion` 两份 | 绳索调音小鼓、框鼓与对钹起跳，叠鸟翼和翻纸，手铃、第二声鼓和锣延后。圈住狮头会取消这一扑。 |
| 鹏掠空、金乌抛羽 | `wingbeat` 两份 | 鸟翼、擦弹衣袖、开纸与撞甲。两翼齐拍合一声，单翼掠空跟出手侧左右移动。金乌三排青羽逐拍出声，中拍收轻。 |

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
