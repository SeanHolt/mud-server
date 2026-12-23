import { getPlayerPref } from '../commands/ConfigCommands.js';
import { addKeyToKeyring } from '../commands/KeyringCommands.js';
import { grantMaterial } from '../commands/ProfessionCommands.js';
import { BoonManager } from '../world/BoonManager.js';
import type { LiveItem, LiveMob, LivePlayer } from '../world/Entities.js';
import { grantGemDropToPlayer } from '../world/GemAndEnchantSystem.js';
import {
  getPlayerWowProfessions,
  MATERIALS,
  WOW_PROFESSIONS,
  WOW_RECIPES,
} from '../world/ProfessionCatalog.js';
import type { Room } from '../world/Room.js';
import type { World } from '../world/World.js';
import { AscensionManager } from './AscensionSinks.js';

export class LootGenerator {
  public static createAndProcessCorpse(
    killer: LivePlayer,
    mob: LiveMob,
    room: Room,
    corpseContents: LiveItem[],
  ): void {
    // Strip keys the killer already holds on their permanent keyring
    for (let i = corpseContents.length - 1; i >= 0; i--) {
      const drop = corpseContents[i];
      if (drop.itemType === 'KEY' && killer.keyring.has(drop.templateId)) {
        corpseContents.splice(i, 1);
      }
    }

    const goldFindMult = 1 + AscensionManager.getParagonBonuses(killer).goldFindPct / 100;
    const divineGoldMult = BoonManager.hasBoon(killer, 'DOUBLE_GOLD') ? 2 : 1;
    const finalMobGold = Math.round(mob.goldReward * goldFindMult * divineGoldMult);

    const corpse: LiveItem = {
      templateId: 0,
      keywords: `corpse ${mob.keywords}`,
      shortDesc: `the corpse of ${mob.shortDesc}`,
      longDesc: `The slain corpse of ${mob.shortDesc} lies here.`,
      itemType: 'CONTAINER',
      wearSlot: null,
      gold: finalMobGold,
      contents: corpseContents,
      properties: {
        capacity: 20,
        expiresAt: Date.now() + 3 * 60 * 1000,
        mobLevel: mob.level,
        mobMaxHp: mob.maxHp,
        mobDamageDice: mob.damageDice,
        mobAiFlags: [...mob.aiFlags],
      },
    };
    room.items.push(corpse);

    if (getPlayerPref(killer, 'autogold') && (corpse.gold ?? 0) > 0) {
      const coins = corpse.gold!;
      corpse.gold = 0;
      killer.gold += coins;
      killer.session.sendLine(`{YYou loot ${coins} gold coins from ${corpse.shortDesc}.{x`);
    }

    const hasAutoLoot = getPlayerPref(killer, 'autoloot');
    if (hasAutoLoot && corpse.contents && corpse.contents.length > 0) {
      while (corpse.contents.length > 0) {
        const item = corpse.contents.shift()!;
        if (!addKeyToKeyring(killer, item)) {
          killer.inventory.push(item);
          killer.session.sendLine(`{GYou loot ${item.shortDesc} from ${corpse.shortDesc}.{x`);
        }
      }
    }

    if (getPlayerPref(killer, 'autoskin') && !corpse.properties.skinned) {
      const state = getPlayerWowProfessions(killer);
      const skinning = state.primary.SKINNING;
      if (skinning) {
        corpse.properties.skinned = true;
        // Exact integer math in sixths: 1/2 tax keeps 3/6; 1/3 tax keeps 4/6
        const taxFractionLabel = hasAutoLoot ? '1/2' : '1/3';
        const keepSixths = hasAutoLoot ? 3 : 4;
        const keepRatio = keepSixths / 6;

        const rawLeather = 1 + Math.floor(skinning.skill / 150);
        const prevRemSixths =
          typeof killer.flags['autoskinLeatherSixths'] === 'number'
            ? (killer.flags['autoskinLeatherSixths'] as number)
            : 0;
        const totalSixths = rawLeather * keepSixths + prevRemSixths;
        const netLeather = Math.floor(totalSixths / 6);
        killer.flags['autoskinLeatherSixths'] = totalSixths % 6;

        const gotScale = skinning.skill >= 150 && Math.random() < 0.4 * keepRatio ? 1 : 0;

        if (netLeather > 0) {
          killer.materials.set('rugged_leather', (killer.materials.get('rugged_leather') ?? 0) + netLeather);
        }
        if (gotScale > 0) {
          killer.materials.set('wyrm_scale', (killer.materials.get('wyrm_scale') ?? 0) + gotScale);
        }

        const gainedParts: string[] = [];
        if (netLeather > 0) {
          gainedParts.push(`${netLeather}x ${MATERIALS.rugged_leather?.name ?? 'Rugged Beast Hide'}`);
        }
        if (gotScale > 0) {
          gainedParts.push(`${gotScale}x ${MATERIALS.wyrm_scale?.name ?? 'Hardened Wyrm Scale'}`);
        }

        if (gainedParts.length > 0) {
          killer.session.sendLine(
            `{y[Auto-Skin] Skinned ${corpse.shortDesc} (${taxFractionLabel} guild tax): +${gainedParts.join(', ')}.{x`,
          );
        } else {
          killer.session.sendLine(
            `{y[Auto-Skin] Skinned ${corpse.shortDesc} (${taxFractionLabel} guild tax claimed the scraps; progress banked).{x`,
          );
        }

        const skillUpChance = skinning.skill < 250 ? 0.8 : 0.45;
        if (skinning.skill < skinning.maxSkill && Math.random() < skillUpChance) {
          skinning.skill += 1;
          killer.session.sendLine(
            `{C[Skill Up] Your skill in Skinning has increased to ${skinning.skill}/${skinning.maxSkill}!{x`,
          );
        }
      }
    }

    if (getPlayerPref(killer, 'autosac')) {
      const hasGoldLeft = (corpse.gold ?? 0) > 0;
      const hasItemsLeft = (corpse.contents?.length ?? 0) > 0;
      if (!hasGoldLeft && !hasItemsLeft) {
        const idx = room.items.indexOf(corpse);
        if (idx !== -1) room.items.splice(idx, 1);
        killer.gold += 1;
        killer.session.sendLine(`{YYou sacrifice ${corpse.shortDesc} to the gods for 1 gold coin.{x`);
      }
    }
  }

  public static rollKillMaterials(killer: LivePlayer, mob: LiveMob, isBossMob: boolean, world?: World): void {
    if (Math.random() < 0.45) {
      const matPool =
        mob.level >= 20
          ? ['wyrm_scale', 'astral_shard', 'shadow_ichor', 'starlight_ruby']
          : mob.level >= 10
            ? ['iron_ingot', 'arcane_dust', 'shadow_ichor', 'rough_gem']
            : ['iron_ingot', 'arcane_dust', 'wild_herb', 'rough_gem'];
      const chosenMat = matPool[Math.floor(Math.random() * matPool.length)];
      const lootMult = BoonManager.hasBoon(killer, 'DOUBLE_LOOT') ? 2 : 1;
      grantMaterial(killer, chosenMat, (mob.level >= 18 ? 2 : 1) * lootMult);
    }

    if (isBossMob && Math.random() < 0.35) {
      grantMaterial(killer, 'void_core', 1);
    }

    // 0.5% global ultra-rare gem drop — always auto-looted regardless of player's autoloot preference
    if (Math.random() < 0.005) {
      const baseProtoId = world
        ? (Array.from(world.itemPrototypes.values()).find((it) => it.itemType === 'MISC')?.id ?? 1)
        : 1;
      const gem = grantGemDropToPlayer(killer, mob.level, baseProtoId);
      killer.session.sendLine(
        `\r\n{M*** A rare socketable gem (${gem.shortDesc}{M) gleams from the corpse and is automatically gathered into your pack! ***{x`,
      );
    }
    // 1.5% ultra-rare Boss/Raid schematic drop — auto-looted so it can never be missed
    if (isBossMob && Math.random() < 0.015) {
      const bossRecipes = Object.values(WOW_RECIPES).filter((r) => r.bossDropOnly);
      if (bossRecipes.length > 0) {
        const chosen = bossRecipes[Math.floor(Math.random() * bossRecipes.length)];
        const baseProtoId = world
          ? (Array.from(world.itemPrototypes.values()).find((it) => it.itemType === 'MISC')?.id ?? 1)
          : 1;
        const profName = WOW_PROFESSIONS[chosen.profession].name;
        killer.inventory.push({
          templateId: baseProtoId,
          keywords: `schematic plans recipe pattern design ${chosen.key.replace(/_/g, ' ')}`,
          shortDesc: `{M[${chosen.name}]{x`,
          longDesc: `An ultra-rare Grand Master ${profName} schematic (${chosen.summary}). Type 'learn schematic' to permanently unlock this recipe!`,
          itemType: 'MISC',
          wearSlot: null,
          properties: {
            isProfessionRecipeScroll: true,
            wowRecipeKey: chosen.key,
            value: 2500,
          },
        });
        killer.session.sendLine(
          `\r\n{M*** ULTRA-RARE SCHEMATIC DROP! ${chosen.name} (${profName}) gleams from the boss and is placed into your pack! ***{x`,
        );
      }
    }
  }

  public static rollMobCorpseLoot(mob: LiveMob, world: World): LiveItem[] {
    const corpseContents: LiveItem[] = [];
    const lootRules = mob.aiFlags.filter((f) => f.startsWith('LOOT_'));
    const scaledTag = mob.aiFlags.find((f) => f.startsWith('SCALED_LVL_'));
    const scaledLvl = scaledTag ? Number.parseInt(scaledTag.replace('SCALED_LVL_', ''), 10) : 0;

    for (const rule of lootRules) {
      const [, idStr, chanceStr] = rule.split('_');
      const itemId = Number.parseInt(idStr ?? '', 10);
      const chance = Number.parseInt(chanceStr ?? '0', 10);
      const proto = world.itemPrototypes.get(itemId);
      if (!proto) continue;

      if (Math.random() * 100 < chance) {
        const baseItemLvl = typeof proto.properties.minLevel === 'number' ? proto.properties.minLevel : 1;
        const props: Record<string, unknown> = { ...proto.properties };
        let shortDesc = proto.shortDesc;

        if (scaledLvl > baseItemLvl && (proto.itemType === 'WEAPON' || proto.itemType === 'ARMOR')) {
          shortDesc = this.applyAscendedItemScaling(props, proto.shortDesc, baseItemLvl, scaledLvl);
        }

        corpseContents.push({
          templateId: proto.id,
          keywords: proto.keywords,
          shortDesc,
          longDesc: proto.longDesc,
          itemType: proto.itemType as LiveItem['itemType'],
          wearSlot: proto.wearSlot,
          setName: proto.setName,
          properties: props,
        });
      }
    }

    return corpseContents;
  }

  private static applyAscendedItemScaling(
    props: Record<string, unknown>,
    baseShortDesc: string,
    baseItemLvl: number,
    scaledLvl: number,
  ): string {
    const itemRatio = scaledLvl / Math.max(1, baseItemLvl);
    const statMult = Math.min(3.5, 1 + (itemRatio - 1) * 0.65);

    for (const key of [
      'ac',
      'hitroll',
      'damroll',
      'str',
      'dex',
      'con',
      'int',
      'wis',
      'maxHp',
      'maxMana',
      'value',
    ]) {
      if (typeof props[key] === 'number' && (props[key] as number) > 0) {
        props[key] = Math.max(1, Math.round((props[key] as number) * statMult));
      }
    }

    if (typeof props.damageDice === 'string') {
      const dm = /^(\d+)d(\d+)([+-]\d+)?$/i.exec(props.damageDice.trim());
      if (dm) {
        const c = Number(dm[1]);
        const s = Number(dm[2]);
        const b = Number(dm[3] ?? 0);
        const lvlDiff = scaledLvl - baseItemLvl;
        const newC = Math.min(10, c + Math.floor(lvlDiff / 8));
        const newB = Math.round(b * statMult + lvlDiff * 0.4);
        props.damageDice = `${newC}d${s}${newB >= 0 ? `+${newB}` : newB}`;
      }
    }

    props.minLevel = scaledLvl;
    return `${baseShortDesc} {C[Ascended Lvl ${scaledLvl}]{x`;
  }
}
