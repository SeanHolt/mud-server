import { AtmosphereManager } from '../engine/AtmosphereManager.js';
import { sprintf } from '../utils/sprintf.js';
import { LiveItem } from '../world/Entities.js';
import { findInventoryItem, findRoomMob } from '../world/PlayerUtils.js';
import { CommandRegistry } from './CommandRegistry.js';

function estimateDiceAvg(diceExpr: string): number {
  const m = /^(\d+)d(\d+)([+-]\d+)?$/i.exec(diceExpr.trim());
  if (!m) return 1;
  const count = Number.parseInt(m[1], 10);
  const sides = Number.parseInt(m[2], 10);
  const mod = Number.parseInt(m[3] ?? '0', 10);
  return count * ((sides + 1) / 2) + mod;
}

export function registerClassicMudCommands(registry: CommandRegistry): void {
  // 1. CONSIDER (con): Evaluate relative combat difficulty against a mob
  registry.register(
    'consider',
    (player, args, world) => {
      const kw = args.trim();
      if (!kw) {
        player.session.sendLine('Consider killing whom?');
        return;
      }

      const room = world.rooms.get(player.roomId);
      if (!room) return;

      const mob = findRoomMob(room, kw);
      if (!mob) {
        player.session.sendLine("They aren't here.");
        return;
      }

      const diff = mob.level - player.level;
      let verdict: string;
      if (diff <= -8) {
        verdict = '{DYou could defeat this creature with your eyes closed.{x';
      } else if (diff <= -4) {
        verdict = '{GAn easy victory — hardly a warm-up.{x';
      } else if (diff <= -1) {
        verdict = '{cYou hold a clear advantage in strength.{x';
      } else if (diff === 0) {
        verdict = '{WThe perfect match! Fortune favors the bold.{x';
      } else if (diff <= 2) {
        verdict = '{YYou will need a little luck and a sharp blade.{x';
      } else if (diff <= 5) {
        verdict = '{RVery dangerous! Bring healing potions or allies.{x';
      } else {
        verdict = '{R*** DEATH WISH! This foe is far beyond your league! ***{x';
      }

      const isBoss =
        mob.aiFlags.includes('FIRE_BREATH') ||
        mob.aiFlags.includes('LIFE_DRAIN') ||
        mob.aiFlags.includes('FROST_NOVA') ||
        mob.aiFlags.includes('SUMMON_ADDS') ||
        mob.aiFlags.includes('ENRAGE_50');

      player.session.sendLine(
        `\r\nYou size up {W${mob.shortDesc}{x (Level ${mob.level} vs. your Level ${player.level}):`,
      );
      player.session.sendLine(`  ${verdict}`);
      if (isBoss) {
        player.session.sendLine('  {M[Warning] An overwhelming boss aura radiates from this creature!{x');
      }
    },
    ['con'],
    { category: 'Combat' },
  );

  // 2. EXITS: Detailed list of visible exits, doors, and destination rooms
  registry.register(
    'exits',
    (player, _args, world) => {
      const room = world.rooms.get(player.roomId);
      if (!room) return;

      if (!AtmosphereManager.canSeeInRoom(player, room)) {
        player.session.sendLine('{DIt is pitch black — you cannot make out any exits!{x');
        return;
      }

      const entries = Object.entries(room.exits);
      player.session.sendLine('\r\n{Y=== Obvious Exits ==={x');
      if (entries.length === 0) {
        player.session.sendLine('  None!');
        return;
      }

      for (const [dir, exit] of entries) {
        const dest = world.rooms.get(exit.targetRoomId);
        const isClosed = exit.doorFlags?.includes('CLOSED');
        const isLocked = exit.doorFlags?.includes('LOCKED');
        const doorState = isLocked ? '{R[Locked]{x ' : isClosed ? '{Y[Closed]{x ' : '';
        const destTitle = isClosed ? '{D(Closed Door){x' : (dest?.title ?? 'Unknown');
        player.session.sendLine(sprintf('  {C%-10s{x - %s%s', dir, doorState, destTitle));
      }
    },
    [],
    { category: 'General' },
  );

  // 3. COMPARE: Side-by-side comparison of two weapons or armor pieces
  registry.register(
    'compare',
    (player, args) => {
      const parts = args.trim().split(/\s+/).filter(Boolean);
      if (parts.length === 0) {
        player.session.sendLine('Usage: `compare <inventoryItem> [secondItem]`');
        return;
      }

      const item1 = findInventoryItem(player, parts[0]);
      if (!item1) {
        player.session.sendLine(`You aren't carrying anything matching '${parts[0]}'.`);
        return;
      }

      let item2: LiveItem | undefined;
      if (parts[1]) {
        item2 =
          findInventoryItem(player, parts[1]) ??
          Object.values(player.equipment).find(
            (eq) =>
              eq &&
              eq.keywords
                .toLowerCase()
                .split(/\s+/)
                .some((k) => k.startsWith(parts[1].toLowerCase())),
          );
      } else if (item1.wearSlot) {
        item2 = player.equipment[item1.wearSlot];
      }

      if (!item2) {
        player.session.sendLine(
          'You have nothing equipped in that slot (or specified) to compare it against.',
        );
        return;
      }

      if (item1.itemType !== item2.itemType) {
        player.session.sendLine(`You cannot compare a ${item1.itemType} with a ${item2.itemType}.`);
        return;
      }

      player.session.sendLine(`\r\n{Y=== Equipment Comparison ==={x`);
      player.session.sendLine(
        sprintf('  {WItem 1 (Pack):{x %s (Lvl %d)', item1.shortDesc, Number(item1.properties.minLevel ?? 1)),
      );
      player.session.sendLine(
        sprintf('  {WItem 2 (Comp):{x %s (Lvl %d)', item2.shortDesc, Number(item2.properties.minLevel ?? 1)),
      );

      if (item1.itemType === 'WEAPON') {
        const avg1 = estimateDiceAvg(String(item1.properties.damageDice ?? '1d4'));
        const avg2 = estimateDiceAvg(String(item2.properties.damageDice ?? '1d4'));
        const diff = avg1 - avg2;
        const verdict =
          diff > 0.5
            ? `{G${item1.shortDesc} deals higher average damage (+${diff.toFixed(1)} avg).{x`
            : diff < -0.5
              ? `{R${item2.shortDesc} deals higher average damage (+${Math.abs(diff).toFixed(1)} avg).{x`
              : '{WBoth weapons deal roughly equal base damage.{x';
        player.session.sendLine(`  ${verdict}`);
      } else {
        const ac1 = Number(item1.properties.ac ?? 0);
        const ac2 = Number(item2.properties.ac ?? 0);
        const verdict =
          ac1 > ac2
            ? `{G${item1.shortDesc} offers superior armor (+${ac1 - ac2} AC).{x`
            : ac2 > ac1
              ? `{R${item2.shortDesc} offers superior armor (+${ac2 - ac1} AC).{x`
              : '{WBoth pieces offer identical base Armor Class.{x';
        player.session.sendLine(`  ${verdict}`);
      }

      const hitDiff = Number(item1.properties.hitroll ?? 0) - Number(item2.properties.hitroll ?? 0);
      const damDiff = Number(item1.properties.damroll ?? 0) - Number(item2.properties.damroll ?? 0);
      if (hitDiff !== 0 || damDiff !== 0) {
        player.session.sendLine(
          `  Combat Roll Delta (Item 1 vs Item 2): Hitroll ${hitDiff >= 0 ? '+' : ''}${hitDiff}, Damroll ${damDiff >= 0 ? '+' : ''}${damDiff}`,
        );
      }
    },
    [],
    { category: 'Inventory' },
  );

  // 4. EMOTE (:, pose): Roleplay custom action in current room
  registry.register(
    'emote',
    (player, args, world) => {
      const action = args.trim();
      if (!action) {
        player.session.sendLine('Emote what?');
        return;
      }
      const room = world.rooms.get(player.roomId);
      if (!room) return;

      const line = `{c${player.name} ${action}{x`;
      player.session.sendLine(line);
      room.broadcast(line, player.characterId);
    },
    [':', 'pose'],
    { category: 'Social' },
  );

  // 5. SHOUT (yell): Broadcast across every room in the player's current zone
  registry.register(
    'shout',
    (player, args, world) => {
      const msg = args.trim();
      if (!msg) {
        player.session.sendLine('Shout what?');
        return;
      }
      const currentRoom = world.rooms.get(player.roomId);
      if (!currentRoom) return;

      for (const p of world.players.values()) {
        const pRoom = world.rooms.get(p.roomId);
        if (pRoom && pRoom.zoneId === currentRoom.zoneId) {
          p.session.sendLine(`{Y[Zone Shout] ${player.name} yells, '${msg}'{x`);
        }
      }
    },
    ['yell'],
    { category: 'Social' },
  );

  // 6. SLEEP & WAKE: Classic MUD posture commands
  registry.register(
    'sleep',
    (player) => {
      if (player.targetId || player.pvpTargetId) {
        player.session.sendLine('{RYou cannot go to sleep in the middle of a fight!{x');
        return;
      }
      if (player.flags['position'] === 'SLEEPING') {
        player.session.sendLine('You are already fast asleep.');
        return;
      }
      player.flags['position'] = 'SLEEPING';
      player.session.sendLine('{CYou lie down and drift off to sleep. (Use `wake` or `stand` to get up){x');
    },
    [],
    { category: 'General' },
  );

  registry.register(
    'wake',
    (player) => {
      if (player.flags['position'] !== 'SLEEPING' && player.flags['position'] !== 'RESTING') {
        player.session.sendLine('You are already awake and standing.');
        return;
      }
      delete player.flags['position'];
      player.session.sendLine('{GYou wake up and rise to your feet.{x');
    },
    [],
    { category: 'General' },
  );

  // 7. AREAS: Directory of all open-world zones and recommended level ranges
  registry.register(
    'areas',
    (player, _args, world) => {
      const zoneList = Array.from(world.zones.values()).sort(
        (a, b) => a.minLevel - b.minLevel || a.id - b.id,
      );
      const lines: string[] = [
        '\r\n{Y=== Realms & Adventuring Areas ==={x',
        sprintf('  %-5s | %-11s | %-38s | %s', 'Zone', 'Levels', 'Area Name', 'Rooms'),
        '  ' + '-'.repeat(68),
      ];

      for (const z of zoneList) {
        const roomCount = Array.from(world.rooms.values()).filter(
          (r) => r.id > 0 && r.zoneId === z.id,
        ).length;
        if (roomCount === 0) continue;
        const lvlBracket = `Lvl ${z.minLevel}-${z.maxLevel}`;
        const inRange = player.level >= z.minLevel && player.level <= z.maxLevel;
        lines.push(
          sprintf(
            '  #%-4d | %-11.11s | %-38.38s | %d',
            z.id,
            inRange ? `{G${lvlBracket}{x` : lvlBracket,
            `{W${z.name}{x`,
            roomCount,
          ),
        );
      }

      lines.push(
        '\r\n{DGreen level brackets match your current level. Walk north from Town Square (#1) for the Astral Nexus!{x',
      );
      player.session.sendPaged(lines);
    },
    ['zones'],
    { category: 'General' },
  );
}
