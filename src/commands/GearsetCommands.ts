import { randomUUID } from 'node:crypto';
import { PlayerPersistence } from '../db/PlayerPersistence.js';
import type { LiveItem, LivePlayer } from '../world/Entities.js';
import { ItemStats } from '../world/ItemStats.js';
import type { CommandRegistry } from './CommandRegistry.js';

interface SavedGearSlotEntry {
  itemUid: string;
  templateId: number;
  shortDesc: string;
  enchantLevel: number;
  socketCount: number;
}

type SavedGearsetsMap = Record<string, Record<string, SavedGearSlotEntry>>;

function getPlayerGearsets(player: LivePlayer): SavedGearsetsMap {
  const raw = player.flags['savedGearsets'];
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as unknown as SavedGearsetsMap;
  }
  const empty: SavedGearsetsMap = {};
  player.flags['savedGearsets'] = empty as unknown as never;
  return empty;
}

function ensureItemUid(item: LiveItem): string {
  if (typeof item.properties.itemUid === 'string' && item.properties.itemUid.length > 0) {
    return item.properties.itemUid;
  }
  const uid = randomUUID();
  item.properties.itemUid = uid;
  return uid;
}

function buildSlotSignature(item: LiveItem): SavedGearSlotEntry {
  return {
    itemUid: ensureItemUid(item),
    templateId: item.templateId,
    shortDesc: item.shortDesc,
    enchantLevel: typeof item.properties.enchantLevel === 'number' ? item.properties.enchantLevel : 0,
    socketCount: typeof item.properties.socketCount === 'number' ? item.properties.socketCount : 0,
  };
}

function matchesSignature(item: LiveItem, sig: SavedGearSlotEntry): boolean {
  // Exact instance UID match (prevents protecting duplicate un-saved copies of the same item)
  if (sig.itemUid) {
    return item.properties.itemUid === sig.itemUid;
  }
  // Legacy fallback for any gearset saved before itemUid was introduced
  if (item.templateId !== sig.templateId) return false;
  if (item.shortDesc === sig.shortDesc) return true;
  const ench = typeof item.properties.enchantLevel === 'number' ? item.properties.enchantLevel : 0;
  const sock = typeof item.properties.socketCount === 'number' ? item.properties.socketCount : 0;
  return ench === sig.enchantLevel && sock === sig.socketCount;
}
export function findGearsetsContainingItem(player: LivePlayer, item: LiveItem): string[] {
  const sets = getPlayerGearsets(player);
  const matchedSetNames: string[] = [];
  for (const [setName, slots] of Object.entries(sets)) {
    for (const sig of Object.values(slots)) {
      if (matchesSignature(item, sig)) {
        matchedSetNames.push(setName);
        break;
      }
    }
  }
  return matchedSetNames;
}

export function registerGearsetCommands(registry: CommandRegistry): void {
  registry.register(
    'gearset',
    async (player, args) => {
      const tokens = args.trim().split(/\s+/).filter(Boolean);
      const sub = (tokens[0] ?? 'list').toLowerCase();
      const setName = tokens.slice(1).join(' ').trim().toLowerCase();
      const sets = getPlayerGearsets(player);

      if (sub === 'list') {
        const names = Object.keys(sets);
        player.session.sendLine('\r\n{Y=== Saved Equipment Loadouts (16-Slot Profiles) ==={x');
        if (names.length === 0) {
          player.session.sendLine(
            '  {DNo saved gearsets yet. Equip your gear and type `gearset save <name>`.{x',
          );
          return;
        }
        for (const name of names) {
          const slots = Object.entries(sets[name]);
          player.session.sendLine(`  {W${name.padEnd(16)}{x — ${slots.length} equipped slot(s) saved`);
        }
        player.session.sendLine(
          '\r\n{DCommands: `gearset save <name>` | `gearset equip <name>` | `gearset delete <name>`{x',
        );
        return;
      }

      if (sub === 'save') {
        if (!setName) {
          player.session.sendLine(
            'Usage: `gearset save <loadoutName>` (e.g. `gearset save tank` or `gearset save dps`)',
          );
          return;
        }
        if (Object.keys(sets).length >= 8 && !(setName in sets)) {
          player.session.sendLine(
            '{RYou can save up to 8 equipment loadouts. Delete one with `gearset delete <name>`.{x',
          );
          return;
        }

        const snapshot: Record<string, SavedGearSlotEntry> = {};
        for (const [slot, item] of Object.entries(player.equipment)) {
          snapshot[slot] = buildSlotSignature(item);
        }
        sets[setName] = snapshot;
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(
          `{G*** Saved equipment loadout '${setName}' (${Object.keys(snapshot).length} worn slots recorded)! ***{x`,
        );
        return;
      }

      if (sub === 'delete' || sub === 'remove') {
        if (!setName || !(setName in sets)) {
          player.session.sendLine(`No saved loadout named '${setName}'.`);
          return;
        }
        delete sets[setName];
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(`{YDeleted equipment loadout '${setName}'.{x`);
        return;
      }

      if (sub === 'equip' || sub === 'load' || sub === 'wear') {
        if (!setName || !(setName in sets)) {
          player.session.sendLine(
            `No saved loadout named '${setName}'. Type \`gearset list\` to view saved profiles.`,
          );
          return;
        }
        if (player.targetId || player.pvpTargetId) {
          player.session.sendLine('{RYou cannot swap full equipment loadouts while in combat!{x');
          return;
        }

        const targetProfile = sets[setName];

        // Unequip all currently worn items back into inventory first
        for (const [slot, wornItem] of Object.entries(player.equipment)) {
          ItemStats.removeWearEffects(player, wornItem);
          player.inventory.push(wornItem);
          delete player.equipment[slot];
        }

        let equippedCount = 0;
        const missing: string[] = [];

        for (const [slot, sig] of Object.entries(targetProfile)) {
          const invIdx = player.inventory.findIndex((it) => matchesSignature(it, sig));
          if (invIdx === -1) {
            missing.push(`${slot}: ${sig.shortDesc}`);
            continue;
          }
          const [item] = player.inventory.splice(invIdx, 1);
          player.equipment[slot] = item;
          ItemStats.applyWearEffects(player, item);
          equippedCount++;
        }

        ItemStats.invalidateCache(player);
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(`{G*** Equipped loadout '${setName}' (${equippedCount} item(s) worn)! ***{x`);
        if (missing.length > 0) {
          player.session.sendLine(`{Y  Missing from inventory: ${missing.join(', ')}{x`);
        }
        return;
      }

      player.session.sendLine(
        'Usage: `gearset list` | `gearset save <name>` | `gearset equip <name>` | `gearset delete <name>`',
      );
    },
    ['loadout', 'spec'],
    {
      category: 'Equipment',
      usage: 'gearset save <name> | gearset equip <name> | gearset list | gearset delete <name>',
      description: 'Saves and swaps 16-slot equipment loadouts (Tank, DPS, Gathering, PvP) in one command.',
    },
  );
}
