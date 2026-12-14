// Turn a local review page into a single playable document. Keep native controls usable without JS.
// Usage: node tools/replay-pack.mjs template.html media-directory output.html
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function packReplays(html, media) {
  const clips = new Set();
  const packed = html.replace(/<video\b([^>]*?) src="([^"/\\:]+)\.mp4"([^>]*)><\/video>/g, (_, before, name, after) => {
    if (clips.has(name)) throw new Error('Duplicate video: ' + name);
    clips.add(name);
    const sources = ['mp4', 'webm'].map(ext => {
      const bytes = readFileSync(join(media, name + '.' + ext));
      if (!bytes.length) throw new Error('Empty video: ' + name + '.' + ext);
      return '<source type="video/' + ext + '" src="data:video/' + ext + ';base64,' + bytes.toString('base64') + '">';
    });
    return '<video' + before + after + '>' + sources.join('') + '</video>';
  });
  if (!clips.size || clips.size !== (html.match(/<video\b/g) ?? []).length) {
    throw new Error('Expected one local, double-quoted src="name.mp4" per empty video tag');
  }
  return packed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [template, media, out] = process.argv.slice(2);
  if (!template || !media || !out || resolve(template) === resolve(out)) {
    throw new Error('Usage: node tools/replay-pack.mjs template.html media-directory output.html');
  }
  writeFileSync(out, packReplays(readFileSync(template, 'utf8'), media));
}
