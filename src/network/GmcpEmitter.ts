import { getExpForNextLevel } from '../combat/CombatManager.js';
import { getPlayerTier, getRemortCount } from '../commands/RemortCommands.js';
import type { LivePlayer } from '../world/Entities.js';
import { ItemStats } from '../world/ItemStats.js';
import { MercenaryManager } from '../world/MercenaryManager.js';
import { stripRomColorTags } from '../world/PlayerUtils.js';
import { getPlayerRace } from '../world/Races.js';
import type { Room } from '../world/Room.js';
import type { World } from '../world/World.js';

export class GmcpEmitter {
  public static emitCharStatusAndBase(player: LivePlayer): void {
    const bonuses = ItemStats.getBonuses(player);
    const race = getPlayerRace(player);
    const nextExp = getExpForNextLevel(player.level);

    player.session.sendGmcp('Char.Base', {
      name: player.name,
      class: player.characterClass,
      race: race.name,
      level: player.level,
      tier: getPlayerTier(player),
      remorts: getRemortCount(player),
    });

    player.session.sendGmcp('Char.Status', {
      name: player.name,
      class: player.characterClass,
      race: race.name,
      level: player.level,
      xp: player.exp,
      nl: Math.max(0, nextExp - player.exp),
      gold: player.gold,
      bank: player.bankGold,
      str: ItemStats.getEffectiveStat(player, 'str'),
      dex: ItemStats.getEffectiveStat(player, 'dex'),
      con: ItemStats.getEffectiveStat(player, 'con'),
      int: ItemStats.getEffectiveStat(player, 'int'),
      wis: ItemStats.getEffectiveStat(player, 'wis'),
      ac: bonuses.ac,
      hitroll: bonuses.hitroll,
      damroll: bonuses.damroll,
      position: String(player.flags['position'] ?? 'STANDING'),
    });
  }

  public static emitCharItemsList(player: LivePlayer): void {
    player.session.sendGmcp('Char.Items.List', {
      location: 'inv',
      items: player.inventory.map((it, idx) => ({
        id: it.instanceId ?? `inv-${idx}-${it.templateId}`,
        name: stripRomColorTags(it.shortDesc),
        type: it.itemType,
        slot: it.wearSlot ?? null,
      })),
    });

    player.session.sendGmcp('Char.Items.List', {
      location: 'eq',
      items: Object.entries(player.equipment)
        .filter(([, it]) => Boolean(it))
        .map(([slot, it]) => ({
          id: it.instanceId ?? `eq-${slot}-${it.templateId}`,
          name: stripRomColorTags(it.shortDesc),
          type: it.itemType,
          slot,
        })),
    });
  }

  public static emitChannelText(recipient: LivePlayer, channel: string, talker: string, text: string): void {
    recipient.session.sendGmcp('Comm.Channel.Text', {
      channel,
      talker,
      text: stripRomColorTags(text),
    });
  }

  public static getMercenaryGmcpSummary(player: LivePlayer) {
    const merc = MercenaryManager.getActiveMercenary(player);
    if (!merc) return null;
    return {
      name: merc.name,
      role: merc.role,
      level: merc.level,
      hp: merc.hp,
      maxHp: MercenaryManager.getEffectiveMaxHp(merc),
      mana: merc.mana,
      maxMana: MercenaryManager.getEffectiveMaxMana(merc),
    };
  }
  public static emitRoomInfo(player: LivePlayer, world: World, minimap?: unknown): void {
    const room = world.rooms.get(player.roomId);
    if (!room) return;

    player.session.sendGmcp('Room.Info', {
      id: room.id,
      zoneId: room.zoneId,
      zoneName: world.zones.get(room.zoneId)?.name ?? `Zone #${room.zoneId}`,
      title: stripRomColorTags(room.title),
      exits: Object.keys(room.exits),
      mobs: Array.from(room.mobs.values()).map((m) => ({
        keyword: m.keywords.split(/\s+/)[0] ?? 'mob',
        name: stripRomColorTags(m.shortDesc),
        level: m.level,
        hp: m.hp,
        maxHp: m.maxHp,
        isShop: m.aiFlags.includes('SHOPKEEPER'),
      })),
      items: room.items.map((i) => ({
        keyword: i.keywords.split(/\s+/)[0] ?? 'item',
        name: stripRomColorTags(i.shortDesc),
        isCorpse: i.templateId === 0 && i.itemType === 'CONTAINER',
      })),
      players: Array.from(room.players.values())
        .filter((p) => p.characterId !== player.characterId)
        .map((p) => ({
          name: p.name,
          level: p.level,
          characterClass: p.characterClass,
        })),
      ...(minimap !== undefined ? { minimap } : {}),
    });
  }

  public static broadcastRoomInfo(room: Room | undefined, world: World): void {
    if (!room) return;
    for (const p of room.players.values()) {
      this.emitRoomInfo(p, world);
    }
  }
}
