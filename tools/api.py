#!/usr/bin/env python3
# 查本机导出的 Godot 4.8 类参考：api.py <类名> [关键字...]（不带关键字列出全部成员；会沿继承链向上查）
import sys, os, glob, xml.etree.ElementTree as ET
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.apidoc')
idx = {}
for p in glob.glob(ROOT + '/**/*.xml', recursive=True):
    idx[os.path.basename(p)[:-4]] = p
def show(cls, kws, depth=0):
    p = idx.get(cls)
    if not p:
        print('未找到类', cls); return
    r = ET.parse(p).getroot()
    inh = r.get('inherits')
    out = []
    def ok(s): return (not kws) or any(k.lower() in s.lower() for k in kws)
    for m in r.findall('./members/member'):
        s = f"  prop  {m.get('name')}: {m.get('type')}" + (f" = {m.get('default')}" if m.get('default') is not None else '') + (f"  [{m.get('enum')}]" if m.get('enum') else '')
        if ok(m.get('name')): out.append(s)
    for m in r.findall('./methods/method') + r.findall('./constructors/constructor'):
        ret = m.find('return'); args = ', '.join(f"{a.get('name')}: {a.get('type')}" + (f" = {a.get('default')}" if a.get('default') is not None else '') for a in m.findall('param'))
        q = m.get('qualifiers') or ''
        s = f"  func  {m.get('name')}({args}) -> {ret.get('type') if ret is not None else 'void'} {q}"
        if ok(m.get('name')): out.append(s)
    for m in r.findall('./signals/signal'):
        args = ', '.join(f"{a.get('name')}: {a.get('type')}" for a in m.findall('param'))
        if ok(m.get('name')): out.append(f"  signal {m.get('name')}({args})")
    for m in r.findall('./constants/constant'):
        s = f"  const {m.get('name')} = {m.get('value')}" + (f"  [{m.get('enum')}]" if m.get('enum') else '')
        if ok(m.get('name')) or (m.get('enum') and ok(m.get('enum'))): out.append(s)
    for m in r.findall('./theme_items/theme_item'):
        if ok(m.get('name')): out.append(f"  theme {m.get('data_type')} {m.get('name')}: {m.get('type')} = {m.get('default')}")
    print(f"== {cls}" + (f" < {inh}" if inh else '') + f"  ({len(out)} 项)")
    print('\n'.join(out))
    if inh and kws and depth < 6: show(inh, kws, depth + 1)
if len(sys.argv) < 2:
    print(__doc__ or 'usage: api.py Class [kw...]'); sys.exit(1)
show(sys.argv[1], sys.argv[2:])
