import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { AuditLogger } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import {
  dungeonTemplates,
  equipmentSets,
  factions,
  helpEntries,
  itemTemplates,
  mobTemplates,
  quests,
  recipes,
  roomSpawns,
  roomTemplates,
  scripts,
  socials,
  zones,
} from '../db/schema.js';
import type { SessionRouter } from '../states/ConnectionState.js';
import { CraftEditState } from '../states/CraftEditState.js';
import { DungeonEditState } from '../states/DungeonEditState.js';
import { FactionEditState } from '../states/FactionEditState.js';
import { HelpEditState, importCommandsToHelpEntries } from '../states/HelpEditState.js';
import { ItemEditState, MobEditState } from '../states/OlcEntityStates.js';
import { RoomEditState } from '../states/OlcStates.js';
import { PlayerEditState } from '../states/PlayerEditState.js';
import { QuestEditState } from '../states/QuestEditState.js';
import { ScriptEditState } from '../states/ScriptEditState.js';
import { SetEditState } from '../states/SetEditState.js';
import { ShopEditState } from '../states/ShopEditState.js';
import { SocialEditState } from '../states/SocialEditState.js';
import { ZoneEditState } from '../states/ZoneEditState.js';
import { sprintf } from '../utils/sprintf.js';
import type { LivePlayer } from '../world/Entities.js';
import { FactionManager } from '../world/FactionManager.js';
import { createLiveItemFromPrototype } from '../world/PlayerUtils.js';
import { Room } from '../world/Room.js';
import { SocialManager } from '../world/SocialManager.js';
import type { World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';

function isBuilder(player: LivePlayer): boolean {
  if (player.role === 'BUILDER' || player.role === 'ADMIN') return true;
  player.session.sendLine('{RYou do not have builder permissions.{x');
  return false;
}
function printItemStatDetails(
  player: LivePlayer,
  item: {
    templateId: number;
    shortDesc: string;
    keywords: string;
    longDesc: string;
    itemType: string;
    wearSlot?: string | null;
    setName?: string | null;
    properties: Record<string, unknown>;
  },
  zoneLabel?: string,
): void {
  const p = item.properties;
  const headerSuffix = zoneLabel ? ` (${zoneLabel})` : '';
  player.session.sendLine(`\r\n{Y=== Item Stat [Template #${item.templateId}]${headerSuffix} ==={x`);
  player.session.sendLine(`  {WName     :{x ${item.shortDesc}`);
  player.session.sendLine(`  {WKeywords :{x ${item.keywords}`);
  player.session.sendLine(`  {WLong Desc:{x ${item.longDesc}`);
  player.session.sendLine(
    `  {WType     :{x {C${item.itemType}{x  |  {WWear Slot:{x {C${item.wearSlot ?? 'NONE'}{x  |  {WValue:{x {Y${p.value ?? 0}g{x`,
  );
  player.session.sendLine(
    `  {WMin Level:{x ${p.minLevel ?? 1}  |  {WSoulbound:{x ${p.bound ? '{RYes{x' : 'No'}  |  {WSet:{x ${item.setName ?? 'None'}`,
  );

  const combatBits: string[] = [];
  if (p.damageDice) combatBits.push(`Damage: {R${p.damageDice}{x`);
  if (p.ac) combatBits.push(`AC: {G+${p.ac}{x`);
  if (p.hitroll) combatBits.push(`Hitroll: {C+${p.hitroll}{x`);
  if (p.damroll) combatBits.push(`Damroll: {C+${p.damroll}{x`);
  if (p.capacity) combatBits.push(`Capacity: {Y${p.capacity} items{x`);
  if (p.keyId) combatBits.push(`Key ID: {Y#${p.keyId}{x`);
  if (combatBits.length > 0) {
    player.session.sendLine(`  {WCombat   :{x ${combatBits.join('  |  ')}`);
  }

  const statKeys = [
    ['str', 'STR'],
    ['dex', 'DEX'],
    ['con', 'CON'],
    ['int', 'INT'],
    ['wis', 'WIS'],
    ['maxHp', 'MaxHP'],
    ['maxMana', 'MaxMana'],
    ['healHp', 'HealHP'],
    ['healMana', 'HealMana'],
  ] as const;
  const statMods = statKeys
    .filter(([k]) => typeof p[k] === 'number' && (p[k] as number) !== 0)
    .map(([k, label]) => `${label} ${(p[k] as number) > 0 ? '+' : ''}${p[k]}`);
  if (statMods.length > 0) {
    player.session.sendLine(`  {WModifiers:{x {G${statMods.join(', ')}{x`);
  }

  const magicBits: string[] = [];
  if (p.wearSpell) magicBits.push(`Wear Spell: {M${p.wearSpell}{x`);
  if (p.procSpell) magicBits.push(`Combat Proc: {M${p.procSpell}{x (${p.procChance ?? 15}%)`);
  if (Array.isArray(p.wearAffects) && p.wearAffects.length > 0) {
    magicBits.push(`Affects: {C${(p.wearAffects as string[]).join(', ')}{x`);
  }
  if (magicBits.length > 0) {
    player.session.sendLine(`  {WMagic    :{x ${magicBits.join('  |  ')}`);
  }

  if (p.isRelic || p.enhancementCount) {
    if (typeof p.enchantLevel === 'number' || typeof p.socketCount === 'number') {
      const enchantLvl = typeof p.enchantLevel === 'number' ? p.enchantLevel : 0;
      const maxEnch = Math.max(1, Math.floor((typeof p.minLevel === 'number' ? p.minLevel : 1) / 10));
      const sockCap = typeof p.socketCount === 'number' ? p.socketCount : 0;
      const sockGems = Array.isArray(p.socketedGems)
        ? (p.socketedGems as Array<{ name: string }>).map((g) => g.name).join(', ')
        : '';
      player.session.sendLine(
        `  {WEnchant  :{x {M+${enchantLvl}/${maxEnch}{x  |  {WSockets:{x {C${sockCap}{x ${sockGems ? `[${sockGems}]` : ''}`,
      );
    }
    const metaBits: string[] = [];
    if (p.isRelic) {
      metaBits.push(
        `{MSoul-Forged Relic{x (Base: ${p.relicBaseDice ?? 'N/A'}, +${p.relicBaseHitroll ?? 0} Hit / +${p.relicBaseDamroll ?? 0} Dam)`,
      );
    }
    if (p.enhancementCount) {
      metaBits.push(`{GEnhancements: +${p.enhancementCount}/3{x`);
    }
    player.session.sendLine(`  {WUpgrades :{x ${metaBits.join('  |  ')}`);
  }
}

export function registerOlcCommands(registry: CommandRegistry, router: SessionRouter): void {
  registry.register(
    'pedit',
    (player, args, world) => {
      if (player.role !== 'ADMIN') {
        player.session.sendLine('{ROnly ADMIN accounts can use pedit.{x');
        return;
      }

      const kw = args.trim().toLowerCase();
      const target = !kw
        ? player
        : Array.from(world.players.values()).find((p) => p.name.toLowerCase().startsWith(kw));

      if (!target) {
        player.session.sendLine(`Online player '${args.trim()}' not found.`);
        return;
      }

      router.setState(player.session, new PlayerEditState(router, player, target));
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'dlist',
    (player, _args, world) => {
      if (!isBuilder(player)) return;
      player.session.sendLine('\r\n{Y=== Configured Instanced Dungeons & Raids ==={x');
      if (world.dungeonPrototypes.size === 0) {
        player.session.sendLine('  No dungeons or raids created yet. Use `dedit create <name>`.');
        return;
      }
      for (const d of world.dungeonPrototypes.values()) {
        const modeInfo =
          d.generationMode === 'DYNAMIC'
            ? `DYNAMIC (${d.roomCount} rooms)`
            : `HANDCRAFTED (#${d.startRoomId ?? '?'} -> #${d.endRoomId ?? '?'})`;
        player.session.sendLine(
          `  [{G#${d.id}{x] [${d.dungeonType.padEnd(7)}] {W${d.name.padEnd(24)}{x | Lvl ${d.minLevel}-${d.maxLevel} | Max ${d.maxPlayers}p | ${modeInfo}`,
        );
      }
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'dedit',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      if (!args) return player.session.sendLine('Usage: `dedit <dungeonId>` or `dedit create <name>`');

      const parts = args.trim().split(/\s+/);
      if (parts[0].toLowerCase() === 'create') {
        const name = parts.slice(1).join(' ').trim() || 'Forgotten Vault';
        const [created] = await db
          .insert(dungeonTemplates)
          .values({
            name,
            dungeonType: 'DUNGEON',
            scaleToParty: true,
            minLevel: 1,
            maxLevel: 50,
            maxPlayers: 5,
            generationMode: 'DYNAMIC',
            roomCount: 8,
            trashMobIds: [],
            cooldownMinutes: 30,
          })
          .returning();

        world.dungeonPrototypes.set(created.id, created);
        router.setState(player.session, new DungeonEditState(router, player, created));
        return;
      }

      const id = Number.parseInt(parts[0], 10);
      const existing = !Number.isNaN(id) ? world.dungeonPrototypes.get(id) : undefined;
      if (!existing) {
        player.session.sendLine(`Dungeon #${parts[0]} not found. Use \`dlist\` or \`dedit create <name>\`.`);
        return;
      }

      router.setState(player.session, new DungeonEditState(router, player, existing));
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'ddel',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const id = Number.parseInt(args, 10);
      const target = world.dungeonPrototypes.get(id);
      if (Number.isNaN(id) || !target) return player.session.sendLine('Usage: `ddel <dungeonId>`');

      const snapshot = structuredClone({ ...target });
      await db.delete(dungeonTemplates).where(eq(dungeonTemplates.id, id));
      world.dungeonPrototypes.delete(id);

      await AuditLogger.log({
        actorName: player.name,
        actorRole: player.role,
        category: 'OLC',
        action: 'DELETE_DUNGEON',
        targetType: 'DUNGEON',
        targetId: id,
        summary: `Deleted Dungeon/Raid #${id} (${target.name})`,
        beforeSnapshot: snapshot,
      });
      player.session.sendLine(`{YDeleted Dungeon/Raid #${id}.${'{x'}`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'setlist',
    async (player) => {
      if (!isBuilder(player)) return;
      const rows = await db.select().from(equipmentSets);
      player.session.sendLine('\r\n{Y=== Equipment Sets ==={x');
      for (const s of rows) {
        player.session.sendLine(
          `  [{G#${s.id}{x] ${s.name.padEnd(18)} (${s.displayName}) — ${s.tiers.length} tier(s)`,
        );
      }
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'setedit',
    async (player, args) => {
      if (!isBuilder(player)) return;
      if (!args) return player.session.sendLine('Usage: setedit <setId|setName> or setedit create <setName>');

      const parts = args.trim().split(/\s+/);
      if (parts[0].toLowerCase() === 'create') {
        const setName = parts[1] || `CustomSet_${Date.now().toString().slice(-4)}`;
        const [created] = await db
          .insert(equipmentSets)
          .values({
            name: setName,
            displayName: `{Y${setName}{x`,
            tiers: [{ piecesRequired: 2, ac: 2, hitroll: 1, damroll: 1 }],
          })
          .returning();
        router.world.equipmentSets.set(created.name.toLowerCase(), created);
        router.setState(player.session, new SetEditState(router, player, created));
        return;
      }

      const numId = Number.parseInt(parts[0], 10);
      const [found] = !Number.isNaN(numId)
        ? await db.select().from(equipmentSets).where(eq(equipmentSets.id, numId))
        : await db.select().from(equipmentSets).where(eq(equipmentSets.name, parts[0]));

      if (!found)
        return player.session.sendLine(`Equipment set '${parts[0]}' not found. Use 'setedit create <name>'.`);
      router.setState(player.session, new SetEditState(router, player, found));
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'setdel',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const id = Number.parseInt(args, 10);
      if (Number.isNaN(id)) return player.session.sendLine('Usage: setdel <setId>');
      const [deleted] = await db.delete(equipmentSets).where(eq(equipmentSets.id, id)).returning();
      if (deleted) world.equipmentSets.delete(deleted.name.toLowerCase());
      player.session.sendLine(`{YDeleted Equipment Set #${id}.{x`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'rclone',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const srcId = Number.parseInt(args, 10) || player.roomId;
      const src = world.rooms.get(srcId);
      if (!src) return player.session.sendLine('Usage: rclone [sourceRoomId]');

      const [created] = await db
        .insert(roomTemplates)
        .values({
          zoneId: src.zoneId,
          title: src.title,
          description: src.description,
          exits: {},
          flags: [...src.flags],
        })
        .returning();

      const clonedRoom = new Room(created);
      world.rooms.set(clonedRoom.id, clonedRoom);
      player.session.sendLine(`{GCloned Room #${srcId} -> new Room #${clonedRoom.id}.${'{x'}`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'mclone',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const srcId = Number.parseInt(args, 10);
      const src = world.mobPrototypes.get(srcId);
      if (Number.isNaN(srcId) || !src) return player.session.sendLine('Usage: mclone <sourceMobId>');

      const [created] = await db
        .insert(mobTemplates)
        .values({
          zoneId: src.zoneId,
          keywords: src.keywords,
          shortDesc: src.shortDesc,
          longDesc: src.longDesc,
          level: src.level,
          maxHp: src.maxHp,
          damageDice: src.damageDice,
          expReward: src.expReward,
          goldReward: src.goldReward,
          aiFlags: [...src.aiFlags],
        })
        .returning();

      world.mobPrototypes.set(created.id, created);

      const [spawnRow] = await db
        .insert(roomSpawns)
        .values({
          roomId: player.roomId,
          kind: 'MOB',
          templateId: created.id,
          maxRoom: 1,
          maxWorld: null,
        })
        .returning();
      world.roomSpawns.set(spawnRow.id, spawnRow);
      world.rebuildSpawnIndex();

      player.session.sendLine(
        `{GCloned Mob #${srcId} -> new Mob #${created.id} (spawn added to Room #${player.roomId}).{x`,
      );
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'oclone',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const srcId = Number.parseInt(args, 10);
      const src = world.itemPrototypes.get(srcId);
      if (Number.isNaN(srcId) || !src) return player.session.sendLine('Usage: oclone <sourceItemId>');

      const [created] = await db
        .insert(itemTemplates)
        .values({
          zoneId: src.zoneId,
          keywords: src.keywords,
          shortDesc: src.shortDesc,
          longDesc: src.longDesc,
          itemType: src.itemType,
          wearSlot: src.wearSlot,
          properties: structuredClone(src.properties),
        })
        .returning();

      world.itemPrototypes.set(created.id, created);
      player.session.sendLine(`{GCloned Item #${srcId} -> new Item #${created.id}.${'{x'}`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );
  registry.register(
    'mset',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const parts = args.trim().split(/\s+/);
      if (parts.length < 3) {
        player.session.sendLine('Usage: mset <mobKeyword> <field> <value>');
        player.session.sendLine(
          'Fields: level | hp | maxhp | dice | exp | gold | short | long | keywords | flag',
        );
        return;
      }

      const mobKw = parts[0].toLowerCase();
      const field = parts[1].toLowerCase();
      const rawVal = parts.slice(2).join(' ');

      const room = world.rooms.get(player.roomId);
      const mob = room
        ? Array.from(room.mobs.values()).find((m) =>
            m.keywords
              .toLowerCase()
              .split(/\s+/)
              .some((k) => k.startsWith(mobKw)),
          )
        : undefined;

      if (!mob) {
        player.session.sendLine(`No mob matching '${parts[0]}' found in this room.`);
        return;
      }

      if (field === 'level') {
        const n = Number.parseInt(rawVal, 10);
        if (Number.isNaN(n) || n < 1) return player.session.sendLine('Level must be >= 1.');
        mob.level = n;
      } else if (field === 'hp') {
        const n = Number.parseInt(rawVal, 10);
        if (Number.isNaN(n) || n < 1) return player.session.sendLine('HP must be >= 1.');
        mob.hp = n;
        if (mob.hp > mob.maxHp) mob.maxHp = mob.hp;
      } else if (field === 'maxhp') {
        const n = Number.parseInt(rawVal, 10);
        if (Number.isNaN(n) || n < 1) return player.session.sendLine('MaxHP must be >= 1.');
        mob.maxHp = n;
        mob.hp = n;
      } else if (field === 'dice') {
        mob.damageDice = rawVal;
      } else if (field === 'exp') {
        const n = Number.parseInt(rawVal, 10);
        if (Number.isNaN(n) || n < 0) return player.session.sendLine('EXP must be >= 0.');
        mob.expReward = n;
      } else if (field === 'gold') {
        const n = Number.parseInt(rawVal, 10);
        if (Number.isNaN(n) || n < 0) return player.session.sendLine('Gold must be >= 0.');
        mob.goldReward = n;
      } else if (field === 'short') {
        mob.shortDesc = rawVal;
      } else if (field === 'long') {
        mob.longDesc = rawVal;
      } else if (field === 'keywords') {
        mob.keywords = rawVal;
      } else if (field === 'flag') {
        const up = rawVal.toUpperCase();
        mob.aiFlags = mob.aiFlags.includes(up) ? mob.aiFlags.filter((f) => f !== up) : [...mob.aiFlags, up];
      } else {
        player.session.sendLine(
          'Valid fields: level | hp | maxhp | dice | exp | gold | short | long | keywords | flag',
        );
        return;
      }

      await AuditLogger.log({
        actorName: player.name,
        actorRole: player.role,
        category: 'OLC',
        action: 'MSET',
        targetType: 'MOB',
        targetId: mob.templateId,
        summary: `mset ${mob.shortDesc} ${field} -> ${rawVal}`,
      });

      player.session.sendLine(`{GUpdated live mob ${mob.shortDesc} (${field} = ${rawVal}).{x`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'oset',
    async (player, args) => {
      if (!isBuilder(player)) return;
      const parts = args.trim().split(/\s+/);
      if (parts.length < 3) {
        player.session.sendLine('Usage: oset <inventoryItemKeyword> <field> <value>');
        player.session.sendLine(
          'Fields: short | long | keywords | type | slot | set | prop <key> <val|none> | spell <name|none> | proc <spell|none> [chance]',
        );
        return;
      }

      const itemKw = parts[0].toLowerCase();
      const field = parts[1].toLowerCase();
      const rawVal = parts.slice(2).join(' ');

      // Targets ONLY items currently in the builder's inventory
      const item = player.inventory.find((i) =>
        i.keywords
          .toLowerCase()
          .split(/\s+/)
          .some((k) => k.startsWith(itemKw)),
      );

      if (!item) {
        player.session.sendLine(`No item matching '${parts[0]}' found in your inventory.`);
        return;
      }

      if (field === 'short') {
        item.shortDesc = rawVal;
      } else if (field === 'long') {
        item.longDesc = rawVal;
      } else if (field === 'keywords') {
        item.keywords = rawVal;
      } else if (field === 'type') {
        const up = rawVal.toUpperCase() as typeof item.itemType;
        if (!['WEAPON', 'ARMOR', 'CONSUMABLE', 'CONTAINER', 'KEY', 'MISC'].includes(up)) {
          return player.session.sendLine('Valid types: WEAPON | ARMOR | CONSUMABLE | CONTAINER | KEY | MISC');
        }
        item.itemType = up;
      } else if (field === 'slot') {
        item.wearSlot = rawVal.toLowerCase() === 'none' ? null : rawVal.toUpperCase();
      } else if (field === 'set') {
        item.setName = rawVal.toLowerCase() === 'none' ? null : rawVal.trim();
      } else if (field === 'prop') {
        const [propKey, ...propRest] = parts.slice(2);
        const propRaw = propRest.join(' ');
        if (!propKey || !propRaw) {
          return player.session.sendLine('Usage: oset <item> prop <key> <value|none>');
        }
        if (propRaw.toLowerCase() === 'none') {
          delete item.properties[propKey];
        } else if (!Number.isNaN(Number(propRaw))) {
          item.properties[propKey] = Number(propRaw);
        } else if (propRaw.toLowerCase() === 'true' || propRaw.toLowerCase() === 'false') {
          item.properties[propKey] = propRaw.toLowerCase() === 'true';
        } else {
          item.properties[propKey] = propRaw;
        }
      } else if (field === 'spell') {
        if (rawVal.toLowerCase() === 'none') delete item.properties.wearSpell;
        else item.properties.wearSpell = rawVal.toLowerCase();
      } else if (field === 'proc') {
        const procParts = parts.slice(2);
        if (procParts[0].toLowerCase() === 'none') {
          delete item.properties.procSpell;
          delete item.properties.procChance;
        } else {
          const maybeNum = Number.parseInt(procParts[procParts.length - 1], 10);
          const hasNum = !Number.isNaN(maybeNum) && procParts.length >= 2;
          item.properties.procSpell = (
            hasNum ? procParts.slice(0, -1).join(' ') : procParts.join(' ')
          ).toLowerCase();
          item.properties.procChance = Math.min(75, Math.max(1, hasNum ? maybeNum : 15));
        }
      } else {
        player.session.sendLine(
          'Valid fields: short | long | keywords | type | slot | set | prop | spell | proc',
        );
        return;
      }

      await AuditLogger.log({
        actorName: player.name,
        actorRole: player.role,
        category: 'OLC',
        action: 'OSET',
        targetType: 'ITEM',
        targetId: item.templateId,
        summary: `oset ${item.shortDesc} ${field} -> ${rawVal}`,
      });

      player.session.sendLine(`{GUpdated inventory item ${item.shortDesc} (${field} = ${rawVal}).{x`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'redit',
    (player, _args, world) => {
      if (!isBuilder(player)) return;
      const room = world.rooms.get(player.roomId);
      if (room) router.setState(player.session, new RoomEditState(router, player, room));
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'medit',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      if (args === 'create') {
        const room = world.rooms.get(player.roomId);
        const [created] = await db
          .insert(mobTemplates)
          .values({
            zoneId: room?.zoneId ?? 1,
            keywords: 'new mob',
            shortDesc: 'a newly created mob',
            longDesc: 'A newly created mob stands here.',
          })
          .returning();
        world.mobPrototypes.set(created.id, created);

        const [spawnRow] = await db
          .insert(roomSpawns)
          .values({
            roomId: player.roomId,
            kind: 'MOB',
            templateId: created.id,
            maxRoom: 1,
            maxWorld: null,
          })
          .returning();
        world.roomSpawns.set(spawnRow.id, spawnRow);
        world.rebuildSpawnIndex();

        router.setState(player.session, new MobEditState(router, player, created));
        return;
      }
      const proto = world.mobPrototypes.get(Number.parseInt(args, 10));
      if (!proto) return player.session.sendLine('Usage: medit <mobId> or medit create');
      router.setState(player.session, new MobEditState(router, player, proto));
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'oedit',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      if (args === 'create') {
        const room = world.rooms.get(player.roomId);
        const [created] = await db
          .insert(itemTemplates)
          .values({
            zoneId: room?.zoneId ?? 1,
            keywords: 'new item',
            shortDesc: 'a newly forged item',
            longDesc: 'A newly forged item rests on the ground.',
          })
          .returning();
        world.itemPrototypes.set(created.id, created);
        router.setState(player.session, new ItemEditState(router, player, created));
        return;
      }
      const proto = world.itemPrototypes.get(Number.parseInt(args, 10));
      if (!proto) return player.session.sendLine('Usage: oedit <itemId> or oedit create');
      router.setState(player.session, new ItemEditState(router, player, proto));
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'oload',
    (player, args, world) => {
      if (!isBuilder(player)) return;
      const proto = world.itemPrototypes.get(Number.parseInt(args, 10));
      if (!proto) return player.session.sendLine('Usage: oload <itemId>');
      player.inventory.push(createLiveItemFromPrototype(proto));
      player.session.sendLine(`{GLoaded ${proto.shortDesc} into your inventory.{x`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'zreset',
    (player, args, world) => {
      if (!isBuilder(player)) return;
      const arg = args.trim();
      if (arg) {
        const zoneId = arg === '.' ? world.rooms.get(player.roomId)?.zoneId : Number.parseInt(arg, 10);
        if (!zoneId) {
          player.session.sendLine('Zone not found.');
          return;
        }
        if (Number.isNaN(zoneId) || !world.zones.has(zoneId)) {
          player.session.sendLine('Usage: `zreset [zoneId]` (omit zoneId to refresh all zones)');
          return;
        }
        const count = world.resetZone(zoneId);
        player.session.sendLine(
          `{GZone #${zoneId} (${world.zones.get(zoneId)?.name}) refreshed (${count} new spawns).{x`,
        );
        return;
      }
      world.resetWorld();
      player.session.sendLine('{GAll world zone spawns refreshed.{x');
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );
  registry.register(
    'zlist',
    (player, _args, world) => {
      if (!isBuilder(player)) return;
      player.session.sendLine('\r\n{Y=== Zones ==={x');
      for (const z of world.zones.values()) {
        player.session.sendLine(
          `  [{G#${z.id}{x] ${z.name} (Lvls ${z.minLevel}-${z.maxLevel}, Reset: ${z.resetIntervalMinutes}m)`,
        );
      }
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'zedit',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      if (args === 'create') {
        const [created] = await db
          .insert(zones)
          .values({
            name: 'New Uncharted Zone',
            resetIntervalMinutes: 15,
            minLevel: 1,
            maxLevel: 50,
          })
          .returning();
        world.zones.set(created.id, created);
        router.setState(player.session, new ZoneEditState(router, player, created));
        return;
      }
      const room = world.rooms.get(player.roomId);
      const targetId = args ? Number.parseInt(args, 10) : (room?.zoneId ?? 1);
      const zone = world.zones.get(targetId);
      if (!zone) return player.session.sendLine('Usage: zedit [zoneId] or zedit create');
      router.setState(player.session, new ZoneEditState(router, player, zone));
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );
  registry.register(
    'mspawn',
    (player, args, world) => {
      if (!isBuilder(player)) return;
      const proto = world.mobPrototypes.get(Number.parseInt(args, 10));
      if (!proto) return player.session.sendLine('Usage: mspawn <mobId>');

      const room = world.rooms.get(player.roomId);
      if (!room) return;

      const instanceId = randomUUID();
      room.mobs.set(instanceId, {
        instanceId,
        templateId: proto.id,
        keywords: proto.keywords,
        shortDesc: proto.shortDesc,
        longDesc: proto.longDesc,
        level: proto.level,
        hp: proto.maxHp,
        maxHp: proto.maxHp,
        damageDice: proto.damageDice,
        expReward: proto.expReward,
        goldReward: proto.goldReward,
        aiFlags: [...proto.aiFlags],
        roomId: room.id,
      });

      player.session.sendLine(`{GSpawned ${proto.shortDesc} into the room.{x`);
      room.broadcast(`${proto.shortDesc} appears in a puff of smoke.`, player.characterId);
    },
    ['mload'],
    { category: 'OLC / Admin', builderOnly: true },
  );
  // --- LISTING PROTOTYPES (zone | all) ---
  const resolveTargetZoneId = (player: LivePlayer, args: string, world: World): number | null => {
    const trimmed = args.trim();
    if (!trimmed) {
      const currentRoom = world.rooms.get(player.roomId);
      if (!currentRoom) {
        player.session.sendLine('Could not determine your current zone.');
        return null;
      }
      return currentRoom.zoneId;
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (Number.isNaN(parsed) || !world.zones.has(parsed)) {
      player.session.sendLine(`Zone #${trimmed} does not exist. Use \`zlist\` to view valid Zone IDs.`);
      return null;
    }
    return parsed;
  };

  registry.register(
    'rlist',
    (player, args, world) => {
      if (!isBuilder(player)) return;
      const targetZoneId = resolveTargetZoneId(player, args, world);
      if (targetZoneId === null) return;

      const zoneName = world.zones.get(targetZoneId)?.name ?? `Zone #${targetZoneId}`;
      const rooms = Array.from(world.rooms.values())
        .filter((r) => r.id > 0 && r.zoneId === targetZoneId)
        .sort((a, b) => a.id - b.id);

      const lines: string[] = [
        sprintf('\r\n{Y=== Rooms in Zone #%d: %s (%d total) ==={x', targetZoneId, zoneName, rooms.length),
      ];
      for (const r of rooms) {
        lines.push(sprintf('  [{G#%-4d{x] %-34.34s {D[%s]{x', r.id, `{W${r.title}{x`, r.flags.join(', ')));
      }
      player.session.sendPaged(lines);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'mlist',
    (player, args, world) => {
      if (!isBuilder(player)) return;
      const targetZoneId = resolveTargetZoneId(player, args, world);
      if (targetZoneId === null) return;

      const zoneName = world.zones.get(targetZoneId)?.name ?? `Zone #${targetZoneId}`;
      const mobs = Array.from(world.mobPrototypes.values())
        .filter((m) => m.zoneId === targetZoneId)
        .sort((a, b) => a.id - b.id);

      const lines: string[] = [
        sprintf(
          '\r\n{Y=== Mob Templates in Zone #%d: %s (%d total) ==={x',
          targetZoneId,
          zoneName,
          mobs.length,
        ),
      ];
      for (const m of mobs) {
        lines.push(
          sprintf(
            '  [{G#%-4d{x] Lvl %2d | %-32.32s {D(%s){x',
            m.id,
            m.level,
            `{W${m.shortDesc}{x`,
            m.keywords,
          ),
        );
      }
      player.session.sendPaged(lines);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'olist',
    (player, args, world) => {
      if (!isBuilder(player)) return;
      const targetZoneId = resolveTargetZoneId(player, args, world);
      if (targetZoneId === null) return;

      const zoneName = world.zones.get(targetZoneId)?.name ?? `Zone #${targetZoneId}`;
      const items = Array.from(world.itemPrototypes.values())
        .filter((it) => it.zoneId === targetZoneId)
        .sort((a, b) => a.id - b.id);

      const lines: string[] = [
        sprintf(
          '\r\n{Y=== Item Templates in Zone #%d: %s (%d total) ==={x',
          targetZoneId,
          zoneName,
          items.length,
        ),
      ];
      for (const it of items) {
        lines.push(
          sprintf(
            '  [{G#%-4d{x] [%-10.10s] %-32.32s {D(%s){x',
            it.id,
            it.itemType,
            `{W${it.shortDesc}{x`,
            it.keywords,
          ),
        );
      }
      player.session.sendPaged(lines);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'resets',
    (player, args, world) => {
      if (!isBuilder(player)) return;
      const targetZoneId = resolveTargetZoneId(player, args, world);
      if (targetZoneId === null) return;

      const zoneName = world.zones.get(targetZoneId)?.name ?? `Zone #${targetZoneId}`;
      const zoneRoomIds = new Set(
        Array.from(world.rooms.values())
          .filter((r) => r.id > 0 && r.zoneId === targetZoneId)
          .map((r) => r.id),
      );

      const spawns = Array.from(world.roomSpawns.values())
        .filter((sp) => zoneRoomIds.has(sp.roomId))
        .sort((a, b) => a.roomId - b.roomId || a.id - b.id);

      const lines: string[] = [
        sprintf(
          '\r\n{Y=== Zone Resets for Zone #%d: %s (%d spawn rules) ==={x',
          targetZoneId,
          zoneName,
          spawns.length,
        ),
      ];

      if (spawns.length === 0) {
        lines.push('  {DNo mob or ground item spawn rules configured in this zone.{x');
      }

      for (const sp of spawns) {
        const roomTitle = world.rooms.get(sp.roomId)?.title ?? `Room #${sp.roomId}`;
        const maxW = sp.maxWorld !== null && sp.maxWorld !== undefined ? String(sp.maxWorld) : 'Inf';
        const rate = sp.loadChance ?? 100;

        if (sp.kind === 'MOB') {
          const mobName =
            world.mobPrototypes.get(sp.templateId)?.shortDesc ?? `Unknown Mob #${sp.templateId}`;
          lines.push(
            sprintf(
              '  {C[M]{x Mob {G#%-4d{x %-28.28s -> Room {W#%-4d{x (%s) {D[Room:%d Zone:%s %d%%]{x',
              sp.templateId,
              mobName,
              sp.roomId,
              roomTitle,
              sp.maxRoom,
              maxW,
              rate,
            ),
          );
          for (const load of sp.mobLoads ?? []) {
            const itemName =
              world.itemPrototypes.get(load.itemTemplateId)?.shortDesc ??
              `Unknown Item #${load.itemTemplateId}`;
            const tag = load.location === 'EQUIP' ? '{M[E]{x' : '{Y[I]{x';
            lines.push(
              sprintf(
                '      %s Item {G#%-4d{x %-30.30s {D(%s | %d%% load){x',
                tag,
                load.itemTemplateId,
                itemName,
                load.location,
                load.loadChance,
              ),
            );
          }
        } else {
          const itemName =
            world.itemPrototypes.get(sp.templateId)?.shortDesc ?? `Unknown Item #${sp.templateId}`;
          lines.push(
            sprintf(
              '  {g[O]{x Obj {G#%-4d{x %-28.28s -> Room {W#%-4d{x (%s) {D[Room:%d Zone:%s %d%%]{x',
              sp.templateId,
              itemName,
              sp.roomId,
              roomTitle,
              sp.maxRoom,
              maxW,
              rate,
            ),
          );
        }
      }

      // Also list default doors in this zone that reset to CLOSED / LOCKED
      const doorLines: string[] = [];
      const sortedRooms = Array.from(world.rooms.values())
        .filter((r) => r.id > 0 && r.zoneId === targetZoneId)
        .sort((a, b) => a.id - b.id);
      for (const r of sortedRooms) {
        for (const [dir, ex] of Object.entries(r.exits)) {
          if (ex.doorFlags?.includes('DOOR')) {
            const keyNote = ex.keyItemId ? ` (Key #${ex.keyItemId})` : '';
            doorLines.push(
              sprintf(
                '  {y[D]{x Room {W#%-4d{x %-6s -> Room #%-4d {D[%s]%s{x',
                r.id,
                dir,
                ex.targetRoomId,
                ex.doorFlags.join(', '),
                keyNote,
              ),
            );
          }
        }
      }

      if (doorLines.length > 0) {
        lines.push('\r\n{Y--- Zone Door Resets ---{x');
        lines.push(...doorLines);
      }

      player.session.sendPaged(lines);
    },
    ['resetlist'],
    { category: 'OLC / Admin', builderOnly: true },
  );

  // --- SAFE PROTOTYPE DELETION ---
  registry.register(
    'rdel',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const id = Number.parseInt(args, 10);
      const target = world.rooms.get(id);
      if (Number.isNaN(id) || !target) return player.session.sendLine('Usage: rdel <roomId>');
      if (id === 1) return player.session.sendLine('{RCannot delete Room #1.{x');

      const snapshot = structuredClone({
        zoneId: target.zoneId,
        title: target.title,
        description: target.description,
        exits: target.exits,
        flags: target.flags,
      });

      await db.delete(roomTemplates).where(eq(roomTemplates.id, id));
      world.rooms.delete(id);
      await AuditLogger.log({
        actorName: player.name,
        actorRole: player.role,
        category: 'OLC',
        action: 'DELETE_ROOM',
        targetType: 'ROOM',
        targetId: id,
        summary: `Deleted Room #${id} (${target.title})`,
        beforeSnapshot: snapshot,
      });
      player.session.sendLine(`{YDeleted Room #${id}.{x`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'mdel',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const id = Number.parseInt(args, 10);
      const target = world.mobPrototypes.get(id);
      if (Number.isNaN(id) || !target) return player.session.sendLine('Usage: mdel <mobId>');

      const snapshot = structuredClone({ ...target });
      await db.delete(mobTemplates).where(eq(mobTemplates.id, id));
      world.mobPrototypes.delete(id);
      await AuditLogger.log({
        actorName: player.name,
        actorRole: player.role,
        category: 'OLC',
        action: 'DELETE_MOB',
        targetType: 'MOB',
        targetId: id,
        summary: `Deleted Mob #${id} (${target.shortDesc})`,
        beforeSnapshot: snapshot,
      });
      player.session.sendLine(`{YDeleted Mob #${id}.{x`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'odel',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const id = Number.parseInt(args, 10);
      const target = world.itemPrototypes.get(id);
      if (Number.isNaN(id) || !target) return player.session.sendLine('Usage: odel <itemId>');

      const snapshot = structuredClone({ ...target });
      await db.delete(itemTemplates).where(eq(itemTemplates.id, id));
      world.itemPrototypes.delete(id);
      await AuditLogger.log({
        actorName: player.name,
        actorRole: player.role,
        category: 'OLC',
        action: 'DELETE_ITEM',
        targetType: 'ITEM',
        targetId: id,
        summary: `Deleted Item #${id} (${target.shortDesc})`,
        beforeSnapshot: snapshot,
      });
      player.session.sendLine(`{YDeleted Item #${id}.{x`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'qlist',
    (player, _args, world) => {
      if (!isBuilder(player)) return;
      player.session.sendLine('\r\n{Y=== Quests ==={x');
      for (const q of world.quests.values()) {
        player.session.sendLine(
          `  [{G#${q.id}{x] ${q.name} (Giver: Mob #${q.giverMobId ?? 'none'}, ${q.questType} x${q.targetCount})`,
        );
      }
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'qedit',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      if (args === 'create') {
        const [created] = await db
          .insert(quests)
          .values({
            name: 'A New Errand',
            targetId: 1,
            targetCount: 1,
            introText: 'Brave adventurer, could you lend me a hand?',
            progressText: 'Have you finished the task yet?',
            completeText: 'Well done! Take this reward.',
          })
          .returning();
        world.quests.set(created.id, created);
        router.setState(player.session, new QuestEditState(router, player, created));
        return;
      }
      const q = world.quests.get(Number.parseInt(args, 10));
      if (!q) return player.session.sendLine('Usage: qedit <questId> or qedit create');
      router.setState(player.session, new QuestEditState(router, player, q));
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'qdel',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const id = Number.parseInt(args, 10);
      if (Number.isNaN(id) || !world.quests.has(id)) return player.session.sendLine('Usage: qdel <questId>');
      await db.delete(quests).where(eq(quests.id, id));
      world.quests.delete(id);
      player.session.sendLine(`{YDeleted Quest #${id}.{x`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );
  registry.register(
    'clist',
    (player, _args, world) => {
      if (!isBuilder(player)) return;
      player.session.sendLine('\r\n{Y=== Crafting Recipes ==={x');
      for (const r of world.recipes.values()) {
        player.session.sendLine(
          `  [{G#${r.id}{x] ${r.name} -> Item #${r.resultItemId} (Station: ${r.stationFlag ?? 'ANY'})`,
        );
      }
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'cedit',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      if (args === 'create') {
        const firstItemId = world.itemPrototypes.keys().next().value ?? 1;
        const [created] = await db
          .insert(recipes)
          .values({
            name: 'New Crafted Item',
            resultItemId: firstItemId,
            resultCount: 1,
          })
          .returning();
        world.recipes.set(created.id, created);
        router.setState(player.session, new CraftEditState(router, player, created));
        return;
      }
      const r = world.recipes.get(Number.parseInt(args, 10));
      if (!r) return player.session.sendLine('Usage: cedit <recipeId> or cedit create');
      router.setState(player.session, new CraftEditState(router, player, r));
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'cdel',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const id = Number.parseInt(args, 10);
      if (Number.isNaN(id) || !world.recipes.has(id))
        return player.session.sendLine('Usage: cdel <recipeId>');
      await db.delete(recipes).where(eq(recipes.id, id));
      world.recipes.delete(id);
      player.session.sendLine(`{YDeleted Recipe #${id}.{x`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );
  registry.register(
    'goto',
    (player, args, world) => {
      if (!isBuilder(player)) return;
      const roomId = Number.parseInt(args.trim(), 10);
      if (Number.isNaN(roomId)) {
        player.session.sendLine('Usage: goto <roomId>');
        return;
      }

      const destRoom = world.rooms.get(roomId);
      if (!destRoom) {
        player.session.sendLine(`{RRoom #${roomId} does not exist.{x`);
        return;
      }

      const currentRoom = world.rooms.get(player.roomId);
      currentRoom?.players.delete(player.characterId);
      currentRoom?.broadcast(`{D${player.name} vanishes in a swirl of arcane smoke.{x`, player.characterId);

      player.targetId = undefined;
      player.roomId = destRoom.id;
      destRoom.players.set(player.characterId, player);
      destRoom.broadcast(`{D${player.name} appears in a swirl of arcane smoke.{x`, player.characterId);

      registry.handleLook(player, world);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'setlevel',
    (player, args, world) => {
      if (!isBuilder(player)) return;
      const parts = args.trim().split(/\s+/);
      const targetName = parts.length >= 2 ? parts[0].toLowerCase() : player.name.toLowerCase();
      const newLevel = Number.parseInt(parts.length >= 2 ? parts[1] : parts[0], 10);

      if (Number.isNaN(newLevel) || newLevel < 1 || newLevel > 50) {
        player.session.sendLine('Usage: setlevel [playerName] <1-50>');
        return;
      }

      const target = Array.from(world.players.values()).find((p) =>
        p.name.toLowerCase().startsWith(targetName),
      );
      if (!target) {
        player.session.sendLine('Player not found online.');
        return;
      }

      const levelDiff = newLevel - target.level;
      target.level = newLevel;
      target.maxHp = Math.max(50, target.maxHp + levelDiff * 15);
      target.hp = target.maxHp;
      target.maxMana = Math.max(30, target.maxMana + levelDiff * 10);
      target.mana = target.maxMana;
      target.exp = (newLevel - 1) * 100;

      player.session.sendLine(`{GSet ${target.name} to Level ${newLevel}.{x`);
      if (target.characterId !== player.characterId) {
        target.session.sendLine(`{YAn immortal has set your level to ${newLevel}!{x`);
      }
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'stat',
    (player, args, world) => {
      if (!isBuilder(player)) return;
      const kw = args.trim().toLowerCase();
      const room = world.rooms.get(player.roomId);
      if (!room) return;

      if (!kw || kw === 'room') {
        player.session.sendLine(`\r\n{Y=== Room Stat [#${room.id}] ==={x`);
        player.session.sendLine(`  Zone: #${room.zoneId} | Title: ${room.title}`);
        player.session.sendLine(`  Flags: [${room.flags.join(', ')}]`);
        player.session.sendLine(`  Exits: ${JSON.stringify(room.exits)}`);
        player.session.sendLine(
          `  Mobs: ${room.mobs.size} | Players: ${room.players.size} | Items: ${room.items.length}`,
        );
        return;
      }

      // 1. Check players in room
      const targetPlayer = Array.from(room.players.values()).find((p) => p.name.toLowerCase().startsWith(kw));
      if (targetPlayer) {
        player.session.sendLine(
          `\r\n{Y=== Player Stat [${targetPlayer.name} #${targetPlayer.characterId}] ==={x`,
        );
        player.session.sendLine(
          `  Class: ${targetPlayer.characterClass} | Level: ${targetPlayer.level} | Role: ${targetPlayer.role}`,
        );
        player.session.sendLine(
          `  HP: ${targetPlayer.hp}/${targetPlayer.maxHp} | Mana: ${targetPlayer.mana}/${targetPlayer.maxMana} | Moves: ${targetPlayer.moves}/${targetPlayer.maxMoves}`,
        );
        player.session.sendLine(
          `  Stats: ${JSON.stringify(targetPlayer.stats)} | EXP: ${targetPlayer.exp} | Gold: ${targetPlayer.gold}`,
        );
        player.session.sendLine(`  Flags: ${JSON.stringify(targetPlayer.flags)}`);
        return;
      }

      // 2. Check live mobs in room
      const targetMob = Array.from(room.mobs.values()).find((m) =>
        m.keywords
          .toLowerCase()
          .split(/\s+/)
          .some((k) => k.startsWith(kw)),
      );
      if (targetMob) {
        player.session.sendLine(`\r\n{Y=== Mob Stat [Template #${targetMob.templateId}] ==={x`);
        player.session.sendLine(`  Instance: ${targetMob.instanceId}`);
        player.session.sendLine(`  Keywords: ${targetMob.keywords} | Short: ${targetMob.shortDesc}`);
        player.session.sendLine(
          `  Level: ${targetMob.level} | HP: ${targetMob.hp}/${targetMob.maxHp} | Dice: ${targetMob.damageDice}`,
        );
        player.session.sendLine(
          `  Rewards: ${targetMob.expReward} XP, ${targetMob.goldReward} Gold | Target: ${targetMob.targetId ?? 'none'}`,
        );
        player.session.sendLine(`  AI Flags: [${targetMob.aiFlags.join(', ')}]`);
        return;
      }

      // 3. Check items in room, inventory, or equipment
      const allItems = [...room.items, ...player.inventory, ...Object.values(player.equipment)];
      const targetItem = allItems.find((i) =>
        i.keywords
          .toLowerCase()
          .split(/\s+/)
          .some((k) => k.startsWith(kw)),
      );
      if (targetItem) {
        printItemStatDetails(player, {
          templateId: targetItem.templateId,
          shortDesc: targetItem.shortDesc,
          keywords: targetItem.keywords,
          longDesc: targetItem.longDesc,
          itemType: targetItem.itemType,
          wearSlot: targetItem.wearSlot,
          setName: targetItem.setName,
          properties: targetItem.properties,
        });
        return;
      }

      player.session.sendLine(`No room, player, mob, or item matching '${args}' found here.`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'vstat',
    (player, args, world) => {
      if (!isBuilder(player)) return;
      const [rawType, rawId] = args.trim().split(/\s+/);
      const kind = (rawType ?? '').toLowerCase();
      const id = Number.parseInt(rawId ?? '', 10);

      if (!kind || Number.isNaN(id)) {
        player.session.sendLine('Usage: `vstat <mob|obj|item|room> <templateId>`');
        return;
      }

      if (kind === 'mob' || kind === 'm' || kind === 'mobile') {
        const proto = world.mobPrototypes.get(id);
        if (!proto) {
          player.session.sendLine(`{RNo mob template found with ID #${id}.{x`);
          return;
        }
        const zoneName = world.zones.get(proto.zoneId)?.name ?? `Zone #${proto.zoneId}`;
        let liveCount = 0;
        for (const r of world.rooms.values()) {
          for (const m of r.mobs.values()) {
            if (m.templateId === id) liveCount++;
          }
        }
        player.session.sendLine(`\r\n{Y=== Virtual Mob Stat [Template #${proto.id}] ==={x`);
        player.session.sendLine(`  Zone: #${proto.zoneId} (${zoneName}) | Live Spawns: ${liveCount}`);
        player.session.sendLine(`  Keywords: ${proto.keywords} | Short: ${proto.shortDesc}`);
        player.session.sendLine(`  Long: ${proto.longDesc}`);
        player.session.sendLine(
          `  Level: ${proto.level} | Max HP: ${proto.maxHp} | Dice: ${proto.damageDice}`,
        );
        player.session.sendLine(`  Rewards: ${proto.expReward} XP, ${proto.goldReward} Gold`);
        player.session.sendLine(`  AI Flags: [${proto.aiFlags.join(', ')}]`);
        return;
      }

      if (kind === 'obj' || kind === 'o' || kind === 'item' || kind === 'i') {
        const proto = world.itemPrototypes.get(id);
        if (!proto) {
          player.session.sendLine(`{RNo item/object template found with ID #${id}.{x`);
          return;
        }
        const zoneName = world.zones.get(proto.zoneId)?.name ?? `Zone #${proto.zoneId}`;
        printItemStatDetails(
          player,
          {
            templateId: proto.id,
            shortDesc: proto.shortDesc,
            keywords: proto.keywords,
            longDesc: proto.longDesc,
            itemType: proto.itemType,
            wearSlot: proto.wearSlot,
            properties: proto.properties ?? {},
          },
          `Zone #${proto.zoneId} (${zoneName})`,
        );
        return;
      }

      if (kind === 'room' || kind === 'r') {
        const targetRoom = world.rooms.get(id);
        if (!targetRoom) {
          player.session.sendLine(`{RNo room found with ID #${id}.{x`);
          return;
        }
        const zoneName = world.zones.get(targetRoom.zoneId)?.name ?? `Zone #${targetRoom.zoneId}`;
        player.session.sendLine(`\r\n{Y=== Virtual Room Stat [#${targetRoom.id}] ==={x`);
        player.session.sendLine(`  Zone: #${targetRoom.zoneId} (${zoneName}) | Title: ${targetRoom.title}`);
        player.session.sendLine(`  Flags: [${targetRoom.flags.join(', ')}]`);
        player.session.sendLine(`  Exits: ${JSON.stringify(targetRoom.exits)}`);
        player.session.sendLine(
          `  Mobs: ${targetRoom.mobs.size} | Players: ${targetRoom.players.size} | Items: ${targetRoom.items.length}`,
        );
        return;
      }

      player.session.sendLine('Usage: `vstat <mob|obj|item|room> <templateId>`');
    },
    [],
    {
      category: 'OLC / Admin',
      builderOnly: true,
      usage: 'vstat <mob|obj|item|room> <id>',
      description:
        'Inspects any virtual mob, item/object, or room template by ID, including stats, AI flags, item modifiers, and live spawn counts.',
    },
  );
  registry.register(
    'slist',
    async (player) => {
      if (!isBuilder(player)) return;
      const allScripts = await db.select().from(scripts);
      player.session.sendLine('\r\n{Y=== Custom Scripts ==={x');
      for (const s of allScripts) {
        const status = s.isActive ? '{GON{x' : '{ROFF{x';
        player.session.sendLine(
          `  [{G#${s.id}{x] [${status}] ${s.name} -> ${s.trigger} on ${s.targetType} #${s.targetTemplateId}`,
        );
      }
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'sedit',
    async (player, args) => {
      if (!isBuilder(player)) return;
      if (args === 'create') {
        const [created] = await db
          .insert(scripts)
          .values({
            name: 'New Trigger Script',
            trigger: 'ON_ENTER',
            code: 'ctx.say("Welcome, " + ctx.playerName + "!");',
            targetType: 'ROOM',
            targetTemplateId: player.roomId,
            isActive: true,
          })
          .returning();
        router.world.activeScripts.push(created);
        router.setState(player.session, new ScriptEditState(router, player, created));
        return;
      }

      const id = Number.parseInt(args, 10);
      if (Number.isNaN(id)) return player.session.sendLine('Usage: sedit <scriptId> or sedit create');
      const [found] = await db.select().from(scripts).where(eq(scripts.id, id));
      if (!found) return player.session.sendLine(`Script #${id} not found.`);
      router.setState(player.session, new ScriptEditState(router, player, found));
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'sdel',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const id = Number.parseInt(args, 10);
      if (Number.isNaN(id)) return player.session.sendLine('Usage: sdel <scriptId>');
      await db.delete(scripts).where(eq(scripts.id, id));
      world.activeScripts = world.activeScripts.filter((s) => s.id !== id);
      player.session.sendLine(`{YDeleted Script #${id}.{x`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'shopedit',
    async (player, args) => {
      if (!isBuilder(player)) return;
      const id = Number.parseInt(args.trim(), 10);
      if (Number.isNaN(id)) return player.session.sendLine('Usage: shopedit <mobTemplateId>');
      const [found] = await db.select().from(mobTemplates).where(eq(mobTemplates.id, id));
      if (!found) return player.session.sendLine(`Mob #${id} not found.`);
      router.setState(player.session, new ShopEditState(router, player, found));
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );
  registry.register(
    'helpedit',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const raw = args.trim().toLowerCase();
      if (!raw) {
        return player.session.sendLine('Usage: helpedit <topic> OR helpedit create <newTopic>');
      }

      if (raw.startsWith('create ')) {
        const topic = raw.slice(7).trim().replace(/\s+/g, '_');
        if (!topic) return player.session.sendLine('Usage: helpedit create <newTopic>');
        const [created] = await db
          .insert(helpEntries)
          .values({
            topic,
            category: 'Lore',
            aliases: [],
            usage: `help ${topic}`,
            description: 'Enter lore or help text here.',
            builderOnly: false,
          })
          .onConflictDoNothing()
          .returning();
        if (!created) {
          return player.session.sendLine(`Help topic '${topic}' already exists. Use \`helpedit ${topic}\`.`);
        }
        world.helpEntries.set(created.topic, created);
        router.setState(player.session, new HelpEditState(router, player, created));
        return;
      }

      let found = world.helpEntries.get(raw);
      if (!found) {
        const meta = registry.getRegisteredMetas().find((m) => m.name === raw || m.aliases.includes(raw));
        if (meta) {
          await importCommandsToHelpEntries([meta], world, false);
          found = world.helpEntries.get(meta.name);
        }
      }
      if (!found) {
        return player.session.sendLine(
          `Help topic '${raw}' not found. Use \`helpedit create ${raw}\` to create it.`,
        );
      }
      router.setState(player.session, new HelpEditState(router, player, found));
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'helpdel',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const topic = args.trim().toLowerCase();
      if (!topic) return player.session.sendLine('Usage: helpdel <topic>');
      const existing = world.helpEntries.get(topic);
      if (!existing) return player.session.sendLine(`Help topic '${topic}' not found in database.`);
      await db.delete(helpEntries).where(eq(helpEntries.id, existing.id));
      world.helpEntries.delete(topic);
      player.session.sendLine(`{YDeleted help entry '${topic}'.{x`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'helpimport',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const overwrite = args.trim().toLowerCase() === 'overwrite';
      const stats = await importCommandsToHelpEntries(registry.getRegisteredMetas(), world, overwrite);
      player.session.sendLine(
        `{G[Help Import] Imported ${stats.inserted} new, updated ${stats.updated}, skipped ${stats.skipped} existing entries.{x`,
      );
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );
  registry.register(
    'socialedit',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const raw = args.trim().toLowerCase();
      if (!raw) {
        return player.session.sendLine('Usage: socialedit <verb> OR socialedit create <newVerb>');
      }

      if (raw.startsWith('create ')) {
        const verb = raw
          .slice(7)
          .trim()
          .replace(/[^a-z0-9_-]/g, '');
        if (!verb) return player.session.sendLine('Usage: socialedit create <newVerb>');
        const [created] = await db
          .insert(socials)
          .values({
            verb,
            charNoArg: `You ${verb}.`,
            othersNoArg: `$n ${verb}s.`,
            charFound: `You ${verb} at $N.`,
            othersFound: `$n ${verb}s at $N.`,
            victFound: `$n ${verb}s at you.`,
            charAuto: `You ${verb} at yourself.`,
            othersAuto: `$n ${verb}s at themselves.`,
          })
          .onConflictDoNothing()
          .returning();
        if (!created) {
          return player.session.sendLine(`Social '${verb}' already exists. Use \`socialedit ${verb}\`.`);
        }
        world.socials.set(created.verb, created);
        router.setState(player.session, new SocialEditState(router, player, created));
        return;
      }

      const found = world.socials.get(raw);
      if (!found) {
        return player.session.sendLine(
          `Social '${raw}' not found. Use \`socialedit create ${raw}\` or \`socialimport\`.`,
        );
      }
      router.setState(player.session, new SocialEditState(router, player, found));
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'socialdel',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const verb = args.trim().toLowerCase();
      if (!verb) return player.session.sendLine('Usage: socialdel <verb>');
      const existing = world.socials.get(verb);
      if (!existing) return player.session.sendLine(`Social '${verb}' not found.`);
      await db.delete(socials).where(eq(socials.id, existing.id));
      world.socials.delete(verb);
      player.session.sendLine(`{YDeleted social '${verb}'.{x`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'socialimport',
    async (player, _args, world) => {
      if (!isBuilder(player)) return;
      const count = await SocialManager.importDefaultSocials(world);
      player.session.sendLine(`{G[Social Import] Imported ${count} default MUD socials into PostgreSQL.{x`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );
  registry.register(
    'factionedit',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const raw = args.trim();
      if (!raw) {
        const keys = Object.keys(FactionManager.getAllFactions(world)).join(', ');
        player.session.sendLine('Usage: factionedit <FACTION_KEY> OR factionedit create <NEW_KEY>');
        return player.session.sendLine(`  {CAvailable Faction Keys:{x ${keys}`);
      }

      if (raw.toLowerCase().startsWith('create ')) {
        const key = raw
          .slice(7)
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_]/g, '');
        if (!key) return player.session.sendLine('Usage: factionedit create <NEW_KEY>');
        const [created] = await db
          .insert(factions)
          .values({
            factionKey: key,
            name: key
              .split('_')
              .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
              .join(' '),
            description: 'Enter faction lore and alignment details here.',
            rivals: [],
            allies: [],
            defaultStanding: 0,
          })
          .onConflictDoNothing()
          .returning();
        if (!created) {
          return player.session.sendLine(`Faction '${key}' already exists. Use \`factionedit ${key}\`.`);
        }
        world.factions.set(created.factionKey, created);
        router.setState(player.session, new FactionEditState(router, player, created));
        return;
      }

      const key = raw.toUpperCase();
      let found = world.factions.get(key);
      if (!found && FactionManager.getFactionDef(key, world)) {
        await FactionManager.importDefaultFactions(world);
        found = world.factions.get(key);
      }
      if (!found) {
        return player.session.sendLine(
          `Faction '${key}' not found. Use \`factionedit create ${key}\` or \`factionimport\`.`,
        );
      }
      router.setState(player.session, new FactionEditState(router, player, found));
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'factiondel',
    async (player, args, world) => {
      if (!isBuilder(player)) return;
      const key = args.trim().toUpperCase();
      if (!key) return player.session.sendLine('Usage: factiondel <FACTION_KEY>');
      const existing = world.factions.get(key);
      if (!existing) return player.session.sendLine(`Faction '${key}' not found in database.`);
      await db.delete(factions).where(eq(factions.id, existing.id));
      world.factions.delete(key);
      player.session.sendLine(`{YDeleted faction '${key}' from PostgreSQL.{x`);
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );

  registry.register(
    'factionimport',
    async (player, _args, world) => {
      if (!isBuilder(player)) return;
      const count = await FactionManager.importDefaultFactions(world);
      player.session.sendLine(
        `{G[Faction Import] Imported ${count} default realm factions into PostgreSQL.{x`,
      );
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );
}
