# 音效与环境声来源

[成品目录](../../public/audio/sfx/organic/)里共 147 组、233 个 Ogg Vorbis 文件，44.1 kHz。出招音是单声道，左右位置由游戏给；`amb_*` 是立体声循环。除 `paper_wake`、`paper_chase` 外全部由 OpenAI Sound 看着游戏画面生成，2026-12-24、25 分三批换完。配乐另见[游戏署名页](../../public/audio/credits.html)。

换掉的旧音效由 Freesound 与 Versilian Studios 的 CC0 录音剪成，取材表和许可核对记录保存在提交 `28ffde5` 的本文件里。

## 看着画面做声音

1. 用 `tools/film.mjs` 录一段无声实战，同时记下每个声音触发的时刻：

   ```bash
   node tools/film.mjs SERPENT:3 输出目录 --from=1 --video=24 --heard=输出目录
   ```

2. 把画面和时刻表交给 Codex 的 Sound：先看是谁在动、什么材质、多大，再生成素材，剪成单条，贴回画面听一遍，改一轮。
3. 用 `python3 tools/sound-set.py 素材目录 public/audio/sfx/organic` 编码。响度按组对齐旧录音，起音太尖时宁可轻一点，不压扁。
4. 用 `tools/render-mix.mjs` 把记下的事件渲染成整场混音，核对每一声起点和画面。

带音高的声音（筝、排铃）要量音高，偏差超过 15 音分就不用。乐音和锣鼓另请 Codex 在不知道新旧的情况下听一遍，像合成器的退回。配乐不用它写：试过灯河整首和三段小样，乐器音色不对、有跑调。

## 对拍

起音都在触发后 20 毫秒内。下面几条的重点落在固定时刻，重做时要保持，改长了要一起改 [`sfx.ts`](../../src/audio/sfx.ts)。

| 声音 | 画面 | 落点 |
| --- | --- | --- |
| `paper_wake` | 点上纸龙眼睛后，声音收住，只剩两声心跳 | 0.62 秒、1.12 秒各一声，第二声是龙吼 |
| `paper_turn2`、`paper_turn3`、`paper_turn4` | 纸龙三次换段的过门，旧曲收住，下一曲第一拍进来 | 0 秒重击，1.200 秒全奏 |
| `paper_calm` | 红绳断了，纸龙停下来认人 | 0 秒收住急战曲 |
| `leigong_turn*`、`tongque_turn*`、`ta_turn*` | 雷公、铜雀、锁名塔三次换段的过门，旧曲收住，下一曲第一拍进来 | 0 秒重击，1.300 秒全奏 |
| `shen_turn*`、`kun_turn*` | 蜃、鲲三次换段的过门。鲲的第二击就是钉子拔出来那一下 | 0 秒重击，1.200 秒全奏 |
| `leigong_calm` | 雷公胸口的鼓裂开、炸开，名签飞出来 | 0 秒收住急战曲，1.1 秒最亮 |
| `tongque_calm` | 铜锁熔断，铜雀自己推开大门 | 0 秒收住急战曲，约 0.9 秒转亮 |
| `ta_calm` | 塔身一层层化成灯火 | 0 秒收住急战曲，约 1.1 秒起转暖 |
| `shen_calm` | 蜃护着船盘成一圈，灯一盏盏亮 | 0 秒收住急战曲，约 7 秒最开阔 |
| `kun_calm` | 最后一颗钉拔出，鱼身化成大鹏 | 7.7 秒振翅，10.15 秒令钉落下 |
| `suction`、`thunder_charge` | 吞吸、聚电到出手 | 1.00 秒最强，随即断开。`SWELL` 记着这个数 |
| `laser_charge` | 光束蓄势 | 0.82 秒最强，同上 |
| `warning` | 强敌来袭 | 开头急鼓，随后落锣 |
| `mantra_start` | 起笔，只放前 0.19 秒 | 开头就是鼓 |
| `metamorph_dive` | 鹏俯冲；青龙大招借前 0.32 秒当浪头 | 0.27 秒最急 |
| `paper_open` | 爪、口张开 | 0.44 秒铜扣卡紧 |
| `paper_burn` | 纸龙从尾烧到头，每节隔 0.18 秒 | 2.2 秒烧到龙头 |
| `paper_gift` | 灰里飘出小纸龙，代码提前 0.45 秒放 | 0.45 秒风铃 |
| `bomb_purple` | 紫微天雷 | 开头一雷，0.6 秒第二道更重 |
| `explode_boss` | 首领炸毁 | 开头一爆，0.8 秒第二爆 |
| `safe` 三条 | 桥工依次上岸 | 60 毫秒后筝响，D5、E5、A4 |

一直在响的主炮、敌弹、擦弹、奖牌做短做轻，首领出招做重。节流间隔、音量和让位写在 [`sfx.ts`](../../src/audio/sfx.ts)。三幕收笔和普通落印共享计时，避免一笔敲两次；撕卷与救船时，泛用的挥击和收笔声给动作结果让位。

## 环境声

跟着配乐切换，对应关系是 [`materials.ts`](../../src/audio/materials.ts) 的 `AMBIENCE`。喊话时和战斗声一起让开，暂停时收住。

| 循环 | 地方 | 用在 |
| --- | --- | --- |
| `amb_mountain` | 清晨高山，松风、溪水、几声鸟 | 标题、第一幕、纸龙 |
| `amb_bridge` | 谷风里的断桥，粗绳和木板受力 | 断桥救人 |
| `amb_court` | 铜雀关的石板院子，门缝风、檐下铜片 | 铜雀 |
| `amb_river` | 雨中灯河 | 第二幕、尾声 |
| `amb_tower` | 雨夜高塔，雨打瓦檐，铁链绞动 | 锁名塔 |
| `amb_lantern` | 夜里灯会，远处人群、水拍船帮、灯纸轻抖 | 百灯竞渡 |
| `amb_sea` | 夜海涌浪，浪打礁石 | 蜃 |
| `amb_cloud` | 高空云海，阵风、很远的闷雷 | 第三幕路上 |
| `amb_storm` | 雷暴云中，紧风、雨、滚雷 | 雷公 |
| `amb_abyss` | 云海底下有巨物在游，长铁链偶尔嗡响 | 鲲 |
| `amb_heights` | 天门之上，稀薄长风 | 鹏 |

过关和失利的曲子不垫环境声，留给音乐。

## 真实录音

`paper_chase`（抢龙珠时的京剧急急风）随纸龙战定稿，保留真实录音：xserra 的 NACTA-3（CC BY 4.0，见署名页），叠 Versilian 的大鼓、框鼓（CC0 1.0），由 `tools/paper-score.py` 的 `chase` 剪出。

`warning`、`bell_toll` 原先也是真实录音，2026-12-25 换成看画面生成的版本，旧文件和来源记录在提交 `b315e9e`。

## 生成的配乐

- 标题曲《墨空》由 Google Lyria 4 生成（2026-12-24），管弦乐团加二胡、琵琶，约 84 BPM，带 SynthID 水印。取自一次生成的五分钟组曲第一段，119 秒，有完整的开头和收尾，放完停一口气再从头来。
- 雷公、铜雀、锁名塔、蜃、鲲各有四段循环、三个过门和一个收尾，由 OpenAI Sound 看着整场战斗的无声录像生成（2026-12-25），写法见[配乐总需求](music.md)。每个首领自己一个主题，每段文件从第一拍起、速度恒定。雷公的落雷和抡锤按曲子对拍，换曲子要重量速度。换段的接法在 [`boss-score.ts`](../../src/stages/boss-score.ts)，改停顿要连过门一起改。
- 关卡曲《晓山返笔》（126）《吞桥兽》（134）《晓山护航》（134）《云垣断律》（132）《天门航道》（138）和小曲《归舟》《失约》同一天由 OpenAI Sound 生成。第一幕打完纸龙换《晓山护航》，第三幕打赢雷公换《天门航道》。
- 大鹏三段《鹏展巨翼》《鹏翼遮日》《鹏断律》由 Google Lyria 4 生成（2026-12-24），带 SynthID 水印：小提琴与圆号齐奏主题，二胡应答，电吉他、贝斯和架子鼓在底下推，162 BPM。按[音乐需求单](briefs/peng.md)生成，`tools/peng-score.py` 按小节切成三段循环，每段第一拍叠 VCSL 的大鼓、堂鼓、锣和镲（CC0），不加混响。
- 《百灯竞渡》由 Google Lyria 4 生成（2026-12-24），带 SynthID 水印：小提琴与二胡齐奏，圆号接旋律，160 BPM，每阵灯正好三小节，90 秒收尾，放完不循环。按[音乐需求单](briefs/race.md)生成，`tools/score-mix.py` 拉开左右、挖浑浊段，不加混响。
- 尾声《山河旧约》由 Google Lyria 4 生成（2026-12-24），管弦乐团加二胡、笛子、古琴和无词吟唱，带 SynthID 水印，提速 6%，约 93 BPM，160 秒。
- 灯河配乐《灯河还名》由 Google Lyria 4 生成（2026-12-24），民乐编制，130 BPM，带 SynthID 水印。成品按小节线剪成 96 小节、177 秒的循环：第一遍用开头的主题，第二遍用后段情绪更高的再现。

## 纸龙战的配乐

点睛前循环《画中沉睡》，每 2 秒一次心跳，不点眼睛就一直响。它和转场音 `paper_wake` 都用 [`tools/dragon-sleep.py`](../../tools/dragon-sleep.py) 从一首 Google Lyria 4 生成曲的开头剪出，2026-12-25 制作人选定，带 SynthID 水印。眼睛一点上，配乐收住，只留两声心跳，1.46 秒《破卷》从全奏直接砸进来，落在龙冲出画卷那一刻，要改动画时间得一起改。

战斗四段《破卷》《锁江》《折山》《逆鳞》、三次换段的过门和收尾由 OpenAI Sound 看着整场战斗的无声录像生成（2026-12-25），共用一个龙主题。四段约 144、150、156、164 拍，各 62 到 69 秒，前三段 D 小调，第四段升到 E 小调。查封时先锣后琴，给落印和笔锋腾出声场。

一段打破时旧曲 0.38 秒内收住，对应的过门同时响起，1.2 秒那一记全奏正好是新一段的第一拍；这 1.2 秒就是换段的停顿，改停顿要一起改。打到时间到才换段的，两曲照常交叠。珠子掉出来时放 `paper_chase`，京剧锣鼓急急风催着两边去抢。下一首在上一段开打时就先下载。分段演武从对应段起乐，回到晓山时接着原先的乐句演奏。

抢龙珠的锣鼓由[配乐剪辑](../../tools/paper-score.py)的 `chase` 用实录剪成。它也能剪出《查封令》和战斗四段的上一版（德沃夏克《第九交响曲》末乐章，成品在提交 `d815cb8`），重跑这几段会盖掉现在的曲子。脚本依赖 NumPy、SciPy 和 SoundFile。可在游戏目录运行以下命令试剪，不改动安装包。《查封令》要用旧的琴箫标题曲，先从提交 `24d4800` 取出 `public/audio/music/title.ogg`。把[署名页](../../public/audio/credits.html)《破卷》所列 Musopen 原录音存成 `allegro.ogg`，xserra 的 NACTA-3 录音解码成 `opera.wav`。命令末尾可以只写要剪的段名：`scroll`、`edict`、`hook`、`pillar`、`turn`、`chase`；提速用到 ffmpeg 的 rubberband。将 `BDrumNew_hit_v7_rr1_Sum.wav`、`HDrumL_Hit_v3_rr1_Sum.wav` 和 `gong_f.wav`（见文末 Versilian 录音库）放在同一目录。

```bash
python3 tools/paper-score.py /tmp/recordings /tmp/instruments public/audio/music /tmp/inksky-score
for name in paper edict; do
  ffmpeg -i "/tmp/inksky-score/$name.wav" -c:a libvorbis -q:a 5 -metadata album=墨空 "/tmp/inksky-score/$name.ogg"
done
```
