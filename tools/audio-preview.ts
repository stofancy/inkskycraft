// 使用实战播放器试听。素材检查独立解码，不受其它声音或残响干扰。
import { createAudio } from '../src/audio';
import { MUSIC_MAP, MUSIC_IDS, MUSIC_MATERIALS, SFX_IDS, SFX_MATERIALS, VOICE_EVENTS } from '../src/audio/materials';
import { publicURL } from '../src/core/assets';
import type { Sfx } from '../src/types';

const audio = createAudio();
const preview = window as unknown as Record<string, unknown>;
preview.audioPreview = audio;
const $ = (id: string) => document.getElementById(id)!;
function btn(host: string, label: string, fn: () => void) {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = () => { void audio.init().then(fn); };
  $(host).appendChild(b);
}
for (const id of MUSIC_IDS) btn('music', MUSIC_MAP[id].name, () => audio.music(id, .45));
btn('music', '停止', () => audio.music(null, .3));
for (const id of SFX_IDS) btn('sfx', id, () => audio.sfx(id));
for (const [event, voices] of Object.entries(VOICE_EVENTS)) btn('voice', voices.join(' / '), () => audio.sfx(event as Sfx));
btn('ctl', '执笔', () => { audio.setBrushLoop?.(true, 540); audio.setSlowmo(1); });
btn('ctl', '收笔', () => { audio.setBrushLoop?.(false); audio.setSlowmo(0); });
setInterval(() => {
  const samples = audio.diagnostics();
  if (!samples) return;
  const counts = { ready: 0, loading: 0, idle: 0, failed: 0 };
  for (const state of Object.values(samples.status)) counts[state]++;
  const recent = samples.log.slice(-5).map(e => e.event + ' → ' + e.material).join(' | ');
  $('materials').textContent = `就绪 ${counts.ready}　加载 ${counts.loading}　未请求 ${counts.idle}　失败 ${counts.failed}　${recent}`;
  const b = audio.beat();
  $('beat').textContent = `估计拍速 ${b.bpm} BPM　${b.beat.toFixed(2)}`;
}, 130);

async function audioTest(o: { music?: boolean; sfx?: boolean; only?: string } = {}) {
  const ctx = new OfflineAudioContext(2, 1, 44100);
  const rows: string[] = [], problems: string[] = [];
  for (const m of [...MUSIC_MATERIALS, ...SFX_MATERIALS]) {
    if (m.bus === 'music' ? o.music === false : o.sfx === false) continue;
    if (o.only && o.only !== m.id && 'music:' + o.only !== m.id) continue;
    try {
      const response = await fetch(publicURL(m.url));
      if (!response.ok) throw Error(String(response.status));
      const buf = await ctx.decodeAudioData(await response.arrayBuffer());
      let peak = 0, power = 0, clips = 0;
      for (let c = 0; c < buf.numberOfChannels; c++) {
        const data = buf.getChannelData(c);
        for (let i = 0; i < data.length; i++) {
          const v = Math.abs(data[i]);
          if (v > peak) peak = v;
          if (v >= 1) clips++;
          power += v * v;
        }
      }
      const rms = Math.sqrt(power / (buf.length * buf.numberOfChannels));
      rows.push(`${m.id.padEnd(20)} ${buf.duration.toFixed(2)} s peak ${peak.toFixed(3)} rms ${rms.toFixed(4)} clip ${clips}`);
      if (peak < .01 || !Number.isFinite(rms) || clips) problems.push(m.id);
    } catch (e) { problems.push(m.id + ' ' + String(e)); }
    $('log').textContent = rows.join('\n');
  }
  const text = [...rows, 'PROBLEMS: ' + (problems.join(', ') || 'none')].join('\n');
  $('log').textContent = text;
  return text;
}
preview.audioTest = audioTest;
btn('ctl', '检查所有录音', () => { void audioTest(); });
