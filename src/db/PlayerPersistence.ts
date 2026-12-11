import { eq, sql } from 'drizzle-orm';
import { db } from './index.js';
import { characterBestiary, characters, itemInstances, characterAliases, characterTalents, characterKeyring, characterSkills, } from './schema.js';
import { LivePlayer } from '../world/Entities.js';

export class PlayerPersistence {
  public static async savePlayer(player: LivePlayer): Promise<void> {
    await db.update(characters).set({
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
    }).where(eq(characters.id, player.characterId));

    // Sync owned inventory & equipped items
    await db.delete(itemInstances).where(eq(itemInstances.ownerCharacterId, player.characterId));

    const rowsToInsert: (typeof itemInstances.$inferInsert)[] = [];
    for (const item of player.inventory) {
      rowsToInsert.push({
        templateId: item.templateId,
        ownerCharacterId: player.characterId,
        equippedSlot: null,
        customName: item.shortDesc,
        overrides: item.properties,
      });
    }
    for (const [slot, item] of Object.entries(player.equipment)) {
      rowsToInsert.push({
        templateId: item.templateId,
        ownerCharacterId: player.characterId,
        equippedSlot: slot,
        customName: item.shortDesc,
        overrides: item.properties,
      });
    }

    if (rowsToInsert.length > 0) {
      await db.insert(itemInstances).values(rowsToInsert);
    }
    if (player.bestiary.size > 0) {
      const bestiaryValues = Array.from(player.bestiary.entries()).map(([mobTemplateId, killCount]) => ({
        characterId: player.characterId,
        mobTemplateId,
        killCount,
        updatedAt: new Date(),
      }));

      await db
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
    await db.delete(characterAliases).where(eq(characterAliases.characterId, player.characterId));
    if (player.aliases.size > 0) {
      await db.insert(characterAliases).values(
        Array.from(player.aliases.entries()).map(([aliasName, expansion]) => ({
          characterId: player.characterId,
          aliasName,
          expansion,
        }))
      );
    }
    await db.delete(characterTalents).where(eq(characterTalents.characterId, player.characterId));
    if (player.talents.size > 0) {
      await db.insert(characterTalents).values(
        Array.from(player.talents.entries()).map(([nodeKey, rank]) => ({
          characterId: player.characterId,
          nodeKey,
          rank,
        }))
      );
    }
    await db.delete(characterSkills).where(eq(characterSkills.characterId, player.characterId));
    if (player.skillProficiency.size > 0) {
      await db.insert(characterSkills).values(
        Array.from(player.skillProficiency.entries()).map(([skillName, proficiency]) => ({
          characterId: player.characterId,
          skillName,
          proficiency,
        }))
      );
    }
    await db.delete(characterKeyring).where(eq(characterKeyring.characterId, player.characterId));
    if (player.keyring.size > 0) {
      await db.insert(characterKeyring).values(
        Array.from(player.keyring).map((keyTemplateId) => ({
          characterId: player.characterId,
          keyTemplateId,
        }))
      );
    }

  }
}
