# 画卷纸龙

![破卷后的第一眼](../showcase/ink-bridge/dragon-scroll.jpg)

纸龙守在晓山的断桥上。额头盖着掌门的印，身上画着它守的山河。出场时它在画里睡着，眼睛是空的，由玩家亲手点上，整条龙就把这张画撞开。它肚里养着一团火，火走到嘴边就烧遍整条江；半路打爆，龙身会破一个露出篾骨的洞，火凝成龙珠掉出来，两边一起抢。最后它认出小满，把珠子给她，纸皮沿尾尖烧尽，留下一尾能替人挡命的小龙。

## 在游戏中看

- 从标题「演武」进入第一幕的纸龙，或给本地网址加 `?paper=1`。四段分别看点睛和争珠、夺船和回身、盘峰、失控。
- [脊柱](../../src/stages/paper-spine.ts)约束转弯半径，[纸面](../../src/art/dragon-skin.ts)沿着它扎出弧形横截面。破口用同一个坐标系露出竹圈、纵篾和纸背。[龙首](../../src/art/dragon-crown.ts)用三个方向的原画校准眉眼和角根，分区投影到起伏的网格。下颌沿铰链转动，长须、流苏会落后于急转。
- [纸面与山峡](../../src/gl/painted-gorge.ts)随战斗时钟变化。龙首破卷、扑击、涌火和回到朱雀身边都由游戏实时绘制。玩家移动和运笔改变落点、火流与反击动作。音效的原始素材与剪辑见[拟音记录](../audio/foley.md)。
- 效果看[实战](../boss-direction.md)。缩小画面也应能分出爪子、龙须和红绳。回身时内弯留空，背鳍压下，身前和身后的纸面须分出远近。

## 原画记录

以下原画由 OpenAI 图像生成工具为本项目生成。保留原始提示词以便继续设计。游戏使用透明底分件或整幅材质，转换为 WebP，通讯小像使用 PNG。[分件表](../../src/art/sprites_paper.ts)同时登记了素材所在位置和关节挂点。「得意」和「着急」使用[侧面](../../public/art/portraits/zhilong/smug.png)和[正面](../../public/art/portraits/zhilong/alarmed.png)的小图。

## 龙首侧面

[bosses/ch1/long-scroll/crown.webp](../../public/art/bosses/ch1/long-scroll/crown.webp)　长吻、龙须的起点、额印和远侧眼眶的位置是换角度的基准。

```text
Transparent background. Single isolated premium cinematic video-game cutout asset, a very distinctive GUARDIAN CHINESE LOONG DRAGON'S HEAD from a magical handmade Chinese paper effigy, legendary spirit in a black ink landscape scroll brought to life, 纸扎神龙, 中国龙. ONE head only from temple to snout with no neck, no body. Paint a genuine real-world master artisan's spectacular translucent paper sculpture with cinematic hand-painted finish. Full three-quarter profile angled down and left: tip of snout at lower LEFT, antlers pointing to upper RIGHT, axis diagonal 35 degrees below horizontal, eye and nostril visible in profile, cheek turned toward the viewer. Resolute furious ancient gaze, not a mask. Broad elaborate upturned scaly dragon nose with two curled gold nostril scrolls, very long rectangular jade-ivory dragon muzzle, swept expressive white flame eyebrows over round blazing amber eye with ink-black pupil, fierce open vermilion mouth, clear sweeping upper and lower jaws, fine ivory fangs, traditional curled beard. Two elegant branching, long swept-back stag antlers in aged gold and deep ink. Mane streams back in layered LONG slashed narrow flame-shaped paper vanes dyed near-black indigo teal on one side, old ivory on the other, punctuated by two long vermilion paper streamers. A few elegant slim gold moustaches describe an organic arc. The material is very visibly hand-built mulberry paper, graded paper folds, faint thin internal bamboo rib shadows backlit by honey light, ink wash mountain paintings, torn edges, vermilion cinnabar seal motif on the brow, sparse fine gold leaf piping. Art direction: majestic graphic silhouette, calligraphic gesture, ink-black edges, glowing translucent antique ivory midsections, teal and vermilion as accents. Stunning dimensionality with raking gold light on the tips and deep-cool blue-green occlusion shadows BETWEEN the physical paper layers. Large shapes designed to read at thumbnail scale. Full object including beard and horn tips contained with 5% clear padding on all sides. No scenery, no text, no visible background, no cast shadow outside the object, no floating effects or embers. NOT canine, NOT a wolf, no pointed ears, NO dark dog nose, NO triangular muzzle, no feathers or wings, no robot, no ornate metal armor, no flat logo, no kids' cartoon. One masterpiece. Square composition.
```

## 龙首正面

[bosses/ch1/long-scroll/front.webp](../../public/art/bosses/ch1/long-scroll/front.webp)　用侧面的角色作参照。目光朝下，给扑爪和吐息保留张颌余量。对白的「着急」也取这张脸。

```text
Use the provided dragon head as the precise character and materials reference. An alternate single view for a game character turnaround. Rotate the camera to show EXACTLY that same dragon charging the viewer almost STRAIGHT ON from just above, in foreshortened perspective, snout lowered towards the bottom of the image, eyes both blazing and looking straight towards us. Full expression of wrath. The dragon is roaring, wide WIDE OPEN crimson and ember amber cavernous jaws with gold-edged curling dragon lips, pitched forward, long curved ivory fangs, raised crested nostrils like gold scrolls, hanging goatee made from paper points. Keep the fierce yet regal expressive adult Chinese LOONG. Match the same branching antlers, golden flame-shaped brows, red seal painted on forehead, Chinese ink painted mountain landscape across the long broad arched snout. Swept mane of elegant slashed paper tongues in deep blue-green ink, ivory and a few vermilion folds curling and trailing upward behind the head. A very few thin gold whiskers. Light shines FROM within the translucent mulberry paper, see the bamboo armature. Even in front view the nose is an upturned gold scroll-ended broad dragon nose, NO black nose pad, NO dog or wolf face, no ears, no fur, no mechanical plating. Graphic negative space, cinematic real foreground presence, stark shadow. Head only, no body. One standalone masterpiece isolated on TRANSPARENT alpha background. No shadow on the backdrop or glowing mist or fire outside the silhouette. Frame contains antlers, mane, both whiskers and whole chin with a small transparent margin. No text. Square composition.
```

## 俯看龙首

[bosses/ch1/long-scroll/nape.webp](../../public/art/bosses/ch1/long-scroll/nape.webp)　转身远去时露出脑后和角根，须尾继续沿原方向甩动。

```text
Create ONE additional angle for a 3D puppet turntable texture of this exact Chinese paper dragon HEAD. Make a true overhead dorsal TOP VIEW, an orthographic camera looking straight DOWN onto the TOP of the head, as on a map. See the TOP SURFACES of its long ivory paper snout, forehead, mane, pointed branching antlers sweeping back. The face is looking AWAY from the camera, towards the BOTTOM edge of the image. Only the top of the head is visible. Do not show any part of the throat, inside of mouth, or lower jaw. No open mouth! Clearly a TOP VIEW of a long Chinese loong dragon's elegant narrow head gliding below the viewer. Nose points STRAIGHT DOWN to the bottom center of the square, antlers back/up towards top left and top right, the layered flame-shaped papers flare backwards, at the TOP of the square. Match the supplied dragon exactly: same golden curled nostrils at tip of very long narrow snout, same small vermilion square ink seal and mountains painted on ivory paper forehead, angled flame eyebrows, same layered mane of swept back ink teal, ivory and scarlet paper vanes, branching slim gold antlers extending back, two golden moustaches. Narrow and beautifully tapered, symmetrical but with an organic wind-flicked mane, everything clearly made of paper. Match style, restrained color palette, dramatic light and fine details. Fully isolated on transparent background sprite, 1:1 aspect ratio, centered with small transparent gutters on all sides. Head only, no neck or body, no ground or cast shadow, no typography, no dark dog nose, do NOT make a frontal view.
```

## 龙爪与尾饰

[bosses/ch1/long-scroll/limbs.webp](../../public/art/bosses/ch1/long-scroll/limbs.webp)　前爪和尾片分区，战斗的受击面只取相应分区。

```text
Use this dragon head ONLY as a material and character reference. Now create a four part puppet texture atlas to reconstruct OTHER PARTS of this same handmade paper Chinese Loong dragon in a game. No head. Full square image split into FOUR equal quadrants, all 4 parts are IDENTIFIABLY SEPARATE objects in a clean 2 by 2 arrangement with at least 8 percent clear transparent gutter BETWEEN them and thin margin around outside. Do NOT overlap. Transparent alpha background no grid, no shadows on the surface. No lines, annotations, no type. Carefully keep each in its own quadrant.
TOP LEFT quadrant: one gorgeous powerful open hand/forepaw of this Chinese dragon seen from above in three-quarter view, the wrist enters from the TOP of its quadrant, knuckles and palm in the middle and four distinct powerful long curling hooked golden ivory talons reaching DOWN and splayed wide with negative space between, hand much wider than wrist, ivory overlapping paper scales edged with gold, red cord binding wrist, tiny dark-ink back-pointing paper tufts. Isolate the whole foot and claws from just above the wrist.
TOP RIGHT: a single isolated dragon forearm section, a slightly tapering straight cylindrical arm with ivory gold scalloped paper scales, bamboo ring at each end, swept-back painted dark teal paper fins and one red streamer at top, goes vertically between upper elbow at top and cuff at bottom, no hand or claws.
BOTTOM LEFT: a single tapering DRAGON TAIL TIP with dramatically curving flamboyant cut paper flames in cream, red and deep petrol teal ink wash like slashed pennants with golden edges. Narrow base joins at the TOP center of that quadrant, flaring and streaming to elegant pointed tips at BOTTOM. No hand or head.
BOTTOM RIGHT: a single crest of 3 swept-back blade shaped Chinese cloud-like fins of varying lengths streaming horizontally from base at left to sharp tips at right, like the ink-teal and warm white mane of the reference. Long wispy tapering angular layered cuts, black ink brush strokes near the tips.
Match lit dimensionality, veined fine xuan paper, tactile folds, cinnabar accents and gold paper from the reference. All objects as separate full isolated cutouts, no other objects.
```

## 卷面

[bosses/ch1/long-scroll/scroll.webp](../../public/art/bosses/ch1/long-scroll/scroll.webp)　用于开场的纸本与卷边。

```text
Produce a SINGLE MATERIAL MAP ONLY for an original 3D Chinese dragon made of rice paper. The attached head is an ART DIRECTION reference for the exact material, don't depict a head or dragon or silhouette. A completely flat, edge-to-edge square texture, no camera perspective, no border, no background showing, high resolution. Artisanal mulberry rice paper hand-made in ancient China. Warm antique IVORY rough pale cream paper base visible across 80 percent with fine irregular paper fibres, scattered tiny gold flecks, light traces of the bamboo paper mould. A magnificent, delicate calligraphic ink wash scroll mountain panorama spanning horizontally across the sheet, drifting through empty paper areas and dissolving into the fibres. A handful of graphic elegant tall dark blue-black and mist grey brush mountains with tiny bends of pine trees, thin broken outlines in metallic gold leaf. Leave undyed ivory breathing room at the top and bottom quarters. Large-scale mountains and graceful curved flying trails with tapered brush ends, very sparse barely-there cinnabar streak at the ends. Think restrained authentic archival Song dynasty shanshui xuan paper translated into a cinematic concept art material. Soft diffuse light. Very little tonal change at the edges, seamless left-right tiling if possible. No folds casting shadows into the painting. NO scales, no objects, no symbols, no writing, no people, no Chinese characters, no seals or typography, no dragon. Just the RAW FLAT SQUARE PAPER texture.
```

## 山水蒙纸

[bosses/ch1/long-scroll/vellum.webp](../../public/art/bosses/ch1/long-scroll/vellum.webp)　围绕每道竹圈展开，纵向画意随脊柱连续变化。

```text
Generate a flat square perfectly repeating seamless DIFFUSE TEXTURE MAP for use on a 3d model. Entire image filled edge to edge. Use reference for color and paper material, DO NOT INCLUDE A DRAGON HEAD or a dragon or sculpture. No objects in any space. Just the material, a flat fabric-like sheet photographed straight overhead.
Beautiful tactile luminous Chinese handmade xuan paper in overlapping rows of LARGE dragon SCALE FLAPS made of ivory ivory-cream mulberry paper. Physical ivory paper scales layered carved and stamped by hand for a traditional Chinese zhizha paper dragon in a lavish imperial parade. Exquisite delicacy. Each scale has a slightly pointed middle and generous curved edges like plum petals. All scale-tips point to the RIGHT; left edges tucked out of sight. Roughly SIX large scale tips across the WIDTH of this square. Each scale tip has a thin amber-gold cut paper edge just catching the light, a reddish-brown contact shadow falling to the right on the next flap below. The paper is softly lit, paper fibres, radial FOLDS faceting each individual scale. Each scale edge has a double rule hand-painted in sepia and gold with inset tracing in warm yellow. An occasional brushstroke of calligraphic blue-black ink mountains connects across several scales as a delicate low-contrast detail, otherwise pale creamy white paper, streaks of tea stain here and there. Luxurious papercraft with generous thick outlines and readable volumes. Please design this at a scale that reads as large elegant scales from far away. The flat sheet covers every corner of the image. NO border, NO perspective, no cylinder, no letters, no red, no metal, no unrelated elements. Square aspect ratio.
```

## 峡谷

[bosses/ch1/long-scroll/gorge.webp](../../public/art/bosses/ch1/long-scroll/gorge.webp)　作为青绿山水的底本，云海随卷口显露。

```text
Create a single portrait environment painting, a richly atmospheric high-end video game vertical scrolling background, full bleed edge to edge, aspect 2:3 tall. Flight far ABOVE a fantastical ink-painted mountain river in ancient Jiangnan, a dramatic nearly overhead drone view looking about 70 degrees down into a bottomless gorge. This is the vast rush of air under a paper dragon boss (the dragon will be animated separately, do NOT paint any creature). Nightfall, deeply saturated blue-black ink, petrol teal, peacock turquoise, old gold and pinpricks of cinnabar. Composition is essential: a vertically flowing winding sea of dark blue turquoise cloud and shadow fills the CENTRAL 65% top to bottom, smooth, restrained, low contrast, soft uninterrupted negative space for action sprites. Huge dramatic layered distant sumi ink peaks, fine pagoda rooftops like a few jewel pinpoints, windbent pines and narrow silver waterfalls recede into cool mist ONLY at far left and right edges. A winding thread of warm amber human lanterns and fires on the buildings suggests a tiny lived-in town clinging to a cliff on the far left. Distant warm dawn rim light from the upper left grazes two cliff edges. Ancient Chinese ink and mineral green scroll landscape made epic and dimensional with painterly animation-film lighting, controlled traditional brush texture, vibrant yet moody, elegantly stylized. Sense of immense scale, stylized volumetric depth. Keep rich DARK ink-colored tranquil center. NO white sun or moon, no horizon, no foreground subjects. No dragon, no animals or people, no flying objects, no foreground leaves, no text, no calligraphy, no border, no interfaces, no controls, no frames.
```

## 浮山

[bosses/ch1/long-scroll/karst.webp](../../public/art/bosses/ch1/long-scroll/karst.webp)　保留宣纸外轮廓和根部的深色，给龙身让出亮面。

```text
Create production game art, a wide HORIZONTAL 2:1 image, fully transparent background. Handpainted cutouts of three DIFFERENT SMALL FLOATING MOUNTAIN ISLETS, entirely detached from any ground, in a Chinese mythological fantasy. Use the mountain painting I have provided for atmosphere, detail and texture but draw fresh cutouts only. Each a whole isolated vertical karst rock (vertical silhouette like a steep Chinese mountain at Zhangjiajie), BROAD at the very top and tapering to the bottom like a truncated inverted cone, hovering, snapped off from a cliff in mid air. Each is an object of high dimensionality, clearly recognizable chunky forms, rock striations in dark smoky indigo, jade blue and ink-black with warm ochre highlights and pale gold hand-painted edges, fringed by a few windblown Chinese pines, a scant curl of morning mist around the base, a few specks of warm torchlight, small soft glow of peach. Seen from slightly ABOVE at 30 degrees. The upper surface is visible, foreshortened. Dramatic raking side lighting. Skyward-facing surfaces catch the morning sun. Large shapes that read from a distance. Very fine Chinese landscape brush painting patina. SHARP and restrained. Each island occupies a separate equal third of the entire image width (1x3 sheet). Exact horizontal centers one sixth, one half, five sixths. Entirely separate, no overlap, transparent gutters. Each floating island is roughly 1.55 times as tall as wide. NO background, NO scenery, no floor shadow or flat base. No typography or game UI.
Left island: two windswept pines and a sketched footpath with worn steps and a red hanging cloth. Center island: a tiny Chinese pavilion with jade tiled roofs and red columns sitting on top, warm light in the windows and one Chinese pine. Right island: a dramatic forked rock, with a small turquoise waterfall tapering into mist and an arch of pines. All three are DISTINCT. Show all three complete floating rocky fragments including their lower pointed tips.
```

## 龙珠

[bosses/ch1/long-scroll/pearl.webp](../../public/art/bosses/ch1/long-scroll/pearl.webp)　缩到九十像素仍要一眼看出是颗发光的珠子。绿底去色后裁成方图。

```text
用 image_gen 生成一张游戏贴图，参考图 纸龙戏珠概念图 里纸龙追逐的那颗珠子（取它的气质和笔触，不要画龙、不要画山水）。
画面：正中一颗龙珠，正圆，占画面宽度约 46%。珠体像温润的琉璃包着一团活的金红色火，火在里面卷成一道回旋的龙形水墨笔势；左上有一小块干净的高光，右下边缘有一道青色反光。珠子外缘绕着三四缕短而有力的水墨与金色火焰，朝顺时针方向卷，长度不超过珠子半径。
风格：未来科技感的中国风水墨，边缘锐利清楚，颜色亮，缩到 90 像素宽也能一眼认出是颗发光的珠子。大形少而清楚，不要碎点、不要密集小颗粒、不要文字、不要外框、不要地面投影。
背景：纯色平涂的 #00FF00，绿色不要染到珠子和火焰上。
尺寸 1024x1024。只要这一张，把结果存成当前目录的 pearl.png，不要做别的文件。
```

## 桥

[bosses/ch1/long-scroll/span.webp](../../public/art/bosses/ch1/long-scroll/span.webp)　悬桥可以拦下敌弹，也会被龙身撞断。

```text
Wide, horizontal, cinematic 3:1 transparent game sprite. One floating ancient Chinese stone arched bridge, snapped away from its banks, seen in a dramatic painted fantasy from a little ABOVE in a straight side elevation with the entire horizontal deck visible. Both ends fully contained in frame. NO LAND, NO BACKGROUND. The bridge is exactly horizontal left-to-right across the canvas, has thick stonework, very clear low slightly rising arc and one large MAIN arch opening below, two tiny side arches. A magnificent small Chinese gate with antique red pillars, warm glowing windows and teal tiled curling roofs on the left end. A simpler traditional Chinese wooden watchhouse at the right end. Red tassels with vermilion silk draping around the bridge balustrade, subtle gold lacquer sunlight, small stone lanterns with real yellow incandescent light. Dark indigo blue and cool jade green slate stone faces, white ivory ink edges and amber light from the upper left rim. Atmospheric fantasy illustration to go with the supplied Chinese mountain painting. Rich deep shadows between the stones. Painterly details. Graceful, majestic, dimensional, high-end. Readable bold silhouette at small scale, clear edges. Isolated prop only. The deck spans about 94% of image width and is near mid-height of the image. Half of the 3:1 object's height is the thick dark stone foundation. Transparent alpha background with no cast shadow, no river, no extra pieces or people, no text.
```

## 查封印

[bosses/ch1/long-scroll/decree.webp](../../public/art/bosses/ch1/long-scroll/decree.webp)　上方是提钮，印面朝向玩家。反击时从当前印位返还。

```text
One exquisite antique imperial Chinese seal as a single square game art cutout on a fully TRANSPARENT background. A big chunky square printing block of deep cinnabar red jade facing the viewer SQUARELY, with a worn gold edge. Ceramic red ink sealing stone. In the middle of that large flat square field is exactly ONE large ivory white Chinese character “封” in strong clear regular Chinese brush calligraphy (simplified 封), broad strokes, clearly legible, fills the entire bright red face. Slight nicks and age and real handmade ink texture. The character is facing the viewer correctly. Do NOT draw any other writing. Full frontal view. A very small ornate gold carved Chinese loong curled dragon knob in clear profile atop the red jade cube, casting a warm shadow on the top at the BACK of the object. Two short RED SILK TASSELS hanging off the right side. See a sliver of the upper jade edge only. Overall dimensions almost square, object occupying the full canvas. Large simple bold graphic shapes must read instantly. Very refined dimensional painted realism, air of an ancient sacred treasure, sharp edge, golden sunlight from upper left. Luxurious original Chinese historical fantasy art, rich ivory and red, saturated amber incandescence on the top edges. Consistent character design with the attached paper dragon, but the seal is a tiny heavy object with most of its surface bright red-orange, NOT another big dragon like the reference. Entire silhouette within frame. NO other objects, text, sparks, no scenery, no frame, no UI.
```

## 传招

[panoramas/inheritance.webp](../../public/art/panoramas/inheritance.webp)　小满掌心的小龙与左侧大龙同源。无翼，有长须、分叉的角和盘曲的尾巴。

```text
Create a single exquisite cinematic Chinese fantasy game story illustration, extra WIDE panorama aspect ratio 3:1 edge to edge. Repaint the first provided panoramic image as a matching scene while following the dragon design in the next two references. Keep the young Chinese woman on the right with her exact face and long calligrapher's brush on her back, sleeve, cinematic sunset rims, stray hair and ink-stained palms. Change the big dragon on the left to match the SAME paper dragon as the second and third images. It has a long, upward-curled slender Chinese dragon snout like the second reference, wiry long gold whiskers, broad sculptural curled ivory nose, no black nose, sweeping golden eyebrows, bright tender amber eye, two long elegant antlers and pointed flame-shapes of red, teal and ivory handmade paper in its mane. The head leans down to the right, the eye near 34 percent across, with a small square vermilion seal印 beneath its brow horn like the third reference, and the mouth gently open in a soft knowing smile. A sculpture made from folded translucent xuan paper with torn edges and faint ink landscapes painted across ivory overlapping scales, delicately lit through by a honey glow. Delicious tangible paper material. Tiny fragments of flying gold leaf float off its nose and become one exquisite miniature golden WINGLESS Chinese dragon above the outstretched palms in the exact center, between their faces. The tiny friendly baby loong is a wingless sinuous Chinese paper dragon as in the first reference with an elegant coiled long S-shaped serpentine body, translucent glowing paper scales, two tiny swept antlers, little whiskers, four tiny clawed legs, red tassel at the tail, visible delicate folds. NO bat wings, NO dog or wolf features, no metal plate armor. Retain emotional, epic, tender, painterly detail, golden rim lighting and the moody distant mountains, waterfalls and ink blue evening clouds with a gold copper sun. Spare space at the bottom 14% for overlaid game UI. No lettering, labels, signatures, UI, pasted black backgrounds or borders. Absolutely no extra dragons or extra portraits, one vast dragon on the left, one tiny dragon in the center, one woman on the right. This is a single seamless, unified painting.
```

## 试玩封面

[opening/scroll-dragon.webp](../../public/art/opening/scroll-dragon.webp)　独立的「纸龙破卷」标题图，左侧为菜单留空。

```text
Paint an extraordinary new Chinese storybook videogame title background, landscape 3:2 (or 16:10), cohesive fine cinematic key art. It will fill a game screen under the title. No letters, no text, no logos or UI. Use the first and second uploaded references as exact model sheets for the face of the ONE celestial handmade paper dragon. Use the third as reference for the hand-painted paper scales. Set it in the deep blue mountain gorge of the fourth. Very deliberate composition: keep the entire LEFT THIRD very dark, sheltered empty blue-black mist with ghostly, barely visible silhouettes of mountains, absolutely NOTHING important there, so a menu could later fit. All detail, illumination and action concentrated in the RIGHT TWO THIRDS. Enormous slender sinuous Chinese paper loong dragon bursting out of a vertical handscroll in a smoky gorge across the entire RIGHT SIDE. Its head fills a third of the painting and hangs about 61 percent across and 38 percent down, a dramatic low angle three quarter side closeup angled down to the left (matching the first image, golden glowing eye, peaceful but fiercely determined gaze) dipping to challenge one TINY scarlet swallow-shaped paper glider in the valley air below its chin, near 54% width, in the gulf of negative space. Epic scale, a touch of mystery. Sweeping fine gold whiskers spiral through the wind like strokes of a Chinese brush. A raking shaft of light gives a small red square seal on his paper forehead and copper gold eye intense focus. Very long, graceful thin S-bend body coils behind him on the right, soft light shining through translucent ivory xuan paper, cinched with bamboo strips and dark vermilion silk bindings. Slender gold claw poised in space. Clearly constructed from real tangible thin hand-torn paper over a bamboo skeleton, with softly luminous paper panels, delicate hand-painted ink mountain landscapes on the overlapping scales and along the snout, amber veins, dark teal and vermilion slash-shaped paper mane, sumptuous glowing gold leaf contours, branching deer antlers, flowing elegant white beard, toothy open dragon jaw. Only one dragon. No wings, no western dragon, no wolf, no dog, no metal armor. Original breathtaking Chinese fantasy, solemn, intimate, emotional, fantastically atmospheric with layered fog. ONE long diagonal split of curling torn antique paper on upper right edge, sheets of embossed paper whipping behind him. Ink-dark pine peaks, an impossibly high crumbling stone bridge with two golden lamps and a thread of river disappearing into dense teal mist far below at bottom right, very subtle. Strong readable silhouette. Dramatic midnight teal, ink blue, parchment and cinnabar color harmony, brilliant gold shafts and luminous drifting flecks of paper light. Entire LEFT 32 percent with very little contrast and no light sources for the menu, keep it clear and dark. No frame, lettering, watermarks, typography, captions or border.
```

## 对白

[portraits/zhilong/calm.png](../../public/art/portraits/zhilong/calm.png)　去掉战斗时张口的凶相。第一幕的命令和退巡用这张平静的脸。

```text
Create one new production-ready cutout for the in-game conversation portrait of this same original Chinese paper dragon shown from the side in the reference. Beautiful close-up Three-quarter bust portrait, precisely cut out on TRANSPARENT background. SQUARE. New pose: his head turned towards the viewer's RIGHT (the text box), muzzle horizontal, a hint of long neck elegantly curving down behind the chin, jade blue, red and white cut-paper mane spilling to the left behind his head. Tall narrow flowing silhouette with proud slim branching gold-edged antlers; long cream whiskers arching freely with curled tips. A traditional Chinese long dragon, a handmade festival dragon made of ivory translucent xuan paper and bamboo, its color, layered scalloped cutouts around the eyes, faded landscape painted on the forehead, red square dragon seal in the middle of brow, warm luminous golden eyes and golden side rails must match the reference. He is an ancient gentle proud guardian, intelligent and capable of regret. Quiet dignified, closed mouth, strong chin beard, beautiful kind powerful eyes. No frowning anger. Ink contours on backlit paper, bevels and golden glints; big interesting value masses and bold readable silhouette for a 112px in-game icon. Keep the chin, snout, antlers, whiskers and all the mane inside the frame with about 4 percent margin. End the bust in an elegant cut paper silhouette. Fill most of the square with face and mane. No background or shadow. No western wings, dog, furry face, bars, characters, decorative frame or other objects.
```

## 点睛洇墨

[湿墨](../../public/art/bosses/ch1/long-scroll/blot.webp)压在龙首原印的背后。笔尖压入近眼，沾湿的纤维沿对角线洇开。龙抬头时，墨还留在原画上。[笔毫](../../public/art/vfx/ink-brush.webp)与玩家执笔时相同。

```text
Create ONE high resolution real wet East Asian sumi-e ink feature cut out on an entirely transparent background for compositing. Square view straight down at one near-black indigo pine soot ink drop as its pigment bleeds into wet fibers on highly absorbent xuan paper. The dominant edge detail is fine feathering, dendritic soft capillary fringes with dark branching islands, cloudy blooms and cauliflower water lines. Deep rich ink at center, warm charcoal grey and cold dark teal watercolor diffusing in crowded little deltas towards the edge, visibly translucent fringes. One asymmetric splash with a dark rounded uneven puddle in the center taking up about 32 percent of the square's width, a few broad translucent washes and fine threadlike dark tendrils moving particularly along the diagonal bottom left to upper right like a wash shaken off the tip of a brush. Only a few groups of small distinctive satellite ink spatters and a few airborne ink dabs. Beautiful hand-made happy accidents of real water, dry paper fiber voids peeking through the caliginous pools of ink. Full splash and droplets INSIDE the canvas with at least 5 percent margin on all sides. No regular radial lines, no vector shapes, no procedural noise, no metallic reflections or lighting, no lettering, no background at all. Everything but the deposited pigment should be transparent alpha, including negative spaces and pale areas. No surface or horizon, no brush, no animals. Just one beautiful ink bloom, as if scanned at high dpi.
```
