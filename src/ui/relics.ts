// 一张四列三行的手绘图集。各格绘制中心有少量偏移，采样框按原画逐件对齐。
const spots: Record<string, string> = {
  'ink-cache': '.7% 0%', 'return-scroll': '34.8% 0%', 'seal-pin': '68.2% 0%', 'arrow-kit': '100% 0%',
  'partner-supply': '.7% 49%', 'blank-charm': '34.8% 48.75%', 'magnet-spool': '65.85% 49%', 'tide-flask': '100% 49%',
  'burst-seal': '.7% 98.5%', 'heart-knot': '32.8% 98.5%', skip: '66.3% 98.5%', credit: '100% 98.5%',
};
const sets: Record<string, string[]> = {
  'brush-kit': ['return-scroll', 'ink-cache'], 'bomb-kit': ['tide-flask', 'tide-flask'], forge: ['arrow-kit', 'burst-seal'],
};

export function relic(id: string): string {
  const ids = sets[id] ?? [id];
  return '<i class="relic" aria-hidden="true">' + ids.map(key =>
    '<i style="background-position:' + (spots[key] ?? spots.skip) + '"></i>').join('') + '</i>';
}
