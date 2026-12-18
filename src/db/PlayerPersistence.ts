import { eq, sql } from 'drizzle-orm';
import type { LivePlayer } from '../world/Entities.js';
import { db } from './index.js';
import {
  characterAliases,
  characterBestiary,
  characterFactions,
  characterKeyring,
  characterKnownRecipes,
  characterMaterials,
  characterMercenaries,
  characterMounts,
  characterProfessions,
  characterRelics,
  characterSkillEvolutions,
  characterSkills,
  characterSpellbook,
  characters,
  characterTalents,
  itemInstances,
  mercenaryEquipment,
} from './schema.js';

export class PlayerPersistence {
  public static async savePlayer(player: LivePlayer): Promise<void> {
    await db.transaction(async (tx) => {
      await tx
        .update(characters)

        .set({
          characterClass: player.characterClass,
          level: player.level,
          exp: player.exp,
          gold: player.gold,
          bankGold: player.bankGold,
          hp: player.hp,
          maxHp: player.maxHp,
          mana: player.mana,
          maxMana: player.maxMana,
          moves: player.moves,
          maxMoves: player.maxMoves,
          roomId: player.roomId,
          flags: player.flags,
          talentPoints: player.talentPoints,
          ascensionExp: player.ascensionExp,
          trains: player.trains,
          practices: player.practices,
          updatedAt: new Date(),
          paragonMight: player.paragon.might,
          paragonArcana: player.paragon.arcana,
          paragonFortune: player.paragon.fortune,
        })
        .where(eq(characters.id, player.characterId));

      // Sync owned inventory & equipped items
      await tx.delete(itemInstances).where(eq(itemInstances.ownerCharacterId, player.characterId));

      const serializeItemRow = (item: LivePlayer['inventory'][number], equippedSlot: string | null) => {
        const isDynamic = item.templateId <= 0;
        const overrides = isDynamic
          ? {
              ...item.properties,
              _dynKeywords: item.keywords,
              _dynLongDesc: item.longDesc,
              _dynItemType: item.itemType,
              _dynWearSlot: item.wearSlot ?? null,
              _dynSetName: item.setName ?? null,
            }
          : item.properties;
        return {
          templateId: isDynamic ? null : item.templateId,
          ownerCharacterId: player.characterId,
          equippedSlot,
          customName: item.shortDesc,
          overrides,
        };
      };

      const rowsToInsert: (typeof itemInstances.$inferInsert)[] = [];
      for (const item of player.inventory) {
        rowsToInsert.push(serializeItemRow(item, null));
      }
      for (const [slot, item] of Object.entries(player.equipment)) {
        rowsToInsert.push(serializeItemRow(item, slot));
      }

      if (rowsToInsert.length > 0) {
        await tx.insert(itemInstances).values(rowsToInsert);
      }
      // Sync Wizard / Vancian spellbook (scribed & memorized spells)
      const scribedArr = Array.from(player.spellbook.scribedSpells);
      const memorizedArr = Array.from(player.spellbook.memorizedSpells);
      await tx
        .insert(characterSpellbook)
        .values({
          characterId: player.characterId,
          scribedSpells: scribedArr,
          memorizedSpells: memorizedArr,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: characterSpellbook.characterId,
          set: {
            scribedSpells: scribedArr,
            memorizedSpells: memorizedArr,
            updatedAt: new Date(),
          },
        });

      if (player.bestiary.size > 0) {
        const bestiaryValues = Array.from(player.bestiary.entries()).map(([mobTemplateId, killCount]) => ({
          characterId: player.characterId,
          mobTemplateId,
          killCount,
          updatedAt: new Date(),
        }));

        await tx
          .insert(characterBestiary)
          .values(bestiaryValues)
          .onConflictDoUpdate({
            target: [characterBestiary.characterId, characterBestiary.mobTemplateId],
            set: {
              killCount: sql`excluded.kill_count`,
              updatedAt: new Date(),
            },
          });
      }
      await tx.delete(characterAliases).where(eq(characterAliases.characterId, player.characterId));
      if (player.aliases.size > 0) {
        await tx.insert(characterAliases).values(
          Array.from(player.aliases.entries()).map(([aliasName, expansion]) => ({
            characterId: player.characterId,
            aliasName,
            expansion,
          })),
        );
      }
      await tx.delete(characterTalents).where(eq(characterTalents.characterId, player.characterId));
      if (player.talents.size > 0) {
        await tx.insert(characterTalents).values(
          Array.from(player.talents.entries()).map(([nodeKey, rank]) => ({
            characterId: player.characterId,
            nodeKey,
            rank,
          })),
        );
      }
      await tx.delete(characterSkills).where(eq(characterSkills.characterId, player.characterId));
      if (player.skillProficiency.size > 0) {
        await tx.insert(characterSkills).values(
          Array.from(player.skillProficiency.entries()).map(([skillName, proficiency]) => ({
            characterId: player.characterId,
            skillName,
            proficiency,
          })),
        );
      }
      await tx
        .delete(characterSkillEvolutions)
        .where(eq(characterSkillEvolutions.characterId, player.characterId));
      if (player.evolvedSkills.size > 0) {
        await tx.insert(characterSkillEvolutions).values(
          Array.from(player.evolvedSkills).map((skillName) => ({
            characterId: player.characterId,
            skillName,
          })),
        );
      }

      await tx.delete(characterKeyring).where(eq(characterKeyring.characterId, player.characterId));
      if (player.keyring.size > 0) {
        await tx.insert(characterKeyring).values(
          Array.from(player.keyring).map((keyTemplateId) => ({
            characterId: player.characterId,
            keyTemplateId,
          })),
        );
      }
      if (player.profession) {
        await tx
          .insert(characterProfessions)
          .values({
            characterId: player.characterId,
            profession: player.profession.profession,
            level: player.profession.level,
            exp: player.profession.exp,
          })
          .onConflictDoUpdate({
            target: characterProfessions.characterId,
            set: {
              profession: player.profession.profession,
              level: player.profession.level,
              exp: player.profession.exp,
            },
          });
      } else {
        await tx.delete(characterProfessions).where(eq(characterProfessions.characterId, player.characterId));
      }

      await tx.delete(characterMaterials).where(eq(characterMaterials.characterId, player.characterId));
      const nonZeroMats = Array.from(player.materials.entries()).filter(([, qty]) => qty > 0);
      if (nonZeroMats.length > 0) {
        await tx.insert(characterMaterials).values(
          nonZeroMats.map(([materialKey, quantity]) => ({
            characterId: player.characterId,
            materialKey,
            quantity,
          })),
        );
      }

      await tx.delete(characterKnownRecipes).where(eq(characterKnownRecipes.characterId, player.characterId));
      if (player.knownRecipes.size > 0) {
        await tx.insert(characterKnownRecipes).values(
          Array.from(player.knownRecipes).map((recipeKey) => ({
            characterId: player.characterId,
            recipeKey,
          })),
        );
      }
      if (player.relic) {
        await tx
          .insert(characterRelics)
          .values({
            characterId: player.characterId,
            weaponName: player.relic.weaponName,
            baseTemplateId: player.relic.baseTemplateId,
            level: player.relic.level,
            exp: player.relic.exp,
            perkPoints: player.relic.perkPoints,
            unlockedPerks: player.relic.unlockedPerks,
          })
          .onConflictDoUpdate({
            target: characterRelics.characterId,
            set: {
              weaponName: player.relic.weaponName,
              baseTemplateId: player.relic.baseTemplateId,
              level: player.relic.level,
              exp: player.relic.exp,
              perkPoints: player.relic.perkPoints,
              unlockedPerks: player.relic.unlockedPerks,
            },
          });
      } else {
        await tx.delete(characterRelics).where(eq(characterRelics.characterId, player.characterId));
      }
      await tx.delete(characterMounts).where(eq(characterMounts.characterId, player.characterId));
      if (player.mounts.size > 0) {
        await tx.insert(characterMounts).values(
          Array.from(player.mounts.values()).map((m) => ({
            characterId: player.characterId,
            mountKey: m.mountKey,
            customName: m.customName,
            isMounted: player.activeMountKey === m.mountKey,
          })),
        );
      }
      // Sync owned mercenaries & their 16-slot equipment
      await tx.delete(characterMercenaries).where(eq(characterMercenaries.characterId, player.characterId));

      for (const merc of player.mercenaries.values()) {
        const [insertedMerc] = await tx
          .insert(characterMercenaries)
          .values({
            characterId: player.characterId,
            role: merc.role,
            name: merc.name,
            level: merc.level,
            exp: merc.exp,
            hp: merc.hp,
            maxHp: merc.maxHp,
            mana: merc.mana,
            maxMana: merc.maxMana,
            stats: merc.stats,
            isSummoned: merc.isSummoned,
            isIncapacitated: merc.isIncapacitated,
            updatedAt: new Date(),
          })
          .returning();

        merc.id = insertedMerc.id;

        const mercEquipRows = Object.entries(merc.equipment)
          .filter(([, item]) => Boolean(item))
          .map(([slot, item]) => ({
            mercenaryId: insertedMerc.id,
            slot,
            templateId: item.templateId > 0 ? item.templateId : 1,
            customName: item.shortDesc,
            overrides: item.properties,
          }));

        if (mercEquipRows.length > 0) {
          await tx.insert(mercenaryEquipment).values(mercEquipRows);
        }
      }
      // Sync faction reputation standings
      await tx.delete(characterFactions).where(eq(characterFactions.characterId, player.characterId));

      if (player.reputation.size > 0) {
        await tx.insert(characterFactions).values(
          Array.from(player.reputation.entries()).map(([factionKey, standing]) => ({
            characterId: player.characterId,
            factionKey,
            standing,
          })),
        );
      }
    });
  }
}
