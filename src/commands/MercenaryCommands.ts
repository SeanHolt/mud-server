import { eq } from 'drizzle-orm';
import type { AuditTargetType } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { PlayerPersistence } from '../db/PlayerPersistence.js';
import { characterMercenaries } from '../db/schema.js';
import type { SessionRouter } from '../states/ConnectionState.js';
import { type MenuEntry, MenuOlcState } from '../states/MenuOlcBase.js';
import type { LiveMercenary, LivePlayer, MercenaryRole } from '../world/Entities.js';
import { MERC_ROLE_TEMPLATES, MercenaryManager } from '../world/MercenaryManager.js';
import {
  findInventoryItem,
  findOnlinePlayer,
  getEffectiveItemMinLevel,
  hasRequiredLevel,
  isAtServiceHub,
  requireBuilder,
  resolveWearSlot,
} from '../world/PlayerUtils.js';
import type { CommandRegistry } from './CommandRegistry.js';

const VALID_ROLES: MercenaryRole[] = ['TANK', 'HEALER', 'DPS'];

function parseMercRole(raw: string | undefined): MercenaryRole | undefined {
  if (!raw) return undefined;
  const up = raw.trim().toUpperCase();
  return VALID_ROLES.includes(up as MercenaryRole) ? (up as MercenaryRole) : undefined;
}

export function registerMercenaryCommands(registry: CommandRegistry, router?: SessionRouter): void {
  registry.register(
    'hire',
    async (player, args, world) => {
      if (!isAtServiceHub(player, world, ['SAFE', 'INN'])) {
        player.session.sendLine(
          'You must visit Town Square (#1), an Inn, or a Safe Sanctuary to hire a mercenary.',
        );
        return;
      }

      const parts = args.trim().split(/\s+/).filter(Boolean);
      const role = parseMercRole(parts[0]);
      if (!role) {
        player.session.sendLine('\r\n{Y=== Mercenary Guild Contract Roster ==={x');
        for (const r of VALID_ROLES) {
          const tpl = MERC_ROLE_TEMPLATES[r];
          const owned = player.mercenaries.has(r);
          player.session.sendLine(
            `  {C%-7s{x — %-28s | Your Level Cost: {Y%d gold{x %s`,
            r,
            tpl.label,
            MercenaryManager.getHireCost(player.level),
            owned ? '{G[HIRED]{x' : '',
          );
        }
        player.session.sendLine('Usage: `hire <tank|healer|dps> [level]` (Max level = your current level)');
        return;
      }

      if (player.mercenaries.has(role)) {
        player.session.sendLine(
          `{YYou already have a ${role} mercenary under contract! Use \`merc summon ${role.toLowerCase()}\` to call them.{x`,
        );
        return;
      }

      const desiredLvl = parts[1] ? Number.parseInt(parts[1], 10) : player.level;
      if (Number.isNaN(desiredLvl) || desiredLvl < 1 || !hasRequiredLevel(player, desiredLvl)) {
        player.session.sendLine(
          `{RMercenary contract level must be between 1 and your current level (${player.level}).{x`,
        );
        return;
      }

      const cost = MercenaryManager.getHireCost(desiredLvl);
      if (player.gold < cost) {
        player.session.sendLine(
          `{RHiring a Level ${desiredLvl} ${role} mercenary costs ${cost} gold (you have ${player.gold} gold).{x`,
        );
        return;
      }

      // Dismiss any currently summoned mercenary so only 1 is active at a time
      for (const existing of player.mercenaries.values()) {
        existing.isSummoned = false;
      }

      player.gold -= cost;
      const newMerc = MercenaryManager.buildScaledMercenary(role, desiredLvl);
      player.mercenaries.set(role, newMerc);
      await PlayerPersistence.savePlayer(player);

      player.session.sendLine(
        `\r\n{G*** CONTRACT SIGNED! ${newMerc.name} (Level ${newMerc.level} ${role}) joins your party for ${cost} gold! ***{x`,
      );
      player.session.sendLine(
        'Use `merc equip <item>`, `merc eq`, `merc dismiss`, or `merc summon <type>` to manage your mercenary.',
      );
    },
    [],
    {
      category: 'General',
      usage: 'hire <tank|healer|dps> [level]',
      description:
        'Hires a persistent AI mercenary (1 of each role) up to your level for a gold contract fee.',
    },
  );

  registry.register(
    'merc',
    async (player, args, world) => {
      const parts = args.trim().split(/\s+/).filter(Boolean);
      const sub = (parts[0] || 'status').toLowerCase();

      if (sub === 'status' || sub === 'list') {
        player.session.sendLine('\r\n{Y=== Your Contracted Mercenary Roster (Max 1 Active) ==={x');
        if (player.mercenaries.size === 0) {
          player.session.sendLine(
            '  You have not hired any mercenaries yet. Visit a safe hub and type `hire`.',
          );
          return;
        }
        for (const merc of player.mercenaries.values()) {
          const status = merc.isIncapacitated
            ? `{RINCAPACITATED (Revive: ${MercenaryManager.getReviveCost(merc.level)}g){x`
            : merc.isSummoned
              ? '{G[ACTIVE]{x'
              : '{D[Barracks]{x';
          const nextXp = MercenaryManager.getExpForNextLevel(merc.level);
          player.session.sendLine(
            `  {C%-6s{x | {W%-20s{x | Lvl {Y%3d{x (%d/%d XP) | HP %d/%d | Mana %d/%d | %s`,
            merc.role,
            merc.name,
            merc.level,
            merc.exp,
            nextXp,
            merc.hp,
            MercenaryManager.getEffectiveMaxHp(merc),
            merc.mana,
            MercenaryManager.getEffectiveMaxMana(merc),
            status,
          );
        }
        player.session.sendLine(
          'Commands: `merc summon <type>`, `merc dismiss`, `merc equip <item>`, `merc unequip <slot>`, `merc eq`, `merc rename <name>`',
        );
        return;
      }
      if (sub === 'summon' || sub === 'call') {
        const role = parseMercRole(parts[1]);
        if (!role || !player.mercenaries.has(role)) {
          player.session.sendLine(
            'Usage: `merc summon <tank|healer|dps>` (must own that mercenary type first)',
          );
          return;
        }
        if (player.targetId) {
          player.session.sendLine('{RYou cannot summon or swap mercenaries while in combat!{x');
          return;
        }
        const targetMerc = player.mercenaries.get(role)!;
        if (targetMerc.isIncapacitated) {
          if (!isAtServiceHub(player, world, ['SAFE', 'INN'])) {
            player.session.sendLine(
              '{RYour incapacitated mercenary must be revived at Town Square (#1), an Inn, or a Safe Sanctuary.{x',
            );
            return;
          }
          const fee = MercenaryManager.getReviveCost(targetMerc.level);
          if (player.gold < fee) {
            player.session.sendLine(
              `{RReviving ${targetMerc.name} (Lvl ${targetMerc.level}) costs ${fee} gold.{x`,
            );
            return;
          }
          player.gold -= fee;
          targetMerc.isIncapacitated = false;
          targetMerc.hp = MercenaryManager.getEffectiveMaxHp(targetMerc);
          targetMerc.mana = MercenaryManager.getEffectiveMaxMana(targetMerc);
          player.session.sendLine(`{GPaid ${fee} gold to revive ${targetMerc.name}!{x`);
        }

        for (const m of player.mercenaries.values()) m.isSummoned = false;
        targetMerc.isSummoned = true;
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(
          `{G${targetMerc.name} (Level ${targetMerc.level} ${targetMerc.role}) reports to your side!{x`,
        );
        return;
      }

      if (sub === 'dismiss' || sub === 'recall') {
        const active = MercenaryManager.getActiveMercenary(player);
        if (!active) {
          player.session.sendLine('You do not have an active mercenary summoned right now.');
          return;
        }
        active.isSummoned = false;
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(`{Y${active.name} salutes and returns to the Barracks.{x`);
        return;
      }

      const activeMerc = MercenaryManager.getActiveMercenary(player);
      if (!activeMerc) {
        player.session.sendLine('Summon an active mercenary first with `merc summon <tank|healer|dps>`.');
        return;
      }

      if (sub === 'rename') {
        const newName = parts.slice(1).join(' ').trim();
        if (!newName || newName.length > 30) {
          player.session.sendLine('Usage: `merc rename <newName>` (1-30 characters)');
          return;
        }
        activeMerc.name = newName;
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(`{GYour ${activeMerc.role} mercenary is now named '${activeMerc.name}'.{x`);
        return;
      }

      if (sub === 'eq' || sub === 'equipment') {
        const gear = MercenaryManager.getMercGearBonuses(activeMerc);
        player.session.sendLine(
          `\r\n{Y=== ${activeMerc.name}'s Equipment (Lvl ${activeMerc.level} ${activeMerc.role}) ==={x`,
        );
        player.session.sendLine(
          `  Weapon Dice: {C${gear.weaponDice}{x | Bonus AC: {C+${gear.ac}{x | Hit: {C+${gear.hitroll}{x | Dam: {C+${gear.damroll}{x`,
        );
        const entries = Object.entries(activeMerc.equipment);
        if (entries.length === 0) {
          player.session.sendLine('  Nothing equipped. Use `merc equip <itemKeyword>` to outfit them.');
        } else {
          for (const [slot, item] of entries) {
            player.session.sendLine(`  {W<${slot.padEnd(8)}>{x ${item.shortDesc}`);
          }
        }
        return;
      }

      if (sub === 'equip' || sub === 'wear') {
        const itemQuery = parts.slice(1).join(' ');
        if (!itemQuery) {
          player.session.sendLine('Usage: `merc equip <itemKeyword>`');
          return;
        }
        const item = findInventoryItem(player, itemQuery);
        if (!item?.wearSlot) {
          player.session.sendLine('You are not carrying a wearable or wieldable item by that name.');
          return;
        }
        const minLvl = getEffectiveItemMinLevel(item, 0);
        if (activeMerc.level < minLvl) {
          player.session.sendLine(
            `{R${activeMerc.name} must be at least Level ${minLvl} to use ${item.shortDesc}.{x`,
          );
          return;
        }
        const targetSlot = resolveWearSlot(activeMerc.equipment, item.wearSlot)!;

        const prev = activeMerc.equipment[targetSlot];
        if (prev) player.inventory.push(prev);

        player.inventory = player.inventory.filter((i) => i !== item);
        activeMerc.equipment[targetSlot] = item;
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(`{GYou equip ${item.shortDesc} onto ${activeMerc.name} (${targetSlot}).{x`);
        return;
      }

      if (sub === 'unequip' || sub === 'remove') {
        const slotArg = (parts[1] || '').toUpperCase();
        const existing = activeMerc.equipment[slotArg];
        if (!existing) {
          player.session.sendLine('Usage: `merc unequip <slot>` (e.g. WIELD, BODY, HEAD, SHIELD)');
          return;
        }
        delete activeMerc.equipment[slotArg];
        player.inventory.push(existing);
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(
          `{YYou retrieve ${existing.shortDesc} from ${activeMerc.name}'s ${slotArg} slot.{x`,
        );
        return;
      }

      player.session.sendLine(
        'Usage: `merc [status|summon <type>|dismiss|equip <item>|unequip <slot>|eq|rename <name>]`',
      );
    },
    ['mercenary'],
    {
      category: 'General',
      usage: 'merc [status|summon <type>|dismiss|equip <item>|unequip <slot>|eq|rename <name>]',
      description: 'Manages your contracted AI mercenaries, summoning, revival, and 16-slot equipment.',
    },
  );
  registry.register(
    'mercedit',
    (player, args, world) => {
      if (!requireBuilder(player)) return;
      if (!router) {
        player.session.sendLine('OLC router is unavailable.');
        return;
      }
      const [targetName, roleRaw] = args.trim().split(/\s+/);
      const role = parseMercRole(roleRaw);
      if (!targetName || !role) {
        player.session.sendLine('Usage: `mercedit <onlinePlayerName> <tank|healer|dps>`');
        return;
      }
      const owner = findOnlinePlayer(world, targetName);
      if (!owner) {
        player.session.sendLine(`Player '${targetName}' is not currently online.`);
        return;
      }
      const merc = owner.mercenaries.get(role);
      if (!merc) {
        player.session.sendLine(`${owner.name} does not own a ${role} mercenary.`);
        return;
      }
      router.setState(player.session, new MercEditState(router, player, owner, merc));
    },
    [],
    {
      category: 'OLC / Admin',
      builderOnly: true,
      usage: 'mercedit <onlinePlayerName> <tank|healer|dps>',
      description: 'Opens an OLC editor for a specific player’s owned mercenary instance.',
    },
  );
}

class MercEditState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private owner: LivePlayer,
    private merc: LiveMercenary,
  ) {
    super(router, player);
  }

  protected getTitle(): string {
    return `OLC Mercenary Instance Editor [${this.owner.name}'s ${this.merc.role}: ${this.merc.name}]`;
  }

  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'MOB',
      targetId: this.merc.id ?? this.owner.characterId,
      snapshot: structuredClone({ owner: this.owner.name, ...this.merc }),
    };
  }

  protected async saveToDatabase(): Promise<void> {
    await PlayerPersistence.savePlayer(this.owner);
    if (this.merc.id) {
      await db
        .update(characterMercenaries)
        .set({
          name: this.merc.name,
          level: this.merc.level,
          exp: this.merc.exp,
          hp: this.merc.hp,
          maxHp: this.merc.maxHp,
          mana: this.merc.mana,
          maxMana: this.merc.maxMana,
          stats: this.merc.stats,
          isSummoned: this.merc.isSummoned,
          isIncapacitated: this.merc.isIncapacitated,
          updatedAt: new Date(),
        })
        .where(eq(characterMercenaries.id, this.merc.id));
    }
  }

  protected getEntries(): MenuEntry[] {
    return [
      {
        key: '1',
        label: 'Mercenary Name',
        valuePreview: () => this.merc.name,
        onSelect: () =>
          this.promptValue(this.player.session, 'New Mercenary Name', (v) => {
            this.merc.name = v;
          }),
      },
      {
        key: '2',
        label: 'Level & Rescale Base Vitals',
        valuePreview: () => `Lvl ${this.merc.level} (XP: ${this.merc.exp})`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter Level (1-100)', (v) => {
            const lvl = Number.parseInt(v, 10);
            if (!Number.isNaN(lvl) && lvl >= 1 && lvl <= 100) {
              const scaled = MercenaryManager.buildScaledMercenary(this.merc.role, lvl, this.merc.name);
              this.merc.level = lvl;
              this.merc.maxHp = scaled.maxHp;
              this.merc.hp = scaled.maxHp;
              this.merc.maxMana = scaled.maxMana;
              this.merc.mana = scaled.maxMana;
              this.merc.stats = scaled.stats;
            }
          }),
      },
      {
        key: '3',
        label: 'Current / Max HP',
        valuePreview: () => `${this.merc.hp}/${this.merc.maxHp}`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<hp> <maxHp>"', (v) => {
            const [h, mh] = v.split(/\s+/).map(Number);
            if (mh > 0) this.merc.maxHp = mh;
            if (h >= 0) this.merc.hp = Math.min(this.merc.maxHp, h);
          }),
      },
      {
        key: '4',
        label: 'Base Stats (STR DEX CON INT WIS)',
        valuePreview: () =>
          `STR ${this.merc.stats.str} DEX ${this.merc.stats.dex} CON ${this.merc.stats.con} INT ${this.merc.stats.int} WIS ${this.merc.stats.wis}`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<str> <dex> <con> <int> <wis>"', (v) => {
            const nums = v.split(/\s+/).map(Number);
            if (nums.length === 5 && nums.every((n) => !Number.isNaN(n) && n >= 1)) {
              this.merc.stats = { str: nums[0], dex: nums[1], con: nums[2], int: nums[3], wis: nums[4] };
            }
          }),
      },
      {
        key: '5',
        label: 'Status (Summoned / Incapacitated)',
        valuePreview: () =>
          `Summoned: ${this.merc.isSummoned ? 'YES' : 'NO'} | Incapacitated: ${this.merc.isIncapacitated ? 'YES' : 'NO'}`,
        onSelect: () => {
          this.merc.isIncapacitated = false;
          this.merc.isSummoned = !this.merc.isSummoned;
          if (this.merc.isSummoned) {
            for (const other of this.owner.mercenaries.values()) {
              if (other !== this.merc) other.isSummoned = false;
            }
          }
        },
      },
    ];
  }
}
