import { eq } from 'drizzle-orm';
import { db } from './index.js';
import { characters, itemInstances } from './schema.js';
import { LivePlayer } from '../world/Entities.js';

export class PlayerPersistence {
  public static async savePlayer(player: LivePlayer): Promise<void> {
    await db.update(characters).set({
      level: player.level,
      exp: player.exp,
      gold: player.gold,
      hp: player.hp,
      maxHp: player.maxHp,
      mana: player.mana,
      maxMana: player.maxMana,
      moves: player.moves,
      maxMoves: player.maxMoves,
      roomId: player.roomId,
      flags: player.flags,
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
  }
}
