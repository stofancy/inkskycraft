import type { MusicId } from '../types';
// 首领战每一段放哪首曲。
export function bossMusicAtPhase(id: MusicId, phase: number): MusicId {
  if (phase >= 2 && (id === 'boss' || id === 'boss-ta' || id === 'boss-shen' || id === 'boss-leigong' || id === 'boss-kun')) {
    return `${id === 'boss' ? 'boss-tongque' : id}-${Math.min(phase, 4) as 2 | 3 | 4}`;
  }
  if (id === 'boss-peng' && phase >= 2) return phase >= 3 ? 'finalboss' : 'boss-peng-2';
  return id;
}
