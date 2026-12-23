// 从游戏源码的字符串/模板文本收集字符，交给项目 .venv 内的 fontTools。
// npm run fonts:subset；正文 source 与数字 numericSource 独立配置，并附各自许可。
// 外部动态文案应登记 extraText；每次构建重新取源码字集，不读取 studio 或依赖外网。
import { createHash } from 'node:crypto';
import { parseSync } from 'vite';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
const root = resolve(import.meta.dirname, '../..');
const config = JSON.parse(readFileSync(join(import.meta.dirname, 'config.json'), 'utf8'));
const text = [config.extraText, config.numericText];
// 与构建共用 TypeScript 解析器。正则中的引号、嵌套模板和转义字符不会截断后续菜单。
function collect(node) {
  if (!node?.type) return;
  if (node.type === 'Literal') {
    if (typeof node.value === 'string') text.push(node.value);
    return;
  }
  if (node.type === 'TemplateLiteral') {
    let literal = node.quasis.map(q => q.value.cooked ?? q.value.raw).join(' ');
    // 只过滤内嵌 GLSL 注释，保留普通文案中的斜线。
    if (/#version 300 es|\bvoid\s+main\s*\(|\b[biu]?vec[234]\s+\w+/.test(literal)) {
      literal = literal.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
    }
    text.push(literal);
    node.expressions.forEach(collect);
    return;
  }
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) child.forEach(collect);
    else if (child?.type) collect(child);
  }
}
function scan(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, e.name);
    if (e.isDirectory()) { scan(path); continue; }
    if (!e.name.endsWith('.ts') || e.name === 'fonts.ts') continue;
    const { program, errors } = parseSync(path, readFileSync(path, 'utf8'));
    if (errors.length) throw new Error(path + ': ' + errors[0].message);
    collect(program);
  }
}
scan(join(root, 'src'));
scan(join(root, 'tools')); // 包含预览样例中可见的文字。
// ASCII 已全覆盖。保留 HTML 的 alt、title 等中文，图片不可用时仍能读到替代文本。
const requested = new Set(Array.from({ length: 95 }, (_, i) => String.fromCodePoint(i + 32)));
for (const chunk of text) {
  for (const c of chunk) if (!/\s/u.test(c)) requested.add(c);
}
// 顺序、出现次数、空白和注释不影响子集。检测输入与产物时一律读实际内容。
const corpus = [...requested].sort().join('');
const reportPath = join(root, 'assets/fonts/subset-report.json');
const products = ['public/fonts/ui-text.woff2', 'public/fonts/ui-numbers.woff2',
  'public/fonts/OFL.txt', 'public/fonts/Noto-OFL.txt', 'src/ui/fonts.ts'];
const sha256 = data => createHash('sha256').update(data).digest('hex');
const hashFile = name => sha256(readFileSync(join(root, name)));
// 报告也参与校验。旧报告没有校验值，仍能用于无工具时提示字形覆盖。
function outputHash(metadata) {
  return sha256(JSON.stringify([metadata, products.map(hashFile)]));
}
let previous, report, valid = false;
try {
  previous = readFileSync(reportPath, 'utf8');
  report = JSON.parse(previous);
  if (report?.outputsSha256) {
    const { outputsSha256, ...metadata } = report;
    valid = outputsSha256 === outputHash(metadata);
  }
} catch (error) {
  if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
}
function checkLegacyOutputs() {
  for (const name of products) {
    const path = join(root, name);
    const bytes = existsSync(path) && readFileSync(path);
    if (!bytes?.length || (name.endsWith('.woff2') && (bytes.length < 48 ||
        bytes.toString('ascii', 0, 4) !== 'wOF2' || bytes.readUInt32BE(8) !== bytes.length))) {
      throw new Error(`字体产物缺失或损坏：${name}。请还原已提交的子集，或运行 npm run fonts:setup 后重新生成。`);
    }
  }
}
function useCommittedSubset() {
  if (report?.outputsSha256 && !valid) {
    throw new Error('字体产物或覆盖报告校验失败。请还原已提交的子集，或运行 npm run fonts:setup 后重新生成。');
  }
  if (!valid) checkLegacyOutputs();
  let coverage = '字形覆盖记录不可用';
  if (typeof report?.coveredCharacters === 'string') {
    const covered = new Set(report.coveredCharacters);
    const missing = [...corpus].filter(c => !covered.has(c));
    const han = missing.filter(c => /\p{Unified_Ideograph}/u.test(c));
    coverage = han.length ? `已提交子集缺少汉字：${han.join('')}` :
      missing.length ? `缺失字形：${missing.join('')}` : '已记录子集覆盖当前源码扫描用字';
  }
  console.warn(`[字体] 工具不可用，沿用已提交子集。${coverage}。新增字形可能回退到系统字体，请运行 npm run fonts:setup 后重新构建。`);
  process.exit(0);
}

const python = join(root, '.venv/bin/python');
if (!existsSync(python)) useCommittedSubset();
const inputs = [config.source, config.numericSource, config.license, config.numericLicense,
  'tools/fonts/subset.mjs', 'tools/fonts/subset.py', 'tools/fonts/requirements.txt'];
const inputsSha256 = sha256(JSON.stringify([config, corpus, inputs.map(hashFile)]));
if (valid && report.inputsSha256 === inputsSha256) {
  console.log(`[字体] 字集与产物已校验，复用现有子集（${requested.size} 字符）。`);
  process.exit(0);
}
const result = spawnSync(python, [join(import.meta.dirname, 'subset.py')], {
  cwd: root, env: { ...process.env, PYTHONHASHSEED: '0' }, input: JSON.stringify({ config, corpus }) + '\n', encoding: 'utf8',
});
if (result.error?.code === "ENOENT" || result.status === 78) useCommittedSubset();
if (result.stderr) process.stderr.write(result.stderr);
if (result.status !== 0) {
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}
const metadata = { ...JSON.parse(result.stdout), inputsSha256 };
const next = JSON.stringify({ ...metadata, outputsSha256: outputHash(metadata) }, null, 2) + '\n';
if (previous !== next) writeFileSync(reportPath, next);
console.log(`[字体] 已生成正文与数字子集（${metadata.requestedCharacters} 字符）。`);
