import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packReplays } from '../replay-pack.mjs';

test('录像页不靠同目录 mp4，保留原生控制和两种容器', t => {
  const folder = mkdtempSync(join(tmpdir(), 'inksky-video-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const page='<video id="old" controls src="同场.mp4" playsinline></video>';
  writeFileSync(join(folder,'同场.mp4'),'abc');
  assert.throws(()=>packReplays(page,folder), /webm/);
  writeFileSync(join(folder,'同场.webm'),'xyz');
  const html = packReplays(page,folder);
  assert.match(html,/id="old" controls playsinline/);
  assert.match(html,/data:video\/mp4;base64,YWJj/);
  assert.match(html,/data:video\/webm;base64,eHl6/);
  assert.doesNotMatch(html,/同场\.mp4/);
  assert.throws(()=>packReplays(page+page,folder), /Duplicate/);
  assert.throws(()=>packReplays(page+'<video src="../b.mp4"></video>',folder), /Expected/);
});
