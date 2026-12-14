import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { assetBlock, offlineBytes, verifyOffline } from './offline.mjs';

function sample(t) {
  const dir = mkdtempSync(join(tmpdir(), 'inksky-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ['art', 'audio', 'fonts']) mkdirSync(join(dir, name));
  const raw = Buffer.from([0, 254, 3, 127]);
  const text = '<main><a class="track" href="music/test.ogg">试听</a></main>';
  writeFileSync(join(dir, 'art/seal.png'), raw);
  writeFileSync(join(dir, 'audio/credits.html'), text);
  writeFileSync(join(dir, 'fonts/OFL.txt'), '字形 A & B');
  writeFileSync(join(dir, 'fonts/Noto-OFL.txt'), '<Noto>');
  const credits = offlineBytes('audio/credits.html', dir).toString();
  const files = new Map([['art/seal.png', 'image/png'], ['audio/credits.html', 'text/html']]);
  const entry = (id, data) => `<div id="${id}" data-mime="${files.get(id)}">${Buffer.from(data).toString('base64')}</div>`;
  const html = '<!doctype html><body>墨空\n' + assetBlock + entry('art/seal.png', raw) + '\n' +
    entry('audio/credits.html', credits) + '</div>\n<script>play()</script>\n</body>\n</html>\n';
  const check = async content => {
    const path = join(dir, '画卷.html');
    writeFileSync(path, content);
    return verifyOffline(path, { dir, files });
  };
  return { dir, raw, text, credits, html, check, entry };
}

test('跨数据块的资源逐字节匹配，中文、换行与脚本均计入文件哈希', async t => {
  const { dir, raw, html, check, entry } = sample(t);
  const image = Buffer.alloc(150_001, 0xfd);
  writeFileSync(join(dir, 'art/seal.png'), image);
  const page = html.replace(entry('art/seal.png', raw), entry('art/seal.png', image)).replaceAll('\n', '\r\n');
  const result = await check(page);
  assert.equal(result.ok, true, result.errors.join('\n'));
  assert.equal(result.expectedAssets, 2);
  assert.equal(result.embeddedAssets, 2);
  assert.equal(result.matchedAssets, 2);
  assert.equal(result.bytes, Buffer.byteLength(page));
  assert.equal(result.sha256, createHash('sha256').update(page).digest('hex'));
  const changed = await check(page.replace('play()', 'next()'));
  assert.equal(changed.ok, true);
  assert.notEqual(result.sha256, changed.sha256);
});

test('署名页必须完整保留试听脚本、两份转义的字体授权和当前文本', async t => {
  const { dir, html, text, credits, check, entry } = sample(t);
  assert.ok(credits.includes('字形 A &amp; B\n&lt;Noto>'));
  assert.ok(credits.includes('player.play()'));
  assert.equal((await check(html)).ok, true);
  for (const broken of [text, credits.replace('player.play()', ''), credits.replace('试听', '旧版')]) {
    const result = await check(html.replace(entry('audio/credits.html', credits), entry('audio/credits.html', broken)));
    assert.equal(result.ok, false);
    assert.match(result.errors[0], /内容不一致 audio\/credits\.html/);
  }
  writeFileSync(join(dir, 'fonts/OFL.txt'), '新授权');
  assert.match((await check(html)).errors[0], /内容不一致 audio\/credits\.html/);
});

test('同长篡改、填充错误、重复、遗漏、类型错误和清单外路径均定位到具体素材', async t => {
  const { dir, raw, html, check, entry } = sample(t);
  const image = entry('art/seal.png', raw);
  for (const [broken, problem] of [
    [image.replace(raw.toString('base64'), 'AQIDBA=='), '内容不一致'],
    [image.replace('==', ''), '内容不一致'],
    [image + '\n' + image, '重复资源'],
    ['', '缺少资源'],
    [image.replace('image/png', 'image/webp'), '资源类型错误'],
    [image.replace('art/seal.png', '../art/seal.png'), '清单外资源'],
  ]) {
    const result = await check(html.replace(image, broken));
    assert.equal(result.ok, false);
    assert.ok(result.errors.some(message => message.startsWith(problem) && message.includes('art/seal.png')), result.errors);
  }
  rmSync(join(dir, 'art/seal.png'));
  assert.match((await check(html)).errors[0], /无法核对 art\/seal\.png/);
});

test('拒绝破损的资源区、空脚本和被截断的页面', async t => {
  const { html, check } = sample(t);
  for (const broken of [
    html.replace(assetBlock, ''),
    html.replace('data-mime', 'mime'),
    html.replace('</div></div>', '</div>'),
    html.replace('play()', ''),
    html.replace('</script>', ''),
    html.slice(0, -5),
  ]) assert.equal((await check(broken)).ok, false);
});
