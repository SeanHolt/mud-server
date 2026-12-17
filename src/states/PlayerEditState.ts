import { eq } from 'drizzle-orm';
import { MAX_PLAYER_LEVEL } from '../combat/CombatManager.js';
import type { CharacterClass } from '../combat/Skills.js';
import { getRemortCount } from '../commands/RemortCommands.js';
import type { AuditTargetType } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { PlayerPersistence } from '../db/PlayerPersistence.js';
import { characterDungeonLockouts } from '../db/schema.js';
import type { LivePlayer } from '../world/Entities.js';
import { type PlayerRace, RACES } from '../world/Races.js';
import type { SessionRouter } from './ConnectionState.js';
import { type MenuEntry, MenuOlcState } from './MenuOlcBase.js';

export class PlayerEditState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    adminPlayer: LivePlayer,
    private target: LivePlayer,
  ) {
    super(router, adminPlayer);
  }

  protected getTitle(): string {
    return `OLC Player Editor [${this.target.name} — Char #${this.target.characterId}]`;
  }

  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'PLAYER',
      targetId: this.target.characterId,
      snapshot: structuredClone({
        name: this.target.name,
        characterClass: this.target.characterClass,
        level: this.target.level,
        exp: this.target.exp,
        ascensionExp: this.target.ascensionExp,
        talentPoints: this.target.talentPoints,
        trains: this.target.trains,
        practices: this.target.practices,
        gold: this.target.gold,
        bankGold: this.target.bankGold,
        maxHp: this.target.maxHp,
        maxMana: this.target.maxMana,
        maxMoves: this.target.maxMoves,
        stats: this.target.stats,
        roomId: this.target.roomId,
        flags: this.target.flags,
      }),
    };
  }

  protected async saveToDatabase(): Promise<void> {
    await PlayerPersistence.savePlayer(this.target);
  }

  protected getEntries(): MenuEntry[] {
    return [
      {
        key: '1',
        label: 'Class & Race',
        valuePreview: () => `${String(this.target.flags['race'] ?? 'HUMAN')} ${this.target.characterClass}`,
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<WARRIOR|MAGE|CLERIC|ROGUE> [HUMAN|ELF|DWARF|HALFLING]"',
            (v) => {
              const [clsRaw, raceRaw] = v.trim().split(/\s+/);
              const cls = clsRaw?.toUpperCase() as CharacterClass;
              if (['WARRIOR', 'MAGE', 'CLERIC', 'ROGUE'].includes(cls)) {
                this.target.characterClass = cls;
              }
              if (raceRaw) {
                const race = raceRaw.toUpperCase() as PlayerRace;
                if (race in RACES) this.target.flags['race'] = race;
              }
            },
          ),
      },
      {
        key: '2',
        label: 'Level & Remort Tier',
        valuePreview: () => `Level ${this.target.level} | Remort ${getRemortCount(this.target)}`,
        onSelect: () =>
          this.promptValue(this.player.session, `Enter "<level 1-${MAX_PLAYER_LEVEL}> [remortTier]"`, (v) => {
            const [lvlStr, remStr] = v.split(/\s+/);
            const lvl = Number.parseInt(lvlStr ?? '', 10);
            if (!Number.isNaN(lvl) && lvl >= 1 && lvl <= MAX_PLAYER_LEVEL) {
              this.target.level = lvl;
            }
            if (remStr !== undefined) {
              const rem = Number.parseInt(remStr, 10);
              if (!Number.isNaN(rem) && rem >= 0) this.target.flags['remortCount'] = rem;
            }
          }),
      },
      {
        key: '3',
        label: 'XP & Ascension XP',
        valuePreview: () => `XP: ${this.target.exp} | Ascension XP: ${this.target.ascensionExp}`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<exp> [ascensionExp]"', (v) => {
            const [expStr, ascStr] = v.split(/\s+/);
            const exp = Number.parseInt(expStr ?? '', 10);
            if (!Number.isNaN(exp) && exp >= 0) this.target.exp = exp;
            if (ascStr !== undefined) {
              const asc = Number.parseInt(ascStr, 10);
              if (!Number.isNaN(asc) && asc >= 0) this.target.ascensionExp = asc;
            }
          }),
      },
      {
        key: '4',
        label: 'Gold & Bank Vault',
        valuePreview: () => `Hand: ${this.target.gold}g | Vault: ${this.target.bankGold}g`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<gold> [bankGold]"', (v) => {
            const [gStr, bStr] = v.split(/\s+/);
            const g = Number.parseInt(gStr ?? '', 10);
            if (!Number.isNaN(g) && g >= 0) this.target.gold = g;
            if (bStr !== undefined) {
              const b = Number.parseInt(bStr, 10);
              if (!Number.isNaN(b) && b >= 0) this.target.bankGold = b;
            }
          }),
      },
      {
        key: '5',
        label: 'Trains / Pracs / TP',
        valuePreview: () =>
          `Trains: ${this.target.trains} | Practices: ${this.target.practices} | Talent Pts: ${this.target.talentPoints}`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<trains> <practices> <talentPoints>"', (v) => {
            const [t, p, tp] = v.split(/\s+/).map(Number);
            if (!Number.isNaN(t) && t >= 0) this.target.trains = t;
            if (!Number.isNaN(p) && p >= 0) this.target.practices = p;
            if (!Number.isNaN(tp) && tp >= 0) this.target.talentPoints = tp;
          }),
      },
      {
        key: '6',
        label: 'Base Stats',
        valuePreview: () =>
          `STR:${this.target.stats.str} DEX:${this.target.stats.dex} CON:${this.target.stats.con} INT:${this.target.stats.int} WIS:${this.target.stats.wis}`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<str> <dex> <con> <int> <wis>"', (v) => {
            const [str, dex, con, int, wis] = v.split(/\s+/).map(Number);
            if (str >= 1) this.target.stats.str = str;
            if (dex >= 1) this.target.stats.dex = dex;
            if (con >= 1) this.target.stats.con = con;
            if (int >= 1) this.target.stats.int = int;
            if (wis >= 1) this.target.stats.wis = wis;
          }),
      },
      {
        key: '7',
        label: 'Base Max Vitals',
        valuePreview: () =>
          `MaxHP: ${this.target.maxHp} | MaxMana: ${this.target.maxMana} | MaxMoves: ${this.target.maxMoves}`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<maxHp> <maxMana> <maxMoves>"', (v) => {
            const [hp, mp, mv] = v.split(/\s+/).map(Number);
            if (hp >= 1) {
              this.target.maxHp = hp;
              this.target.hp = hp;
            }
            if (mp >= 0) {
              this.target.maxMana = mp;
              this.target.mana = mp;
            }
            if (mv >= 1) {
              this.target.maxMoves = mv;
              this.target.moves = mv;
            }
          }),
      },
      {
        key: '8',
        label: 'Current Room ID',
        valuePreview: () =>
          `#${this.target.roomId} (${this.router.world.rooms.get(this.target.roomId)?.title ?? 'Unknown'})`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Destination Room ID', (v) => {
            const destId = Number.parseInt(v, 10);
            const dest = this.router.world.rooms.get(destId);
            if (dest) {
              this.router.world.rooms.get(this.target.roomId)?.players.delete(this.target.characterId);
              this.target.roomId = dest.id;
              dest.players.set(this.target.characterId, this.target);
            }
          }),
      },
      {
        key: '9',
        label: 'Clear Dungeon Lockouts',
        valuePreview: () => 'Reset all active dungeon/raid cooldowns for this player',
        onSelect: async () => {
          await db
            .delete(characterDungeonLockouts)
            .where(eq(characterDungeonLockouts.characterId, this.target.characterId));
          this.player.session.sendLine(`{GCleared all dungeon/raid lockouts for ${this.target.name}.{x`);
          this.enter(this.player.session);
        },
      },
    ];
  }
}
