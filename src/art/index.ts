import type { SpriteDef } from './types';
import { NINE_SPRITES } from './nine-spirits';
import { FESTIVAL_SPRITES } from './festival';
import { PLAYER_SPRITES } from './sprites_player';
import { COMMON_SPRITES } from './sprites_common';
import { STAGE1_SPRITES } from './sprites_stage1';
import { DEVOURER_SPRITES } from './sprites_devourer';
import { STAGE2_SPRITES } from './sprites_stage2';
import { STAGE3_SPRITES } from './sprites_stage3';
import { companionSprites } from './sprites_companions';
import { stage1ExtraSprites } from './sprites_stage1_extra';
import { copperGuardSprite, mountainStoneSprite } from './mountain-stone';
import { stage2ExtraSprites } from './sprites_stage2_extra';
import { stage3ExtraSprites } from './sprites_stage3_extra';
import { FX_SPRITES } from './sprites_fx';
import { applyCh1Art } from './sprites_ch1_art';
import { PAPER_SPRITES } from './sprites_paper';
import { SPARROW_PARTS } from './bosses/sparrow';
import { PAGODA_PARTS } from './bosses/pagoda';
import { MIRAGE_PARTS } from './bosses/mirage';
import { LEIGONG_PARTS } from './bosses/leigong';
import { KUN_PARTS } from './bosses/kun';
import { PENG_PARTS } from './bosses/peng';

export const ALL_SPRITES: SpriteDef[] = [
  ...PLAYER_SPRITES,
  ...COMMON_SPRITES,
  ...STAGE1_SPRITES,
  ...PAPER_SPRITES,
  ...DEVOURER_SPRITES,
  ...STAGE2_SPRITES,
  ...STAGE3_SPRITES,
  ...companionSprites,
  ...stage1ExtraSprites,
  mountainStoneSprite, copperGuardSprite,
  ...stage2ExtraSprites,
  ...stage3ExtraSprites,
  ...FX_SPRITES,
  ...FESTIVAL_SPRITES,
  ...NINE_SPRITES,
  ...SPARROW_PARTS, ...PAGODA_PARTS, ...MIRAGE_PARTS, ...LEIGONG_PARTS, ...KUN_PARTS, ...PENG_PARTS,
];
applyCh1Art(ALL_SPRITES);
