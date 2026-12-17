import { PlayerPersistence } from '../db/PlayerPersistence.js';
import type { LivePlayer } from '../world/Entities.js';
import { findInventoryItem, isAtServiceHub } from '../world/PlayerUtils.js';
import { MAX_RELIC_LEVEL, RELIC_PERKS, RelicManager, SOULFORGE_GOLD_COST } from '../world/RelicManager.js';
import type { World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';

function isAtSoulforge(player: LivePlayer, world: World): boolean {
  if (isAtServiceHub(player, world, ['FORGE', 'SAFE'])) return true;
  player.session.sendLine(
    'You must visit the Grand Soulforge at Town Square (#1) or a Forge to perform Relic rituals.',
  );
  return false;
}

export function registerRelicCommands(registry: CommandRegistry): void {
  registry.register(
    'soulforge',
    async (player, args, world) => {
      if (!isAtSoulforge(player, world)) return;

      if (player.relic) {
        player.session.sendLine(
          `{YYou have already bound your soul to ${player.relic.weaponName} (Tier ${player.relic.level}). Use \`relic\` to manage it.{x`,
        );
        return;
      }

      const parts = args.trim().split(/\s+/).filter(Boolean);
      if (parts.length === 0) {
        player.session.sendLine(
          `Usage: \`soulforge <inventoryWeaponKeyword> [Custom Relic Name]\` (Cost: ${SOULFORGE_GOLD_COST} gold)`,
        );
        return;
      }

      if (player.gold < SOULFORGE_GOLD_COST) {
        player.session.sendLine(
          `{RSoul-forging a living Relic requires ${SOULFORGE_GOLD_COST} gold (You have ${player.gold}g).{x`,
        );
        return;
      }

      const kw = parts[0].toLowerCase();
      const weapon = findInventoryItem(player, kw, 'WEAPON');

      if (!weapon) {
        player.session.sendLine(
          "You aren't carrying any weapon in your inventory matching that name (unequip it first if wielded).",
        );
        return;
      }

      if (weapon.properties.isRelic) {
        player.session.sendLine('That weapon is already a Soul-Forged Relic.');
        return;
      }

      const customTitle = parts.slice(1).join(' ').trim() || weapon.shortDesc;
      const cleanTitle = customTitle.slice(0, 60);

      player.gold -= SOULFORGE_GOLD_COST;
      player.relic = {
        weaponName: cleanTitle,
        baseTemplateId: weapon.templateId > 0 ? weapon.templateId : 1,
        level: 1,
        exp: 0,
        perkPoints: 0,
        unlockedPerks: [],
      };

      RelicManager.syncWeaponStatsToRelic(weapon, 1, cleanTitle);
      await PlayerPersistence.savePlayer(player);

      player.session.sendLine(
        `\r\n{M*** SOUL-FORGE COMPLETE! ${cleanTitle} is now bound to your spirit as a Living Relic (Tier 1/${MAX_RELIC_LEVEL})! ***{x`,
      );
      player.session.sendLine(
        '{CIt will grow in power as you slay enemies and remains usable at Level 1 across Remorts!{x',
      );
    },
    [],
    { category: 'Crafting' },
  );

  registry.register(
    'relic',
    async (player, args, world) => {
      const [subCmd, ...rest] = args.trim().split(/\s+/);
      const action = (subCmd || 'status').toLowerCase();
      const argText = rest.join(' ').trim();

      if (!player.relic) {
        player.session.sendLine('You have not forged a Living Relic yet.');
        player.session.sendLine(
          `Visit Town Square (#1) or a Forge with a weapon in your pack and run: \`soulforge <weapon> [Custom Name]\` (${SOULFORGE_GOLD_COST}g)`,
        );
        return;
      }

      if (action === 'status') {
        const r = player.relic;
        const nextXp = r.level >= MAX_RELIC_LEVEL ? 0 : RelicManager.getExpForNextRelicLevel(r.level);
        const itemRef = RelicManager.findAnyRelicItem(player);

        player.session.sendLine('\r\n{M=== Soul-Forged Living Relic Status ==={x');
        player.session.sendLine(`  Weapon Name  : {W${r.weaponName}{x`);
        player.session.sendLine(
          `  Awakened Tier: {YTier ${r.level}/${MAX_RELIC_LEVEL}{x  |  Relic XP: {C${r.level >= MAX_RELIC_LEVEL ? 'MAX' : `${r.exp}/${nextXp}`}{x`,
        );
        player.session.sendLine(
          `  Perk Points  : {G${r.perkPoints} unspent{x  |  Current Stats: ${itemRef ? `${itemRef.properties.damageDice} (+${itemRef.properties.hitroll ?? 0} Hit / +${itemRef.properties.damroll ?? 0} Dam)` : '{RNot in pack — use `relic reclaim`{x'}`,
        );
        player.session.sendLine('\r\n  {CAwakened Weapon Perks:{x');

        for (const p of Object.values(RELIC_PERKS)) {
          const unlocked = r.unlockedPerks.includes(p.key);
          const ready = !unlocked && r.level >= p.minRelicLevel && r.perkPoints > 0;
          const badge = unlocked
            ? '{G[ACTIVE] {x'
            : ready
              ? '{Y[READY]  {x'
              : `{D[Tier ${p.minRelicLevel}] {x`;
          player.session.sendLine(`    ${badge} {W${p.key.padEnd(15)}{x (${p.name}): ${p.description}`);
        }

        player.session.sendLine(
          '\r\nCommands: `relic invest <perkKey>` | `relic rename <newName>` | `relic reclaim`',
        );
        return;
      }

      if (action === 'invest') {
        const key = argText.toLowerCase();
        const perk = RELIC_PERKS[key];
        if (!perk) {
          player.session.sendLine(`Unknown Relic perk '${argText}'. Type \`relic\` to list available perks.`);
          return;
        }
        if (player.relic.unlockedPerks.includes(perk.key)) {
          player.session.sendLine(`{Y${perk.name} is already awakened on your Relic.{x`);
          return;
        }
        if (player.relic.level < perk.minRelicLevel) {
          player.session.sendLine(
            `{RYour Relic must reach Tier ${perk.minRelicLevel} to awaken ${perk.name} (Current: Tier ${player.relic.level}).{x`,
          );
          return;
        }
        if (player.relic.perkPoints <= 0) {
          player.session.sendLine(
            '{RYou have no unspent Relic Perk Points! Level up your Relic through combat.{x',
          );
          return;
        }

        player.relic.perkPoints -= 1;
        player.relic.unlockedPerks.push(perk.key);

        const weaponItem = RelicManager.findAnyRelicItem(player);
        if (weaponItem && perk.key === 'storm_strike') {
          weaponItem.properties.procSpell = 'lightning bolt';
          weaponItem.properties.procChance = 25;
        }

        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(`{M*** You awaken [${perk.name}] on ${player.relic.weaponName}! ***{x`);
        return;
      }

      if (action === 'rename') {
        if (!argText || argText.length < 2) {
          player.session.sendLine('Usage: `relic rename <New Weapon Name>`');
          return;
        }
        const nextName = argText.slice(0, 60);
        player.relic.weaponName = nextName;

        const weaponItem = RelicManager.findAnyRelicItem(player);
        if (weaponItem) {
          RelicManager.syncWeaponStatsToRelic(weaponItem, player.relic.level, nextName);
        }

        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(`{GYour Soul-Forged Relic is now named: ${nextName}{x`);
        return;
      }

      if (action === 'reclaim') {
        if (!isAtSoulforge(player, world)) return;
        if (RelicManager.findAnyRelicItem(player)) {
          player.session.sendLine('{YYour Soul-Forged Relic is already in your inventory or equipped!{x');
          return;
        }
        if (player.gold < 500) {
          player.session.sendLine('{RReforging a lost Relic costs 500 gold.{x');
          return;
        }

        const proto =
          world.itemPrototypes.get(player.relic.baseTemplateId) ??
          Array.from(world.itemPrototypes.values()).find((it) => it.itemType === 'WEAPON') ??
          Array.from(world.itemPrototypes.values())[0];

        if (!proto) {
          player.session.sendLine('{RNo weapon template available to reforge.{x');
          return;
        }

        player.gold -= 500;
        const reforged = {
          templateId: proto.id,
          keywords: `${proto.keywords} relic`,
          shortDesc: player.relic.weaponName,
          longDesc: `A living Soul-Forged Relic bound to ${player.name}.`,
          itemType: 'WEAPON' as const,
          wearSlot: 'WIELD',
          properties: { ...proto.properties },
        };

        RelicManager.syncWeaponStatsToRelic(reforged, player.relic.level, player.relic.weaponName);
        if (player.relic.unlockedPerks.includes('storm_strike')) {
          reforged.properties.procSpell = 'lightning bolt';
          reforged.properties.procChance = 25;
        }

        player.inventory.push(reforged);
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(
          `{M*** The Soulforge flames reform ${reforged.shortDesc} into your hands! ***{x`,
        );
        return;
      }

      player.session.sendLine(
        'Usage: `relic` | `relic invest <perkKey>` | `relic rename <newName>` | `relic reclaim`',
      );
    },
    [],
    { category: 'Crafting' },
  );
}
