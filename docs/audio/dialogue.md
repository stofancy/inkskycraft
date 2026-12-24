# 喊话与语气声

剧情只留很短的字幕，字幕出来时说话的人哼一声；咬字清楚的话留给放大招和首领登场、换段、落败。全部 84 段[配音](../../public/audio/voice/)可以在设置里单独关闭，关掉后字幕、横幅、音效和配乐照常。

## 什么时候出声

| 场合 | 声音 | 画面 |
| --- | --- | --- |
| 小满泼墨 | 先喊全名「朱雀，离火！敕！」，下一次只喊「离火！」，轮着来 | 原有的大招横幅 |
| 小满重炮、决死 | 「南明离火！」「诛仙剑阵！」「五雷正法！」「还没完！」 | 原有的招式名 |
| 首领登场、大招、换段、落败 | 台词都在 [`shouts.ts`](../../src/stages/shouts.ts) | 战场上方一笔墨，大字砸下来，一两秒收走 |
| 小满五招、伙伴支援 | 一两个字的口令，和「嘿！」轮换 | 无 |
| 普通字幕 | 说话的人哼一声：句末是问号用疑问声，叹号用喊声，其余用应声 | 通讯栏 |

同一时刻只有一个人说话：小满的大招压过首领，首领压过口令，语气声谁也不压。同一个首领的同一句喊话隔 24 秒才会再喊；同一个人的语气声至少隔 7 秒，所以连着几句字幕也不会一直哼。

首领大多是被锁着、被令牌逼着打的，喊话要对得上人。台词要一口气喊得完，停顿就是气势。

## 音色

都用 MiniMax Speech 2.8 HD 的普通话系统音色，没有克隆任何真人或别家角色。

| 角色 | 音色 | 语速、音高、情绪 |
| --- | --- | --- |
| 小满 | Crisp_Girl | 1.05、+1、angry |
| 赤燕 | Stubborn_Friend | 1.1、0、angry |
| 老盾 | Humorous_Elder | 1.05、-3、angry |
| 墨鸢 | Wise_Women，「啊！」用 News_Anchor | 1.05、0、calm |
| 算盘 | Cute_Spirit | 1.1、+1、happy |
| 掌门 | Reliable_Executive | 0.95、-1、calm |
| 工头 | Southern_Young_Man | 1.1、-2、happy |
| 纸龙 | Male_Announcer | 0.95、-4、angry |
| 铜雀 | Wise_Women | 0.95、+2、angry |
| 锁名塔 | Reliable_Executive | 0.88、-6、angry |
| 蜃 | Mature_Woman | 0.8、-3、sad |
| 雷公 | Unrestrained_Young_Man，「雷，来！」用 Reliable_Executive | 1、-4、angry |
| 鲲 | Humorous_Elder | 0.85、-6、sad |
| 鹏 | Lyrical_Voice | 0.9、-6、angry |
| 衡天 | News_Anchor | 0.9、-3、calm |

句中停顿写 `<#0.35#>`。系统音色名前面都有 `Chinese (Mandarin)_`。

## 换一句

1. `mmx speech synthesize` 出 44.1 kHz 的 WAV，文件名写成「编号__说明.wav」。
2. `python3 tools/voice-cut.py 原声目录 输出目录` 掐头去尾、统一响度，首领按各自的身子加低声和回声。原声音高低于 -6 再叠低声，字就听不清了。
3. 用 `mmx speech transcribe` 听写一遍，确认字没有念糊，再用 `npm run audition` 让人挑。
4. 选定的放进 `public/audio/voice/`。新增的话在 `shouts.ts` 加一行就会登记，小满和伙伴的在 [`materials.ts`](../../src/audio/materials.ts) 的 `VOICE_EVENTS`。
