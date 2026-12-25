// 预取：把接下来要用的图片、配乐、音效按先后排成一队，前面的先下，后面的趁空。
// 谁都可以不等它直接去取，没排进来的素材照旧能用。
import { publicURL } from './assets';

interface Item {
  path: string;
  state: 'queued' | 'loading' | 'ready' | 'failed';
  /** 留着图片的引用，浏览器才不会把下好的图丢掉。 */
  image?: HTMLImageElement;
  data?: Blob;
  tries: number;
  abort?: AbortController;
  wait: Promise<void>;
  settle: () => void;
}

// 单文件版的素材都在网页里，提前拆包只会占内存。
const off = import.meta.env.MODE === 'offline';
const items = new Map<string, Item>();
let order: string[] = [];
/** 有曲子边下边放时，后面的配乐先让路。 */
let streaming: HTMLAudioElement | undefined;

const isSong = (path: string) => path.startsWith('audio/music/');
const isSound = (path: string) => path.startsWith('audio/') && !isSong(path);

function add(path: string): Item {
  let item = items.get(path);
  if (item) return item;
  let settle!: () => void;
  const wait = new Promise<void>(done => { settle = done; });
  item = { path, state: 'queued', tries: 0, wait, settle };
  items.set(path, item);
  return item;
}

/** 换一份行程。不再需要的配乐和图片放掉，音效只有几兆，一直留着。 */
export function plan(paths: readonly string[]): void {
  if (off) return;
  const wanted = new Set(paths);
  for (const [path, item] of items) {
    if (wanted.has(path)) continue;
    if (isSound(path)) { if (item.state === 'queued') wanted.add(path); continue; }
    item.abort?.abort();
    items.delete(path);
    item.settle();
  }
  order = [...wanted];
  for (const path of order) {
    if (items.get(path)?.state === 'failed') items.delete(path);
    add(path);
  }
  pump();
}

/** 一次只下一首配乐，免得几首平分带宽、谁都赶不上。排在它后面的小文件最多同时下两个。 */
function pump(): void {
  // 正在下的配乐前面插进了更急的一首，就先让出来。
  const songs = order.filter(isSong).map(path => items.get(path)!);
  const first = songs.findIndex(item => item.state === 'queued'), busy = songs.findIndex(item => item.state === 'loading');
  if (first >= 0 && first < busy) {
    songs[busy].abort!.abort();
    songs[busy].state = 'queued';
  }
  let song = !!streaming, small = 0;
  for (const item of items.values()) if (item.state === 'loading') {
    if (isSong(item.path)) song = true; else small++;
  }
  for (const path of order) {
    const item = items.get(path)!;
    if (item.state !== 'queued') continue;
    if (isSong(path)) {
      if (song) return;
      song = true;
    } else if (small >= (song ? 2 : 6)) return;
    else small++;
    void load(item);
  }
}

async function load(item: Item): Promise<void> {
  const abort = item.abort = new AbortController();
  item.state = 'loading';
  try {
    if (item.path.startsWith('audio/')) {
      const r = await fetch(publicURL(item.path), { signal: abort.signal });
      if (!r.ok) throw Error(String(r.status));
      item.data = await r.blob();
    } else {
      const image = new Image();
      abort.signal.onabort = () => { image.src = ''; };
      await new Promise((done, fail) => { image.onload = done; image.onerror = fail; image.src = publicURL(item.path); });
      item.image = image;
    }
    if (abort.signal.aborted) return;
    item.state = 'ready';
    item.settle();
  } catch {
    if (abort.signal.aborted) return;
    // 断了一下就歇口气再试，三次都不成才算缺。
    item.state = ++item.tries < 3 ? 'loading' : 'failed';
    if (item.tries < 3) setTimeout(() => {
      if (items.get(item.path) !== item) return;
      item.state = 'queued';
      pump();
    }, 800 * item.tries);
    else item.settle();
  } finally {
    pump();
  }
}

/** 都到齐返回 undefined，否则等它们到齐，最多等 seconds 秒。 */
export function settled(paths: readonly string[], seconds: number): Promise<unknown> | undefined {
  const late = paths.map(path => items.get(path)).filter(item => item && item.state !== 'ready' && item.state !== 'failed');
  if (!late.length) return;
  return Promise.race([Promise.all(late.map(item => item!.wait)), new Promise(done => setTimeout(done, 1000 * seconds))]);
}

/** 排在队里的图片等轮到它，没排的立刻下。 */
export async function image(path: string): Promise<HTMLImageElement> {
  const item = items.get(path);
  await item?.wait;
  const made = item?.image ?? new Image();
  if (!item?.image) made.src = publicURL(path);
  await made.decode();
  return made;
}

/** 给显卡用的图。在后台解码，上传时只占主线程一两毫秒，从 <img> 直接传要二三十毫秒。 */
export async function bitmap(path: string, premultiplyAlpha: PremultiplyAlpha): Promise<ImageBitmap> {
  await items.get(path)?.wait;
  const r = await fetch(publicURL(path));
  if (!r.ok) throw Error('没有下到 ' + path);
  return createImageBitmap(await r.blob(), { premultiplyAlpha });
}

/** 音效原始数据，取走后就不再留。 */
export async function sound(path: string): Promise<ArrayBuffer> {
  const item = add(path);
  if (!order.includes(path)) { order.push(path); pump(); }
  await item.wait;
  const data = item.data;
  item.data = undefined;
  if (!data) throw Error('没有下到 ' + path);
  return data.arrayBuffer();
}

/** 已经下好的配乐。 */
export const song = (path: string) => items.get(path)?.data;

/** 下一首就要这个，提到队首。 */
export function hurry(path: string): Promise<void> {
  if (off) return Promise.resolve();
  const item = add(path);
  order = [path, ...order.filter(p => p !== path)];
  pump();
  return item.wait;
}

/** 曲子等不及下完，播放器自己边下边放。停掉同一首的预取，等它放顺了再接着下别的。 */
export function stream(path: string, el: HTMLAudioElement): void {
  if (off) return;
  const item = items.get(path);
  if (item) {
    item.abort?.abort();
    items.delete(path);
    order = order.filter(p => p !== path);
    item.settle();
  }
  streaming = el;
  const done = () => { if (streaming === el) { streaming = undefined; pump(); } };
  for (const event of ['canplaythrough', 'error', 'emptied']) el.addEventListener(event, done, { once: true });
}
