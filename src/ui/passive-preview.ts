/** 选卡示意采用与战场相同的朝向。减少动态效果时保留轨迹、箭头和目标。 */
export function passivePreview(kind: string, icon: string, reduced = false): string {
  const player = '<path d="M120 101l-17 23 13-4 4 7 4-7 13 4z" stroke="#eee6d2" fill="#51817a"/>';
  const enemy = (x: number, y: number) => `<path transform="translate(${x} ${y})" d="M-12-5L-4-3 0-8 4-3 12-5 0 9Z" fill="#c94c3b" stroke="#ff9380" stroke-width="1.5"/>`;
  const mark = '<path d="M100 26v-8h10m20 0h10v8m0 14v8h-10m-20 0h-10v-8" stroke="#c0a4ff"/>';
  const pulse = (duration: number) => reduced ? '' : `<animate attributeName="opacity" values="1;.65;1" dur="${duration}s" repeatCount="indefinite"/>`;
  const star = (x: number, y: number) => `<path transform="translate(${x} ${y})" d="M0-9L3-3 9 0 3 3 0 9-3 3-9 0-3-3Z" fill="#ffde88" stroke="none">
    ${reduced ? '' : `<animateMotion path="M0 0Q${120 - x} ${90 - y} ${120 - x} ${111 - y}" dur="1.65s" repeatCount="indefinite"/>`}
  </path>`;
  const shield = '<path d="M75 77Q120 67 165 77" stroke="#72e0cc" stroke-width="6"/>';
  let effect = '';
  switch (kind) {
    case 'split':
    case 'ember':
      effect = `${enemy(77, 30)}${enemy(163, 30)}
        <path d="M110 100L77 36M130 100L163 36" stroke-width="5" stroke-dasharray="10 8">${reduced ? '' : '<animate attributeName="stroke-dashoffset" from="18" to="0" dur=".33s" repeatCount="indefinite"/>'}</path>`;
      if (kind === 'ember') effect += `${enemy(120, 22)}<path d="M120 96V21" stroke="#ff7540" stroke-width="8">${pulse(1.3)}</path>`;
      break;
    case 'beam':
    case 'beamWard':
      effect = `<g${reduced ? ' transform="rotate(-14 120 105)"' : ' class="preview-sway"'}>
          <path d="M120 100V18" stroke="#57d8bf" stroke-width="9"/><path d="M120 100V18" stroke="#edfff8" stroke-width="2"/>
        </g>${enemy(100, 28)}${enemy(140, 28)}`;
      if (kind === 'beamWard') effect += `<ellipse cx="120" cy="111" rx="45" ry="25" stroke="#72e0cc">${pulse(1.4)}</ellipse>`;
      break;
    case 'mark':
    case 'chain':
      effect = `${enemy(120, 33)}${mark}<path d="M120 98l-9-21 20-17-11-25" stroke="#c0a4ff">${pulse(0.55)}</path>`;
      if (kind === 'chain') effect += `${enemy(61, 63)}${enemy(179, 63)}<path d="M61 63l22-22 7 8 30-16 30 16 7-8 22 22" stroke="#c0a4ff">${pulse(0.55)}</path>`;
      break;
    case 'echo':
    case 'echoDouble':
      effect = `<path d="M48 80L192 27" stroke="#418f81" stroke-width="7"/>
        <path d="M192 37L51 90l8-14m-8 14l16 3"/>
        ${kind === 'echoDouble' ? '<path d="M46 69L187 16l-8 14m8-14l-16-3" stroke="#ff8c55"/>' : ''}
        ${enemy(83, 68)}${enemy(158, 40)}
        ${reduced ? '' : `<circle r="6" fill="#fff0b0"><animateMotion dur="1.8s" repeatCount="indefinite" path="M48 80L192 27L51 90${kind === 'echoDouble' ? 'L187 16' : ''}"/></circle>`}`;
      break;
    case 'seal':
    case 'sealDouble':
      effect = `<ellipse cx="120" cy="54" rx="63" ry="35" fill="#ad4d36" fill-opacity=".22" stroke="#ff775a" stroke-width="5">${pulse(0.5)}</ellipse>
        ${kind === 'sealDouble' ? '<ellipse cx="120" cy="54" rx="71" ry="43" stroke="#ffb168" stroke-width="2"/>' : ''}
        ${enemy(97, 64)}${enemy(143, 45)}<path d="M77 38Q120 15 163 38M77 71Q120 93 163 71" stroke-width="1.5"/>`;
      break;
    case 'poolMoving':
    case 'poolFixed':
    case 'poolClear':
      effect = `<g${kind === 'poolMoving' && !reduced ? ' class="preview-sway"' : ''}>
        <ellipse cx="120" cy="${kind === 'poolMoving' ? 93 : 58}" rx="56" ry="33" stroke="#76c5b1" fill="#51817a" fill-opacity=".45"/>
        ${kind === 'poolMoving' ? player + enemy(93, 81) : enemy(120, 55)}
        ${kind === 'poolClear' ? '<path d="M81 32l12 12m-12 0l12-12m55 29l12 12m0-12l-12 12" stroke="#fff"/>' : ''}
      </g>`;
      break;
    case 'front':
    case 'frontSplash':
      effect = `${enemy(120, 33)}${mark}
        <path d="M78 81L120 33" stroke="#ff775a" stroke-dasharray="6 5"/>
        <path d="M68 90l12-18 4 14z" fill="#ff775a"/><path d="M145 74l6-14 12 18z" fill="#c0a4ff"/>
        ${kind === 'frontSplash' ? `<ellipse cx="120" cy="33" rx="56" ry="26" stroke="#ff775a">${pulse(1)}</ellipse>${enemy(77, 36)}` : ''}`;
      break;
    case 'wings':
    case 'wingsInk':
      effect = `${shield}<path d="M88 37v20M120 25v20M152 35v20" stroke="#e57572" stroke-dasharray="3 6"/>
        <circle cx="77" cy="87" r="6" fill="#51817a"/><circle cx="163" cy="87" r="6" fill="#d8ba69"/>
        ${kind === 'wingsInk' ? star(120, 76) : ''}`;
      break;
    case 'ink':
      effect = `<path d="M55 44Q120 90 120 111M120 24V111M185 44Q120 90 120 111" stroke-dasharray="3 6" opacity=".6"/>
        <path d="M48 50L192 25" stroke="#70c6ad"/>${star(55, 44)}${star(120, 24)}${star(185, 44)}`;
      break;
  }
  return `<div class="passive-preview" aria-label="效果示意"><span>效果示意 · ${icon}</span><svg viewBox="0 0 240 150" role="img"><g fill="none" stroke="#d8ba69" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${effect}${kind === 'poolMoving' ? '' : player}</g></svg></div>`;
}
