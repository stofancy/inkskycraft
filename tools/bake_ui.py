"""烘焙界面用的小图：菜单选中底（笔触）与残机图标。
用法：python3 tools/bake_ui.py [预览图.png]
输出 assets/ui/menu_stroke.png、life.png、life_lost.png；给了预览图路径时另存一张三件摆在一起的对照图。
"""
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
OUT=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),'assets','ui')+os.sep
rng=np.random.default_rng(23)
def noise(n,cells):
    p=rng.random(cells+3); x=np.linspace(0,cells,n); i=x.astype(int); t=x-i; t=t*t*(3-2*t)
    return p[i]*(1-t)+p[i+1]*t
W,H=1280,256
y,x=np.mgrid[0:H,0:W].astype(float)
u=x/W; v=y/H
top=.13+.035*(noise(W,9)-.5)+.02*(noise(W,60)-.5)
bot=.87+.035*(noise(W,7)-.5)+.02*(noise(W,70)-.5)
soft=.012
body=np.clip((v-top)/soft,0,1)*np.clip((bot-v)/soft,0,1)
# 每一缕笔毫在两端的起止位置不同：左端起笔圆实，右端收笔飞白
def rows(c): return noise(H,c)
left=.030+.022*(rows(12)-.5)+.012*(rows(60)-.5)+.10*np.abs(np.linspace(-1,1,H))**5
right=.955+.05*(rows(14)-.5)+.09*(rows(80)-.6)-.05*np.abs(np.linspace(-1,1,H))**4
body*=np.clip((u-left[:,None])/.006,0,1)*np.clip((right[:,None]-u)/.02,0,1)
# 飞白：沿横向拉长的干笔丝，只在右侧三成出现
streak=rows(90)[:,None]*.7+.3*noise(W,40)[None,:]
dry=np.clip((u-.68)/.32,0,1)**1.4
body*=1-np.clip((streak-(1-.62*dry))/.10,0,1)*.9
a=(np.clip(body,0,1)*255).astype('uint8')
im=Image.merge('LA',(Image.new('L',(W,H),255),Image.fromarray(a))).convert('RGBA').resize((640,128),Image.LANCZOS)
im.save(OUT+'menu_stroke.png')
# 残机图标
S=768
def P(pts): return [((.5+p[0]*.46)*S,(.5+p[1]*.46)*S) for p in pts]
half=[(0,-1),(.13,-.38),(.30,-.12),(.98,.42),(.90,.60),(.30,.36),(.15,.50),(.34,.94),(0,.72)]
full=half+[(-a,b) for a,b in reversed(half[1:-1])]
m=Image.new('L',(S,S),0); d=ImageDraw.Draw(m); d.polygon(P(full),fill=255)
def save(mask,name):
    Image.merge('LA',(Image.new('L',(S,S),255),mask)).convert('RGBA').resize((96,96),Image.LANCZOS).save(OUT+name)
save(m,'life.png')
inner=m.filter(ImageFilter.MinFilter(37))
from PIL import ImageChops
save(ImageChops.subtract(m,inner),'life_lost.png')
b=Image.new('RGB',(960,160),(150,144,120)); t=im.copy(); ink=Image.new('RGBA',t.size,(10,14,13,255)); b.paste(ink,(10,16),t.split()[3])
for i,n in enumerate(['life.png','life_lost.png']):
    k=Image.open(OUT+n); b.paste(Image.new('RGB',k.size,(200,60,40)),(680+i*120,30),k.split()[3])
if len(sys.argv)>1:
    b.save(sys.argv[1])
