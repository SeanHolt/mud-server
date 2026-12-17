import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { PlayerPersistence } from '../db/PlayerPersistence.js';
import { characters, clanEquipmentDesigns, clanMembers, clans } from '../db/schema.js';
import { CLAN_DESIGN_COST, CLAN_FOUND_COST, ClanManager } from '../world/ClanManager.js';
import { DungeonManager } from '../world/DungeonManager.js';
import { RiftManager } from '../world/RiftGenerator.js';
import type { CommandRegistry } from './CommandRegistry.js';

const VALID_CLAN_SLOTS = [
  'WIELD',
  'SHIELD',
  'HEAD',
  'NECK',
  'BODY',
  'BACK',
  'WAIST',
  'ARMS',
  'HANDS',
  'WRIST_L',
  'WRIST_R',
  'FINGER_L',
  'FINGER_R',
  'LEGS',
  'FEET',
];

export function registerClanCommands(registry: CommandRegistry): void {
  registry.register(
    'ctell',
    (player, args, world) => {
      if (!player.clan) {
        player.session.sendLine('You do not belong to a clan.');
        return;
      }
      const msg = args.trim();
      if (!msg) {
        player.session.sendLine('Say what on the clan channel?');
        return;
      }
      for (const p of world.players.values()) {
        if (p.clan?.clanId === player.clan.clanId) {
          p.session.sendLine(`{Y[${player.clan.clanTag} ${player.name}]:{x ${msg}`);
        }
      }
    },
    ['cc'],
    { category: 'Social' },
  );

  registry.register(
    'clan',
    async (player, args, world) => {
      const parts = args.trim().split(/\s+/).filter(Boolean);
      const sub = (parts[0] || 'info').toLowerCase();

      if (sub === 'create' || sub === 'found') {
        if (player.clan) {
          player.session.sendLine(`{RYou are already a member of ${player.clan.clanName}.{x`);
          return;
        }
        if (player.roomId !== 1) {
          player.session.sendLine('You must register a new Clan charter at Town Square (#1).');
          return;
        }
        if (parts.length < 3) {
          player.session.sendLine(`Usage: clan create <TAG> <Clan Name> (Cost: ${CLAN_FOUND_COST} gold)`);
          return;
        }
        if (player.gold < CLAN_FOUND_COST) {
          player.session.sendLine(
            `{RFounding a Clan and Grand Clan Hall costs ${CLAN_FOUND_COST} gold (You have ${player.gold}g).{x`,
          );
          return;
        }

        const rawTag = parts[1]
          .replace(/[^A-Za-z0-9]/g, '')
          .toUpperCase()
          .slice(0, 6);
        const clanName = parts.slice(2).join(' ').trim().slice(0, 44);
        if (rawTag.length < 2 || clanName.length < 3) {
          player.session.sendLine(
            'Clan tag must be 2-6 alphanumeric characters and name at least 3 characters.',
          );
          return;
        }

        try {
          const [created] = await db
            .insert(clans)
            .values({
              name: clanName,
              tag: rawTag,
              leaderCharacterId: player.characterId,
              treasuryGold: 0,
              motd: `Welcome to the halls of ${clanName}!`,
            })
            .returning();

          await db.insert(clanMembers).values({
            characterId: player.characterId,
            clanId: created.id,
            rank: 'LEADER',
          });

          player.gold -= CLAN_FOUND_COST;
          player.clan = {
            clanId: created.id,
            clanName: created.name,
            clanTag: created.tag,
            rank: 'LEADER',
          };
          await PlayerPersistence.savePlayer(player);

          player.session.sendLine(
            `\r\n{Y*** CLAN FOUNDED! [${created.tag}] ${created.name} is born! Type "clan hall" anytime from Town Square (#1) to enter your Clan Hall! ***{x`,
          );
        } catch {
          player.session.sendLine('{RThat Clan Name or Tag is already taken.{x');
        }
        return;
      }

      if (sub === 'accept') {
        if (player.clan) {
          player.session.sendLine(`{RYou already belong to ${player.clan.clanName}.{x`);
          return;
        }
        const inv = ClanManager.consumeInvite(player.characterId);
        if (!inv) {
          player.session.sendLine('You have no pending clan invitations (or it expired).');
          return;
        }

        const [clanRow] = await db.select().from(clans).where(eq(clans.id, inv.clanId));
        if (!clanRow) {
          player.session.sendLine('That clan no longer exists.');
          return;
        }

        await db.insert(clanMembers).values({
          characterId: player.characterId,
          clanId: clanRow.id,
          rank: 'MEMBER',
        });

        player.clan = {
          clanId: clanRow.id,
          clanName: clanRow.name,
          clanTag: clanRow.tag,
          rank: 'MEMBER',
        };
        await PlayerPersistence.savePlayer(player);

        player.session.sendLine(
          `{G*** Welcome to [${clanRow.tag}] ${clanRow.name}! Use "ctell" for clan chat and "clan hall" at Town Square! ***{x`,
        );
        return;
      }

      if (sub === 'list') {
        const allClans = await db.select().from(clans);
        player.session.sendLine('\r\n{Y=== Registered Clans of the Realm ==={x');
        if (allClans.length === 0) {
          player.session.sendLine(
            `  No clans founded yet. Type "clan create <TAG> <Name>" at Town Square (#1) (${CLAN_FOUND_COST}g).`,
          );
          return;
        }
        for (const c of allClans) {
          player.session.sendLine(`  [{Y${c.tag.padEnd(6)}{x] {W${c.name}{x (Treasury: ${c.treasuryGold}g)`);
        }
        return;
      }

      if (!player.clan) {
        player.session.sendLine(
          'You are not in a clan. Use "clan list", "clan accept", or "clan create <TAG> <Name>" at Town Square (#1).',
        );
        return;
      }
      if (sub === 'info') {
        const [clanRow] = await db.select().from(clans).where(eq(clans.id, player.clan.clanId));
        const members = await db
          .select({
            characterId: clanMembers.characterId,
            rank: clanMembers.rank,
            name: characters.name,
            level: characters.level,
            characterClass: characters.characterClass,
          })
          .from(clanMembers)
          .innerJoin(characters, eq(clanMembers.characterId, characters.id))
          .where(eq(clanMembers.clanId, player.clan.clanId));

        player.session.sendLine(`\r\n{Y=== [${player.clan.clanTag}] ${player.clan.clanName} ==={x`);
        player.session.sendLine(
          `  Your Rank : {C${player.clan.rank}{x  |  Treasury: {Y${clanRow?.treasuryGold ?? 0}g{x`,
        );
        player.session.sendLine(`  MOTD      : ${clanRow?.motd ?? ''}`);
        player.session.sendLine('\r\n  {CRoster:{x');
        for (const m of members) {
          const online = world.players.has(m.characterId) ? '{G[ONLINE] {x' : '{D[OFFLINE]{x';
          player.session.sendLine(
            `    ${online} [${m.rank.padEnd(7)}] {W${m.name.padEnd(15)}{x (Lvl ${m.level} ${m.characterClass})`,
          );
        }
        player.session.sendLine(
          '\r\nCommands: clan hall | clan leavehall | clan shop | clan buy <id> | clan forge | clan invite | clan kick | clan leave',
        );
        return;
      }

      if (sub === 'invite') {
        if (player.clan.rank === 'MEMBER') {
          player.session.sendLine('{ROnly Clan Leaders and Officers can invite new members.{x');
          return;
        }
        const targetKw = (parts[1] || '').toLowerCase();
        if (!targetKw) {
          player.session.sendLine('Usage: clan invite <onlinePlayerName>');
          return;
        }
        const target = Array.from(world.players.values()).find((p) =>
          p.name.toLowerCase().startsWith(targetKw),
        );
        if (!target) {
          player.session.sendLine('No online player found with that name.');
          return;
        }
        if (target.clan) {
          player.session.sendLine(`${target.name} is already in a clan.`);
          return;
        }

        ClanManager.setInvite(target.characterId, player.clan.clanId, player.clan.clanName, player.name);
        player.session.sendLine(`{G[Clan] Sent clan invitation to ${target.name}.{x`);
        target.session.sendLine(
          `\r\n{Y[Clan] ${player.name} invites you to join [${player.clan.clanTag}] ${player.clan.clanName}! Type "clan accept" within 60s.{x`,
        );
        return;
      }

      if (sub === 'promote') {
        if (player.clan.rank !== 'LEADER') {
          player.session.sendLine('{ROnly the Clan Leader can promote members to Officer.{x');
          return;
        }
        const targetName = (parts[1] || '').toLowerCase();
        const target = Array.from(world.players.values()).find(
          (p) => p.clan?.clanId === player.clan?.clanId && p.name.toLowerCase().startsWith(targetName),
        );
        if (!target || target.characterId === player.characterId) {
          player.session.sendLine('Specify an online clan member to promote.');
          return;
        }
        await db
          .update(clanMembers)
          .set({ rank: 'OFFICER' })
          .where(eq(clanMembers.characterId, target.characterId));
        target.clan!.rank = 'OFFICER';
        player.session.sendLine(`{G[Clan] Promoted ${target.name} to Clan Officer!{x`);
        target.session.sendLine(`{Y[Clan] You have been promoted to Officer of ${player.clan.clanName}!{x`);
        return;
      }

      if (sub === 'kick') {
        if (player.clan.rank === 'MEMBER') {
          player.session.sendLine('{ROnly Leaders and Officers can kick members.{x');
          return;
        }
        const targetKw = (parts[1] || '').toLowerCase();
        if (!targetKw) {
          player.session.sendLine('Usage: clan kick <memberName>');
          return;
        }

        const roster = await db
          .select({
            characterId: clanMembers.characterId,
            rank: clanMembers.rank,
            name: characters.name,
          })
          .from(clanMembers)
          .innerJoin(characters, eq(clanMembers.characterId, characters.id))
          .where(eq(clanMembers.clanId, player.clan.clanId));

        const victim = roster.find((r) => r.name.toLowerCase().startsWith(targetKw));
        if (!victim || victim.characterId === player.characterId) {
          player.session.sendLine('Clan member not found.');
          return;
        }
        if (victim.rank === 'LEADER' || (victim.rank === 'OFFICER' && player.clan.rank !== 'LEADER')) {
          player.session.sendLine('{RYou do not have sufficient rank to kick that member.{x');
          return;
        }

        await db.delete(clanMembers).where(eq(clanMembers.characterId, victim.characterId));

        const onlineVictim = world.players.get(victim.characterId);
        if (onlineVictim) {
          onlineVictim.clan = null;
          ClanManager.stripInvalidClanGear(onlineVictim);
          if (onlineVictim.roomId === ClanManager.getClanHallRoomId(player.clan.clanId)) {
            world.rooms.get(onlineVictim.roomId)?.players.delete(onlineVictim.characterId);
            onlineVictim.roomId = 1;
            world.rooms.get(1)?.players.set(onlineVictim.characterId, onlineVictim);
          }
          await PlayerPersistence.savePlayer(onlineVictim);
          onlineVictim.session.sendLine(
            `\r\n{R[Clan] You have been expelled from ${player.clan.clanName}! Your clan gear has been confiscated.{x`,
          );
        }

        player.session.sendLine(`{Y[Clan] Expelled ${victim.name} from the clan.{x`);
        return;
      }

      if (sub === 'leave') {
        if (player.clan.rank === 'LEADER') {
          player.session.sendLine(
            '{RClan Leaders cannot leave while leading. Disband via "clan disband confirm".{x',
          );
          return;
        }
        if ((parts[1] || '').toLowerCase() !== 'confirm') {
          player.session.sendLine(
            '{YLeaving your clan will confiscate all your Clan-forged equipment! Type "clan leave confirm" to proceed.{x',
          );
          return;
        }

        const oldHallId = ClanManager.getClanHallRoomId(player.clan.clanId);
        await db.delete(clanMembers).where(eq(clanMembers.characterId, player.characterId));
        player.clan = null;
        ClanManager.stripInvalidClanGear(player);

        if (player.roomId === oldHallId) {
          world.rooms.get(oldHallId)?.players.delete(player.characterId);
          player.roomId = 1;
          world.rooms.get(1)?.players.set(player.characterId, player);
        }
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine('{YYou have left your clan and surrendered your clan gear.{x');
        return;
      }

      if (sub === 'disband' && (parts[1] || '').toLowerCase() === 'confirm') {
        if (player.clan.rank !== 'LEADER') {
          player.session.sendLine('{ROnly the Clan Leader can disband the clan.{x');
          return;
        }
        const oldClanId = player.clan.clanId;
        const oldHallId = ClanManager.getClanHallRoomId(oldClanId);
        await db.delete(clans).where(eq(clans.id, oldClanId));

        for (const p of world.players.values()) {
          if (p.clan?.clanId === oldClanId) {
            p.clan = null;
            ClanManager.stripInvalidClanGear(p);
            if (p.roomId === oldHallId) {
              world.rooms.get(oldHallId)?.players.delete(p.characterId);
              p.roomId = 1;
              world.rooms.get(1)?.players.set(p.characterId, p);
            }
            await PlayerPersistence.savePlayer(p);
            p.session.sendLine('{R[Clan] Your clan has been disbanded and all clan gear dissolved.{x');
          }
        }
        world.rooms.delete(oldHallId);
        return;
      }
      if (sub === 'hall') {
        if (player.targetId || player.pvpTargetId) {
          player.session.sendLine('{RYou cannot enter your Clan Hall while in combat!{x');
          return;
        }
        if (
          DungeonManager.getInstanceForPlayer(player.characterId) ||
          RiftManager.getRunForPlayer(player.characterId)
        ) {
          player.session.sendLine('{YLeave your active Dungeon or Rift before entering your Clan Hall.{x');
          return;
        }
        const [clanRow] = await db.select().from(clans).where(eq(clans.id, player.clan.clanId));
        if (!clanRow) return;

        const hall = ClanManager.ensureClanHallRoom(clanRow, world);
        world.rooms.get(player.roomId)?.players.delete(player.characterId);
        player.roomId = hall.id;
        hall.players.set(player.characterId, player);

        player.session.sendLine(`{CYou step through the portal into ${clanRow.name}'s Grand Clan Hall!{x`);
        registry.handleLook(player, world);
        return;
      }

      if (sub === 'leavehall' || sub === 'exit') {
        const hallId = ClanManager.getClanHallRoomId(player.clan.clanId);
        if (player.roomId !== hallId) {
          player.session.sendLine('You are not inside your Clan Hall.');
          return;
        }
        world.rooms.get(hallId)?.players.delete(player.characterId);
        player.roomId = 1;
        world.rooms.get(1)?.players.set(player.characterId, player);
        player.session.sendLine('{CYou step back out into Town Square.{x');
        registry.handleLook(player, world);
        return;
      }

      if (sub === 'motd') {
        if (player.clan.rank === 'MEMBER') {
          player.session.sendLine('{ROnly Leaders and Officers can update the Clan MOTD.{x');
          return;
        }
        const nextMotd = parts.slice(1).join(' ').trim();
        if (!nextMotd) {
          player.session.sendLine('Usage: clan motd <New Message of the Day>');
          return;
        }
        await db.update(clans).set({ motd: nextMotd }).where(eq(clans.id, player.clan.clanId));
        const hall = world.rooms.get(ClanManager.getClanHallRoomId(player.clan.clanId));
        if (hall) {
          hall.description = hall.description.replace(
            /\{CClan MOTD:\{x .*\r\n/,
            `{CClan MOTD:{x ${nextMotd}\r\n`,
          );
        }
        player.session.sendLine('{G[Clan] Updated Clan Message of the Day.{x');
        return;
      }

      if (sub === 'forge') {
        if (player.clan.rank === 'MEMBER') {
          player.session.sendLine('{ROnly Clan Leaders and Officers can design custom Clan Equipment.{x');
          return;
        }
        const hallId = ClanManager.getClanHallRoomId(player.clan.clanId);
        if (player.roomId !== hallId) {
          player.session.sendLine('Enter your Clan Hall ("clan hall") to use the Clan Armory Forge.');
          return;
        }

        if (parts.length < 6) {
          player.session.sendLine(
            `Usage: clan forge <WEAPON|ARMOR> <slot> <minLevel> <statSpec> <Item Name> (Cost: ${CLAN_DESIGN_COST}g)`,
          );
          player.session.sendLine(
            'Example: clan forge WEAPON WIELD 25 dice=3d8+6,hit=4,dam=4,str=3 Valiant Greatsword',
          );
          player.session.sendLine('Example: clan forge ARMOR BODY 20 ac=10,con=3,hp=80 Valiant Plate');
          return;
        }

        const itemType = parts[1].toUpperCase();
        const slot = parts[2].toUpperCase();
        const minLevel = Number.parseInt(parts[3], 10);
        const specRaw = parts[4];
        const itemName = parts.slice(5).join(' ').trim().slice(0, 64);

        if (itemType !== 'WEAPON' && itemType !== 'ARMOR') {
          player.session.sendLine('Item type must be WEAPON or ARMOR.');
          return;
        }
        if (!VALID_CLAN_SLOTS.includes(slot)) {
          player.session.sendLine(`Invalid wear slot '${slot}'. Valid: ${VALID_CLAN_SLOTS.join(', ')}`);
          return;
        }
        if (Number.isNaN(minLevel) || minLevel < 1 || minLevel > 50) {
          player.session.sendLine('Item minLevel must be between 1 and 50.');
          return;
        }
        if (player.gold < CLAN_DESIGN_COST) {
          player.session.sendLine(
            `{RDesigning a custom clan blueprint costs ${CLAN_DESIGN_COST} gold (You have ${player.gold}g).{x`,
          );
          return;
        }

        const parsedStats: Record<string, unknown> = {
          minLevel,
          bound: true,
          clanId: player.clan.clanId,
          clanTag: player.clan.clanTag,
        };
        for (const pair of specRaw.split(',')) {
          const [kRaw, vRaw] = pair.split('=');
          if (!kRaw || !vRaw) continue;
          const k = kRaw.trim().toLowerCase();
          if (k === 'dice' || k === 'damagedice') parsedStats.damageDice = vRaw.trim();
          else if (k === 'ac') parsedStats.ac = Number.parseInt(vRaw, 10) || 0;
          else if (k === 'hit' || k === 'hitroll') parsedStats.hitroll = Number.parseInt(vRaw, 10) || 0;
          else if (k === 'dam' || k === 'damroll') parsedStats.damroll = Number.parseInt(vRaw, 10) || 0;
          else if (k === 'str') parsedStats.str = Number.parseInt(vRaw, 10) || 0;
          else if (k === 'dex') parsedStats.dex = Number.parseInt(vRaw, 10) || 0;
          else if (k === 'con') parsedStats.con = Number.parseInt(vRaw, 10) || 0;
          else if (k === 'int') parsedStats.int = Number.parseInt(vRaw, 10) || 0;
          else if (k === 'wis') parsedStats.wis = Number.parseInt(vRaw, 10) || 0;
          else if (k === 'hp' || k === 'maxhp')
            parsedStats.maxHp = Math.min(minLevel * 8, Number.parseInt(vRaw, 10) || 0);
          else if (k === 'mana' || k === 'maxmana')
            parsedStats.maxMana = Math.min(minLevel * 8, Number.parseInt(vRaw, 10) || 0);
        }

        const check = ClanManager.validateDesignStats(
          minLevel,
          itemType,
          parsedStats as Parameters<typeof ClanManager.validateDesignStats>[2],
        );
        if (!check.ok) {
          player.session.sendLine(`{R[Clan Forge Rejected] ${check.message}{x`);
          return;
        }

        const buyPrice = Math.max(150, minLevel * 60);
        const taggedShortDesc = `{Y[${player.clan.clanTag}]{x ${itemName}`;
        const keywords =
          `${itemName.toLowerCase().replace(/[^a-z0-9\s]/g, '')} ${player.clan.clanTag.toLowerCase()} clan`.trim();

        const [design] = await db
          .insert(clanEquipmentDesigns)
          .values({
            clanId: player.clan.clanId,
            keywords,
            shortDesc: taggedShortDesc,
            longDesc: `A custom clan-forged ${itemType.toLowerCase()} bearing the crest of [${player.clan.clanTag}].`,
            itemType,
            wearSlot: slot,
            minLevel,
            goldCost: buyPrice,
            properties: parsedStats,
          })
          .returning();

        player.gold -= CLAN_DESIGN_COST;
        await PlayerPersistence.savePlayer(player);

        player.session.sendLine(
          `{G*** [Clan Armory #${design.id}] Forged blueprint for ${taggedShortDesc} (Lvl ${minLevel}, ${slot})! Members can buy it in the Clan Hall for ${buyPrice}g! ***{x`,
        );
        return;
      }
      if (sub === 'shop' || sub === 'armory') {
        const designs = await ClanManager.getClanDesigns(player.clan.clanId);
        const budget = ClanManager.getStatBudgetForLevel(player.level);
        player.session.sendLine(`\r\n{Y=== [${player.clan.clanTag}] Clan Hall Quartermaster Armory ==={x`);
        player.session.sendLine(
          `  {DYour Lvl ${player.level} Forge Budget Cap: ${budget.maxStatPoints} stat pts | ${budget.maxAc} AC | ${budget.maxDiceCount}d${budget.maxDiceSides}+${budget.maxDiceBonus} dice{x`,
        );

        if (designs.length === 0) {
          player.session.sendLine(
            '  No custom clan equipment designed yet. Officers can forge gear with "clan forge" inside the Clan Hall!',
          );
          return;
        }

        for (const d of designs) {
          const p = d.properties;
          const statSummary = [
            p.damageDice ? `Dice ${p.damageDice}` : '',
            p.ac ? `AC +${p.ac}` : '',
            p.hitroll ? `Hit +${p.hitroll}` : '',
            p.damroll ? `Dam +${p.damroll}` : '',
            p.str ? `STR +${p.str}` : '',
            p.dex ? `DEX +${p.dex}` : '',
            p.con ? `CON +${p.con}` : '',
            p.int ? `INT +${p.int}` : '',
            p.wis ? `WIS +${p.wis}` : '',
            p.maxHp ? `HP +${p.maxHp}` : '',
            p.maxMana ? `Mana +${p.maxMana}` : '',
          ]
            .filter(Boolean)
            .join(', ');

          player.session.sendLine(
            `  [{W#${d.id}{x] ${d.shortDesc} (Lvl ${d.minLevel}, ${d.wearSlot}) — {Y${d.goldCost}g{x`,
          );
          player.session.sendLine(`       Stats: ${statSummary || 'Standard'}`);
        }
        player.session.sendLine('\r\nPurchase inside your Clan Hall with: clan buy <designId>');
        return;
      }

      if (sub === 'buy') {
        const hallId = ClanManager.getClanHallRoomId(player.clan.clanId);
        if (player.roomId !== hallId) {
          player.session.sendLine(
            'Enter your Clan Hall ("clan hall") to purchase from the Clan Quartermaster.',
          );
          return;
        }
        const designId = Number.parseInt(parts[1] ?? '', 10);
        if (Number.isNaN(designId)) {
          player.session.sendLine('Usage: clan buy <designId> (type "clan shop" to list items)');
          return;
        }

        const [design] = await db
          .select()
          .from(clanEquipmentDesigns)
          .where(
            and(eq(clanEquipmentDesigns.id, designId), eq(clanEquipmentDesigns.clanId, player.clan.clanId)),
          );

        if (!design) {
          player.session.sendLine(`Clan equipment blueprint #${designId} not found.`);
          return;
        }
        if (player.level < design.minLevel) {
          player.session.sendLine(
            `{RYou must reach Level ${design.minLevel} to purchase ${design.shortDesc}.{x`,
          );
          return;
        }
        if (player.gold < design.goldCost) {
          player.session.sendLine(
            `{R${design.shortDesc} costs ${design.goldCost} gold (You have ${player.gold}g).{x`,
          );
          return;
        }

        const baseProto =
          Array.from(world.itemPrototypes.values()).find((it) => it.itemType === design.itemType) ??
          Array.from(world.itemPrototypes.values())[0];

        player.gold -= design.goldCost;
        player.inventory.push({
          templateId: baseProto?.id ?? 1,
          keywords: design.keywords,
          shortDesc: design.shortDesc,
          longDesc: design.longDesc,
          itemType: design.itemType as 'WEAPON' | 'ARMOR',
          wearSlot: design.wearSlot,
          properties: {
            ...design.properties,
            clanId: player.clan.clanId,
            bound: true,
          },
        });

        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(
          `{G[Clan Quartermaster] Purchased ${design.shortDesc} for ${design.goldCost} gold!{x`,
        );
        return;
      }

      player.session.sendLine(
        'Usage: clan <info|list|create|invite|accept|promote|kick|leave|hall|leavehall|motd|forge|shop|buy>',
      );
    },
    ['clans'],
    { category: 'Social' },
  );
}
