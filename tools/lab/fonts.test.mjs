// node --test tools/lab/fonts.test.mjs。只在临时目录里修改源码、字库和报告。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const report = 'assets/fonts/subset-report.json';
function fixture(t, tools = false) {
  const cwd = mkdtempSync(join(tmpdir(), 'inksky-fonts-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const file = path => join(cwd, path);
  for (const path of ['tools/fonts', 'src/ui/fonts.ts', 'public/fonts', tools ? 'assets/fonts' : report]) {
    cpSync(join(root, path), file(path), { recursive: true });
  }
  symlinkSync(join(root, 'node_modules'), file('node_modules'), 'junction');
  if (tools) symlinkSync(join(root, '.venv'), file('.venv'));
  const source = text => writeFileSync(file('src/sample.ts'), text);
  const run = (success = true) => {
    const result = spawnSync(process.execPath, ['tools/fonts/subset.mjs'], { cwd, encoding: 'utf8' });
    assert.equal(result.status === 0, success, result.stderr || result.stdout);
    return result.stdout + result.stderr;
  };
  return { file, source, run };
}

test('没有工具时能复用已提交子集，明确报告缺字，拒绝缺失的输出', t => {
  const { file, source, run } = fixture(t);
  source('const s = "小满";');
  assert.match(run(), /已记录子集覆盖/);
  source('const shader = `#version 300 es\n// 龘\nvoid main() { /* 龘 */ }`;');
  assert.match(run(), /已记录子集覆盖/);
  source('const s = `小满 // 龘`;');
  assert.match(run(), /缺少汉字：龘/);
  source('const regex = /["]/g; const s = `小满${flag ? `过${place}龘` : "过桥"}`;');
  assert.match(run(), /缺少汉字：龘/);
  source('const html = `<img src="${path}" alt="龘">`;');
  assert.match(run(), /缺少汉字：龘/);
  source('const s = "小满龘";');
  assert.match(run(), /缺少汉字：龘/);
  source('const s = "\\u{9F98}";');
  assert.match(run(), /缺少汉字：龘/);
  rmSync(file('public/fonts/ui-numbers.woff2'));
  assert.match(run(false), /缺失|校验失败/);
});

test('相同字集不改文件，损坏后按需修复，新字触发生成', t => {
  if (!existsSync(join(root, '.venv/bin/python'))) return t.skip('需运行 npm run fonts:setup');
  const { file, source, run } = fixture(t, true);
  source('const s = "小满过桥";');
  if (run().includes('工具不可用')) return t.skip('需运行 npm run fonts:setup');
  const font = file('public/fonts/ui-text.woff2'), original = readFileSync(font);
  const files = [report, 'src/ui/fonts.ts', 'public/fonts/ui-text.woff2', 'public/fonts/ui-numbers.woff2',
    'public/fonts/OFL.txt', 'public/fonts/Noto-OFL.txt'].map(file);
  for (const path of files) utimesSync(path, 1, 1);
  source('/* 龘 */ const s = "过桥小满小满";');
  assert.match(run(), /复用现有子集/);
  for (const path of files) assert.equal(statSync(path).mtimeMs, 1000, path);
  const damaged = Buffer.from(original);
  damaged[damaged.length - 1] ^= 1;
  writeFileSync(font, damaged);
  assert.match(run(), /已生成/);
  assert.deepEqual(readFileSync(font), original);
  for (const path of files) if (path !== font) assert.equal(statSync(path).mtimeMs, 1000, path);
  source('const s = "小满过桥看海";');
  assert.match(run(), /已生成/);
  assert.match(JSON.parse(readFileSync(file(report))).coveredCharacters, /海/);
});
