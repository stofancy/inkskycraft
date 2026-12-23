"""从标准输入接收源码字集，生成本地 WOFF2、CSS 与体积/覆盖报告。"""
import hashlib
import json
from io import BytesIO
import sys
from pathlib import Path
try:
    from fontTools import subset
    from fontTools.ttLib import TTFont
    import brotli  # WOFF2 输出依赖；缺少时交给调用方沿用已提交子集。
except ImportError:
    sys.exit(78)

# 一次只传一行 JSON。部分 Node 环境会让管道保持打开，不能等待 EOF。
payload = json.loads(sys.stdin.readline())
config, corpus = payload['config'], payload['corpus']
source = Path(config['source'])
output = Path('public/fonts')
output.mkdir(parents=True, exist_ok=True)
base = TTFont(source, recalcTimestamp=False)
cmap = base.getBestCmap()
requested = set(map(ord, corpus))  # 与 Node 侧校验的字集完全一致，已包含 ASCII。
# 字体缺少的特殊符号列入报告；现有汉字缺失会阻止构建。
missing = sorted(requested - cmap.keys())
missing_han = [c for c in missing if 0x3400 <= c <= 0x9fff]
if missing_han:
    raise ValueError('字体缺少游戏汉字：' + ''.join(map(chr, missing_han)))
report = {'source': str(source), 'sourceBytes': source.stat().st_size,
          'sourceSha256': hashlib.sha256(source.read_bytes()).hexdigest(),
          'requestedCharacters': len(requested), 'missingSymbols': ''.join(map(chr, missing)),
          'upstream': config['upstream'], 'coveredCharacters': ''.join(map(chr, sorted(requested & cmap.keys()))), 'outputs': []}
css = []
products = {}
for label, family, chars, filename in [
    ('text', config['roles']['body'], requested, 'ui-text.woff2'),
    ('numbers', config['roles']['numbers'], set(map(ord, config['numericText'])), 'ui-numbers.woff2'),
]:
    role_source = Path(config['numericSource']) if label == 'numbers' else source
    font = TTFont(role_source, recalcTimestamp=False)
    role_cmap = font.getBestCmap()
    options = subset.Options()
    options.flavor = 'woff2'
    options.recalc_timestamp = False
    options.name_IDs = ['*']  # 保留版权与 OFL 元数据。
    worker = subset.Subsetter(options=options)
    worker.populate(unicodes=chars & role_cmap.keys())
    worker.subset(font)
    # 子集作为修改版使用独立家族名，避免保留字体名称问题。
    for name in font['name'].names:
        if name.nameID in (1, 2, 3, 4, 6, 16, 17):
            value = 'Regular' if name.nameID in (2, 17) else family
            name.string = value.encode(name.getEncoding())
    font.flavor = 'woff2'
    target = output / filename
    buffer = BytesIO()
    font.save(buffer, reorderTables=True)
    products[target] = buffer.getvalue()
    report['outputs'].append({'role': label, 'family': family, 'file': str(target),
                              'source': str(role_source),
                              'sourceSha256': hashlib.sha256(role_source.read_bytes()).hexdigest(),
                              'bytes': len(products[target]), 'characters': len(chars & role_cmap.keys())})
    css.append(f'@font-face{{font-family:"{family}";src:url("fonts/{filename}") format("woff2");font-style:normal;font-weight:400;font-display:swap}}')
# 标题和正文暂用同一占位家族，G-1 后在同一配置内替换。
if config['roles']['title'] != config['roles']['body']:
    css.append(f'@font-face{{font-family:"{config["roles"]["title"]}";src:url("fonts/ui-text.woff2") format("woff2");font-style:normal;font-weight:400;font-display:swap}}')
css.append('.ik{--font-title:"' + config['roles']['title'] + '",serif;--font-body:"' + config['roles']['body'] + '",serif;--font-number:"' + config['roles']['numbers'] + '",monospace}')
products[Path('src/ui/fonts.ts')] = ('// 由 npm run fonts:subset 生成；使用相对路径兼容 base: \'./\' 部署。\nexport const FONT_CSS = ' + json.dumps('\n'.join(css), ensure_ascii=False) + ';\n').encode()
products[output / 'OFL.txt'] = Path(config['license']).read_bytes()
products[output / 'Noto-OFL.txt'] = Path(config['numericLicense']).read_bytes()
# 两份字体都生成成功后再发布。没有变化的文件不触发 Vite 热更新。
for path, data in products.items():
    if not path.exists() or path.read_bytes() != data:
        path.write_bytes(data)
print(json.dumps(report, ensure_ascii=False))
