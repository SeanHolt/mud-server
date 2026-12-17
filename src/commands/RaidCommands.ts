import { eq } from 'drizzle-orm';
import type { AuditTargetType } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { type RaidBossConfig, type RaidWingRecord, raidWings } from '../db/schema.js';
import type { ConnectionState, SessionRouter } from '../states/ConnectionState.js';
import { type MenuEntry, MenuOlcState } from '../states/MenuOlcBase.js';
import type { LivePlayer } from '../world/Entities.js';
import { hasRequiredLevel, isAtServiceHub, requireBuilder } from '../world/PlayerUtils.js';
import { RAID_TOKEN_SHOP, RaidManager } from '../world/RaidManager.js';
import type { CommandRegistry } from './CommandRegistry.js';
import { GroupManager } from './GroupCommands.js';

export function registerRaidCommands(registry: CommandRegistry, router?: SessionRouter): void {
  registry.register(
    'raid',
    (player, args, world) => {
      const parts = args.trim().split(/\s+/).filter(Boolean);
      const sub = (parts[0] || 'list').toLowerCase();

      if (sub === 'list' || sub === 'wings') {
        const week = RaidManager.getCurrentWeekKey();
        const availableWings = RaidManager.getAvailableWings(world);
        player.session.sendLine(`\r\n{M=== Endgame Raid Wings (Weekly Lockout Cycle: ${week}) ==={x`);
        player.session.sendLine(`  Your Astral Raid Tokens: {Y${RaidManager.getRaidTokens(player)}{x\r\n`);
        for (const wing of availableWings) {
          const bossStatuses = wing.bosses
            .map((b) => {
              const locked = RaidManager.isBossLockedOut(player, b.bossKey);
              return `${b.name.replace(/\{[a-zA-Z]/g, '')} ${locked ? '{R[LOCKED]{x' : '{G[READY]{x'}`;
            })
            .join(' -> ');
          player.session.sendLine(
            `  {W%-14s{x | {C%s{x (Min Lvl %d | %s)`,
            wing.key,
            wing.name,
            wing.minLevel,
            wing.recommendedPlayers,
          );
          player.session.sendLine(`    Bosses: %s`, bossStatuses);
        }
        player.session.sendLine(
          '\r\nCommands: `raid enter <wingKey>`, `raid leave`, `raid tokens`, `raid redeem <itemKey>`',
        );
        return;
      }

      if (sub === 'enter' || sub === 'start') {
        const wingKey = (parts[1] || '').toLowerCase();
        const wing = RaidManager.getWing(wingKey, world);
        if (!wing) {
          const keys = RaidManager.getAvailableWings(world)
            .map((w) => w.key)
            .join('|');
          player.session.sendLine(`Usage: \`raid enter <${keys}>\``);
          return;
        }
        if (!isAtServiceHub(player, world, ['SAFE', 'INN'])) {
          player.session.sendLine(
            'You must gather at Town Square (#1), an Astral Nexus, or a Safe Sanctuary to open a Raid Portal.',
          );
          return;
        }
        if (!hasRequiredLevel(player, wing.minLevel)) {
          player.session.sendLine(`{RYou must be at least Level ${wing.minLevel} to enter ${wing.name}.{x`);
          return;
        }

        const party = GroupManager.getPartyMembers(player.characterId, world).filter(
          (m) => m.roomId === player.roomId,
        );
        const members = party.length > 0 ? party : [player];
        for (const m of members) {
          if (!hasRequiredLevel(m, wing.minLevel)) {
            player.session.sendLine(
              `{RParty member ${m.name} does not meet the Level ${wing.minLevel} requirement.{x`,
            );
            return;
          }
        }

        const inst = RaidManager.createRaidInstance(wing.key, members, world);
        if (!inst) {
          player.session.sendLine('{RFailed to initialize raid instance.{x');
          return;
        }
        player.session.sendLine(
          `\r\n{M*** RAID PORTAL OPENED: ${wing.name} (${members.length} Raider(s)) ***{x`,
        );
        return;
      }

      if (sub === 'leave' || sub === 'exit') {
        if (!RaidManager.leaveRaid(player, world)) {
          player.session.sendLine('You are not currently inside an active raid instance.');
        }
        return;
      }

      if (sub === 'tokens' || sub === 'redeem' || sub === 'vendor') {
        const tokens = RaidManager.getRaidTokens(player);
        const pick = (parts[1] || '').toLowerCase();
        if (!pick) {
          player.session.sendLine(`\r\n{Y=== Astral Raid Token Quartermaster (Your Tokens: ${tokens}) ==={x`);
          for (const item of RAID_TOKEN_SHOP) {
            player.session.sendLine(
              `  {W%-8s{x | {Y%2d Tokens{x | %-10s | %s`,
              item.key,
              item.cost,
              item.wearSlot,
              item.name,
            );
          }
          player.session.sendLine('\r\nUsage: `raid redeem <weapon|staff|chest|helm|trinket>`');
          return;
        }

        if (!isAtServiceHub(player, world, ['SAFE', 'INN'])) {
          player.session.sendLine(
            'Visit Town Square (#1) or any Safe Sanctuary to redeem Astral Raid Tokens.',
          );
          return;
        }
        const entry = RAID_TOKEN_SHOP.find((i) => i.key === pick);
        if (!entry) {
          player.session.sendLine('Invalid token item. Type `raid redeem` to view available raid gear.');
          return;
        }
        if (tokens < entry.cost) {
          player.session.sendLine(`{RYou need ${entry.cost} Astral Raid Tokens (you have ${tokens}).{x`);
          return;
        }

        player.flags['raid_tokens'] = tokens - entry.cost;
        player.inventory.push({
          templateId: 0,
          keywords: entry.name
            .replace(/\{[a-zA-Z]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ''),
          shortDesc: entry.name,
          longDesc: `${entry.name} rests here, humming with astral raid power.`,
          itemType: entry.itemType,
          wearSlot: entry.wearSlot,
          properties: { ...entry.properties },
        });
        player.session.sendLine(`{GYou redeem ${entry.cost} Astral Raid Tokens for ${entry.name}!{x`);
        return;
      }

      player.session.sendLine('Usage: `raid [list|enter <wingKey>|leave|tokens|redeem <itemKey>]`');
    },
    ['raids'],
    {
      category: 'Combat',
      usage: 'raid [list|enter <void_vault|shattered_sun|astral_core>|leave|tokens|redeem <item>]',
      description:
        'Enters multi-boss endgame raid wings with weekly lockouts and redeems Astral Raid Tokens for Mythic gear.',
    },
  );

  registry.register(
    'interrupt',
    (player, _args, world) => {
      if (!player.targetId) {
        player.session.sendLine('You must be in combat with a casting boss to interrupt!');
        return;
      }
      const room = world.rooms.get(player.roomId);
      const mob = room?.mobs.get(player.targetId);
      if (!room || !mob) {
        player.session.sendLine('Your target is not here.');
        return;
      }
      if (!RaidManager.tryInterruptBoss(player, mob, room)) {
        player.session.sendLine(`{Y${mob.shortDesc} is not currently channeling an interruptible spell.{x`);
      }
    },
    ['kickspell', 'disrupt'],
    {
      category: 'Combat',
      usage: 'interrupt',
      description: 'Interrupts an enemy raid boss while they are channeling a telegraphed wipe mechanic.',
    },
  );

  registry.register(
    'raidedit',
    async (player, args, world) => {
      if (!requireBuilder(player)) return;
      if (!router) {
        player.session.sendLine('OLC router is unavailable.');
        return;
      }
      const key = args.trim().toLowerCase();
      if (!key) {
        const keys = Array.from(world.raidWings.keys()).join(', ') || 'None seeded';
        player.session.sendLine(`Usage: \`raidedit <wingKey>\` (Available: ${keys})`);
        return;
      }
      let record = world.raidWings.get(key);
      if (!record) {
        const fallback = RaidManager.getWing(key, world);
        if (!fallback) {
          player.session.sendLine(`Unknown raid wing '${key}'. Run \`npm run db:seed:raids\` first.`);
          return;
        }
        const [inserted] = await db
          .insert(raidWings)
          .values({
            wingKey: fallback.key,
            name: fallback.name,
            minLevel: fallback.minLevel,
            recommendedPlayers: fallback.recommendedPlayers,
            description: fallback.description,
            bosses: fallback.bosses,
          })
          .onConflictDoNothing()
          .returning();
        if (inserted) {
          world.raidWings.set(inserted.wingKey, inserted);
          record = inserted;
        }
      }
      if (!record) return;
      router.setState(player.session, new RaidEditState(router, player, record));
    },
    [],
    {
      category: 'OLC / Admin',
      builderOnly: true,
      usage: 'raidedit <wingKey>',
      description: 'Opens an OasisOLC editor for an endgame raid wing and its 3 bosses.',
    },
  );
}

export class RaidEditState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private wing: RaidWingRecord,
  ) {
    super(router, player);
  }

  protected getTitle(): string {
    return `OLC Raid Wing Editor [${this.wing.wingKey}]`;
  }

  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'DUNGEON',
      targetId: this.wing.id,
      snapshot: structuredClone(this.wing),
    };
  }

  protected async saveToDatabase(): Promise<void> {
    await db
      .update(raidWings)
      .set({
        name: this.wing.name,
        minLevel: this.wing.minLevel,
        recommendedPlayers: this.wing.recommendedPlayers,
        description: this.wing.description,
        bosses: this.wing.bosses,
      })
      .where(eq(raidWings.id, this.wing.id));
    this.router.world.raidWings.set(this.wing.wingKey, this.wing);
  }

  protected getEntries(): MenuEntry[] {
    const bossEntries: MenuEntry[] = this.wing.bosses.map((boss, idx) => ({
      key: String(idx + 4),
      label: `Boss #${idx + 1}`,
      valuePreview: () => `${boss.name} (Lvl ${boss.level}, ${boss.maxHp} HP, ${boss.tokenReward} Tokens)`,
      onSelect: () => {
        this.router.setState(
          this.player.session,
          new RaidBossEditSubMenuState(this.router, this.player, this.wing, boss, idx, this),
        );
      },
    }));

    return [
      {
        key: '1',
        label: 'Wing Name',
        valuePreview: () => this.wing.name,
        onSelect: () =>
          this.promptValue(this.player.session, 'Wing Name', (v) => {
            this.wing.name = v;
          }),
      },
      {
        key: '2',
        label: 'Min Level & Party Size',
        valuePreview: () => `Lvl ${this.wing.minLevel} | ${this.wing.recommendedPlayers}`,
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<minLevel> <recommendedPlayers>" (e.g. 105 3-6 Players)',
            (v) => {
              const [lvlRaw, ...rest] = v.split(/\s+/);
              const lvl = Number.parseInt(lvlRaw ?? '', 10);
              if (!Number.isNaN(lvl) && lvl >= 1) this.wing.minLevel = lvl;
              if (rest.length > 0) this.wing.recommendedPlayers = rest.join(' ');
            },
          ),
      },
      {
        key: '3',
        label: 'Wing Description',
        valuePreview: () => this.wing.description.slice(0, 44),
        onSelect: () =>
          this.editMultiline(this.player.session, 'Raid Wing Description', this.wing.description, (t) => {
            this.wing.description = t;
          }),
      },
      ...bossEntries,
    ];
  }
}

class RaidBossEditSubMenuState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private wing: RaidWingRecord,
    private boss: RaidBossConfig,
    private bossIndex: number,
    private parentEditor: RaidEditState,
  ) {
    super(router, player);
  }

  protected getTitle(): string {
    return `OLC Raid Boss #${this.bossIndex + 1} [${this.wing.wingKey} -> ${this.boss.bossKey}]`;
  }

  protected override getParentState(): ConnectionState | null {
    return this.parentEditor;
  }

  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'DUNGEON',
      targetId: this.wing.id,
      snapshot: structuredClone(this.wing),
    };
  }

  protected async saveToDatabase(): Promise<void> {
    await db.update(raidWings).set({ bosses: this.wing.bosses }).where(eq(raidWings.id, this.wing.id));
    this.router.world.raidWings.set(this.wing.wingKey, this.wing);
  }

  protected getEntries(): MenuEntry[] {
    return [
      {
        key: '1',
        label: 'Boss Display Name',
        valuePreview: () => this.boss.name,
        onSelect: () =>
          this.promptValue(this.player.session, 'Boss Name', (v) => {
            this.boss.name = v;
          }),
      },
      {
        key: '2',
        label: 'Level & Max HP',
        valuePreview: () => `Lvl ${this.boss.level} / ${this.boss.maxHp} HP`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<level> <maxHp>" (e.g. 115 55000)', (v) => {
            const [lvl, hp] = v.split(/\s+/).map(Number);
            if (lvl > 0) this.boss.level = lvl;
            if (hp > 0) this.boss.maxHp = hp;
          }),
      },
      {
        key: '3',
        label: 'Damage Dice',
        valuePreview: () => this.boss.damageDice,
        onSelect: () =>
          this.promptValue(this.player.session, 'Damage Dice (e.g. 20d12+140)', (v) => {
            this.boss.damageDice = v;
          }),
      },
      {
        key: '4',
        label: 'Token, XP & Gold Rewards',
        valuePreview: () =>
          `${this.boss.tokenReward} Tokens | ${this.boss.expReward} XP | ${this.boss.goldReward}g`,
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<tokens> <exp> <gold>" (e.g. 12 160000 50000)',
            (v) => {
              const [tok, xp, gp] = v.split(/\s+/).map(Number);
              if (!Number.isNaN(tok)) this.boss.tokenReward = Math.max(1, tok);
              if (!Number.isNaN(xp)) this.boss.expReward = Math.max(0, xp);
              if (!Number.isNaN(gp)) this.boss.goldReward = Math.max(0, gp);
            },
          ),
      },
      {
        key: '5',
        label: 'Interruptible Wipe Spell',
        valuePreview: () => `${this.boss.telegraphSpell} (${this.boss.telegraphDamage} dmg)`,
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<damage> <spellName>" (e.g. 1650 Unmaking of Worlds)',
            (v) => {
              const [dmgRaw, ...spellParts] = v.split(/\s+/);
              const dmg = Number.parseInt(dmgRaw ?? '', 10);
              if (!Number.isNaN(dmg) && dmg > 0) this.boss.telegraphDamage = dmg;
              if (spellParts.length > 0) this.boss.telegraphSpell = spellParts.join(' ');
            },
          ),
      },
      {
        key: '6',
        label: 'AI / Weakness Flags',
        valuePreview: () => `[${this.boss.aiFlags.join(', ')}]`,
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter space-separated flags (e.g. SENTINEL AGGRESSIVE ENRAGE_50 WEAK_FORCE)',
            (v) => {
              this.boss.aiFlags = v
                .split(/\s+/)
                .map((f) => f.toUpperCase())
                .filter(Boolean);
            },
          ),
      },
    ];
  }
}
