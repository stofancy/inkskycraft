#!/usr/bin/env node
// 离线构建管线：将 src/art/ 的程序化 Canvas2D 与分镜素材烘焙为 Godot 4 原生 PNG 图集、发光层与 4px 碰撞遮罩，
// 并同步第一幕垂直切片所需的真实配乐、拟音、配音、远景图与字体到 godot/assets/。
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import { findChrome } from '../lab/environment.mjs';

const root = resolve(import.meta.dirname, '../..');
const godotAssets = join(root, 'godot/assets');
const bakedDir = join(godotAssets, 'baked');
const spritesDir = join(bakedDir, 'sprites');
const masksDir = join(bakedDir, 'masks');

const SLICE_SPRITES = [
  'player',
  'player_focus',
  'player_missile',
  'player_quill',
  'player_shoulder',
  'player_keel',
  'player_guide',
  'player_shadow',
  'e_turret',
  'e_hornet',
  'e_crane',
  'e_kite',
  'e_chariot',
  'e_arraydisc',
  'e_swallow',
  'e_inksnail',
  'e_inkotter',
  'e_lanternfox',
  'b_devourer',
  'b_devourer_paw',
  'b_devourer_jaw',
  'b_devourer_whisker',
  'b_devourer_glow',
  'item_p',
  'item_red',
  'item_blue',
  'item_purple',
  'item_bomb',
  'item_missile',
  'item_1up',
  'item_medal',
  'item_ink',
  'fx_seal',
  'fx_brush_tip',
];

const SLICE_MUSIC = ['title', 'stage1', 'raid', 'clear'];

const SLICE_SFX = [
  'shot_red_1', 'shot_red_2', 'shot_red_3', 'shot_red_4',
  'shot_blue_1', 'shot_blue_2', 'shot_blue_3', 'shot_blue_4',
  'shot_purple_1', 'shot_purple_2', 'shot_purple_3', 'shot_purple_4',
  'hit_1', 'hit_2', 'hit_3', 'hit_4',
  'hit_armor_1', 'hit_armor_2',
  'ricochet_1', 'ricochet_2',
  'explode_s_1', 'explode_s_2', 'explode_s_3',
  'explode_m_1', 'explode_m_2',
  'explode_l_1', 'explode_l_2',
  'slash_1', 'slash_2', 'slash_3',
  'graze_1', 'graze_2', 'graze_3',
  'item_1', 'item_2', 'medal_1', 'medal_2',
  'brush_start_1', 'brush_start_2',
  'brush_release_1', 'brush_release_2',
  'brush_loop_1', 'bullet_time_1',
  'bridge_break_1', 'water_1', 'water_2',
  'roar_1', 'plank_1',
  'safe_1', 'safe_2', 'safe_3',
  'guard_1', 'counter_1', 'counter_success_1', 'counter_fail_1',
  'seal_1', 'rush_1', 'warning_1', 'extend_1',
  'mantra_start_1', 'mantra_hit_1', 'mantra_hit_2', 'mantra_hit_3', 'mantra_finale_1',
  'bomb_red_1', 'bomb_blue_1', 'bomb_purple_1',
  'menu_move_1', 'menu_move_2', 'menu_ok_1', 'menu_back_1',
];

const SLICE_VOICE = [
  'xiaoman-bridge',
  'xiaoman-cross',
  'xiaoman-clear',
  'xiaoman-guard',
  'xiaoman-cut',
  'worker-tow',
];

function copyIfExists(src, dst) {
  if (!existsSync(src)) {
    console.warn('[bake] missing asset:', src);
    return false;
  }
  mkdirSync(dirname(dst), { recursive: true });
  copyFileSync(src, dst);
  return true;
}

async function main() {
  const bakeAll = process.argv.includes('--all');
  const scaleArg = process.argv.find(a => a.startsWith('--scale='));
  const scale = scaleArg ? Number(scaleArg.split('=')[1]) : 2;
  const chrome = findChrome();
  if (!chrome) throw new Error('未找到 Chromium，无法执行离线 Canvas2D 精灵烘焙');

  mkdirSync(spritesDir, { recursive: true });
  mkdirSync(masksDir, { recursive: true });

  const server = await createServer({
    root,
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, strictPort: false },
  });
  await server.listen();
  const address = server.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 5173;
  const url = `http://127.0.0.1:${port}/tools/godot/baker.html`;

  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    const page = await browser.newPage();
    page.on('pageerror', err => console.error('[baker pageerror]', err));
    await page.goto(url, { waitUntil: 'networkidle0' });

    const { sprites, extras } = await page.evaluate(
      (ids, sc) => window.__bakeGodotAssets(ids, sc),
      bakeAll ? null : SLICE_SPRITES,
      scale,
    );

    const manifest = {
      version: 1,
      maskCell: 4,
      scale,
      sprites: {},
    };

    for (const item of sprites) {
      const { meta, albedoPng, glowPng, maskBase64 } = item;
      writeFileSync(join(spritesDir, `${meta.id}.png`), Buffer.from(albedoPng, 'base64'));
      if (glowPng) {
        writeFileSync(join(spritesDir, `${meta.id}_glow.png`), Buffer.from(glowPng, 'base64'));
      }
      writeFileSync(join(masksDir, `${meta.id}.bin`), Buffer.from(maskBase64, 'base64'));
      manifest.sprites[meta.id] = meta;
    }

    for (const [name, pngBase64] of Object.entries(extras)) {
      writeFileSync(join(bakedDir, name), Buffer.from(pngBase64, 'base64'));
    }

    writeFileSync(join(bakedDir, 'sprites.json'), JSON.stringify(manifest, null, 2) + '\n');

    // Sync real audio, panorama, and calligraphy font into godot/assets/
    let audioCount = 0;
    for (const id of SLICE_MUSIC) {
      if (copyIfExists(join(root, `public/audio/music/${id}.ogg`), join(godotAssets, `audio/music/${id}.ogg`))) audioCount++;
    }
    for (const id of SLICE_SFX) {
      if (copyIfExists(join(root, `public/audio/sfx/organic/${id}.ogg`), join(godotAssets, `audio/sfx/${id}.ogg`))) audioCount++;
    }
    for (const id of SLICE_VOICE) {
      if (copyIfExists(join(root, `public/audio/voice/${id}.ogg`), join(godotAssets, `audio/voice/${id}.ogg`))) audioCount++;
    }

    copyIfExists(join(root, 'public/art/panoramas/stage1-dawn.webp'), join(godotAssets, 'panoramas/stage1-dawn.webp'));
    copyIfExists(join(root, 'assets/fonts/source/ZhuqueFangsong-Regular.ttf'), join(godotAssets, 'fonts/ZhuqueFangsong-Regular.ttf'));

    console.log(
      `[bake] 完成: ${sprites.length} 个精灵 (+ ${Object.keys(extras).length} 份断桥美术), ${audioCount} 个真实音频, 字体与远景已写入 godot/assets/`,
    );
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
