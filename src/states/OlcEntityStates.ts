import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { mobTemplates, itemTemplates, equipmentSets } from '../db/schema.js';
import { SessionRouter } from './ConnectionState.js';
import { MenuEntry, MenuOlcState } from './MenuOlcBase.js';
import { LivePlayer } from '../world/Entities.js';
import { MobTemplate, ItemTemplate } from '../world/World.js';
import { AuditTargetType } from '../db/AuditLogger.js';
import { syncEquipmentSetsFromWorld } from '../world/EquipmentSets.js';
import { BOSS_ABILITY_OPTIONS } from '../combat/BossMechanics.js';

const MOB_BEHAVIOR_OPTIONS = [
  'SENTINEL', 'WANDER', 'AGGRESSIVE', 'ASSIST', 'SHOPKEEPER',
  'WEAK_FIRE', 'WEAK_ICE', 'WEAK_LIGHTNING', 'WEAK_HOLY', 'WEAK_SHADOW', 'WEAK_PHYSICAL',
  'RES_FIRE', 'RES_ICE', 'RES_LIGHTNING', 'RES_HOLY', 'RES_SHADOW', 'RES_PHYSICAL', 'GUILDMASTER',
];
const MOB_ELEMENT_OPTIONS = [
  'WEAK_FIRE', 'RES_FIRE',
  'WEAK_ICE', 'RES_ICE',
  'WEAK_LIGHTNING', 'RES_LIGHTNING',
  'WEAK_HOLY', 'RES_HOLY',
  'WEAK_SHADOW', 'RES_SHADOW',
  'WEAK_PHYSICAL', 'RES_PHYSICAL',
];

export class MobEditState extends MenuOlcState {
  constructor(router: SessionRouter, player: LivePlayer, private mob: MobTemplate) {
    super(router, player);
  }
  protected getAuditTarget(): { targetType: AuditTargetType; targetId: number; snapshot: Record<string, unknown> } {
    return {
      targetType: 'MOB',
      targetId: this.mob.id,
      snapshot: structuredClone({ ...this.mob }),
    };
  }
  protected getTitle(): string {
    return `OLC Mob Editor [Mob #${this.mob.id}]`;
  }

  protected async saveToDatabase(): Promise<void> {
    await db.update(mobTemplates).set(this.mob).where(eq(mobTemplates.id, this.mob.id));
    this.router.world.mobPrototypes.set(this.mob.id, this.mob);
  }

  protected getEntries(): MenuEntry[] {
    return [
      { key: '1', label: 'Keywords', valuePreview: () => this.mob.keywords, onSelect: () => this.promptValue(this.player.session, 'Keywords', (v) => { this.mob.keywords = v; }) },
      { key: '2', label: 'Short Desc', valuePreview: () => this.mob.shortDesc, onSelect: () => this.promptValue(this.player.session, 'Short Description', (v) => { this.mob.shortDesc = v; }) },
      { key: '3', label: 'Long Desc', valuePreview: () => this.mob.longDesc.slice(0, 44), onSelect: () => this.editMultiline(this.player.session, 'Mob Long Description', this.mob.longDesc, (t) => { this.mob.longDesc = t; }) },
      {
        key: '4', label: 'Level & Max HP', valuePreview: () => `Lvl ${this.mob.level} / ${this.mob.maxHp} HP`, onSelect: () => this.promptValue(this.player.session, 'Enter "<level> <maxHp>" (e.g. 5 140)', (v) => {
          const [lvl, hp] = v.split(/\s+/).map(Number);
          if (lvl > 0) this.mob.level = lvl;
          if (hp > 0) this.mob.maxHp = hp;
        })
      },
      { key: '5', label: 'Damage Dice', valuePreview: () => this.mob.damageDice, onSelect: () => this.promptValue(this.player.session, 'Damage Dice (e.g. 2d6+3)', (v) => { this.mob.damageDice = v; }) },
      {
        key: '6', label: 'XP & Gold Reward', valuePreview: () => `${this.mob.expReward} XP / ${this.mob.goldReward} Gold`, onSelect: () => this.promptValue(this.player.session, 'Enter "<exp> <gold>" (e.g. 120 35)', (v) => {
          const [xp, gp] = v.split(/\s+/).map(Number);
          if (!Number.isNaN(xp)) this.mob.expReward = Math.max(0, xp);
          if (!Number.isNaN(gp)) this.mob.goldReward = Math.max(0, gp);
        })
      },
      {
        key: '7', label: 'Spawn Room ID', valuePreview: () => String(this.mob.spawnRoomId ?? 'None'), onSelect: () => this.promptValue(this.player.session, 'Spawn Room ID (0 for none)', (v) => {
          const id = Number.parseInt(v, 10);
          this.mob.spawnRoomId = id > 0 ? id : null;
        })
      },
      {
        key: '8',
        label: 'Behavior Flags',
        valuePreview: () =>
          `[${this.mob.aiFlags
            .filter(
              (f) =>
                !f.startsWith('SHOP_') &&
                !f.startsWith('LOOT_') &&
                !f.startsWith('WEAK_') &&
                !f.startsWith('RES_') &&
                !(BOSS_ABILITY_OPTIONS as readonly string[]).includes(f)
            )
            .join(', ')}]`,
        onSelect: () =>
          this.editFlags(
            this.player.session,
            'Mob Behavior Flags',
            MOB_BEHAVIOR_OPTIONS,
            () =>
              this.mob.aiFlags.filter(
                (f) =>
                  !f.startsWith('SHOP_') &&
                  !f.startsWith('LOOT_') &&
                  !f.startsWith('WEAK_') &&
                  !f.startsWith('RES_') &&
                  !(BOSS_ABILITY_OPTIONS as readonly string[]).includes(f)
              ),
            (next) => {
              const preserved = this.mob.aiFlags.filter(
                (f) =>
                  f.startsWith('SHOP_') ||
                  f.startsWith('LOOT_') ||
                  f.startsWith('WEAK_') ||
                  f.startsWith('RES_') ||
                  (BOSS_ABILITY_OPTIONS as readonly string[]).includes(f)
              );
              this.mob.aiFlags = [...next, ...preserved];
            }
          ),
      },
      {
        key: '9', label: 'Shop Stock IDs', valuePreview: () => this.mob.aiFlags.filter((f) => f.startsWith('SHOP_')).map((f) => f.slice(5)).join(', ') || 'None', onSelect: () => this.promptValue(this.player.session, 'Enter item IDs to toggle in shop (e.g. 1 2 3)', (v) => {
          for (const token of v.split(/\s+/)) {
            const id = Number.parseInt(token, 10);
            if (Number.isNaN(id)) continue;
            const tag = `SHOP_${id}`;
            if (this.mob.aiFlags.includes(tag)) this.mob.aiFlags = this.mob.aiFlags.filter((f) => f !== tag);
            else this.mob.aiFlags.push(tag);
          }
          if (this.mob.aiFlags.some((f) => f.startsWith('SHOP_')) && !this.mob.aiFlags.includes('SHOPKEEPER')) {
            this.mob.aiFlags.push('SHOPKEEPER');
          }
        })
      },
      {
        key: '10',
        label: 'Loot Drop Table',
        valuePreview: () =>
          this.mob.aiFlags
            .filter((f) => f.startsWith('LOOT_'))
            .map((f) => {
              const [, itemId, chance] = f.split('_');
              return `#${itemId} (${chance}%)`;
            })
            .join(', ') || 'Default Zone Random',
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<itemId> <chance 1-100 | 0 to remove>" (e.g. 15 25)',
            (v) => {
              const [idStr, chanceStr] = v.split(/\s+/);
              const itemId = Number.parseInt(idStr ?? '', 10);
              const chance = Number.parseInt(chanceStr ?? '', 10);
              if (Number.isNaN(itemId) || Number.isNaN(chance)) return;

              // Remove any existing drop rule for this itemId
              this.mob.aiFlags = this.mob.aiFlags.filter((f) => !f.startsWith(`LOOT_${itemId}_`));

              if (chance > 0) {
                const clamped = Math.min(100, Math.max(1, chance));
                this.mob.aiFlags.push(`LOOT_${itemId}_${clamped}`);
              }
            }
          ),
      },
      {
        key: '11',
        label: 'Elemental Traits',
        valuePreview: () =>
          `[${this.mob.aiFlags.filter((f) => f.startsWith('WEAK_') || f.startsWith('RES_')).join(', ') || 'None'}]`,
        onSelect: () =>
          this.editFlags(
            this.player.session,
            'Elemental Weaknesses & Resistances',
            MOB_ELEMENT_OPTIONS,
            () => this.mob.aiFlags.filter((f) => f.startsWith('WEAK_') || f.startsWith('RES_')),
            (next) => {
              const preserved = this.mob.aiFlags.filter((f) => !f.startsWith('WEAK_') && !f.startsWith('RES_'));
              this.mob.aiFlags = [...preserved, ...next];
            }
          ),
      },
      {
        key: '12',
        label: 'Home Spawn Room',
        valuePreview: () => {
          if (!this.mob.spawnRoomId) return 'None (Manual Spawn Only)';
          const r = this.router.world.rooms.get(this.mob.spawnRoomId);
          return `#${this.mob.spawnRoomId}${r ? ` (${r.title})` : ''}`;
        },
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter Room ID (or "here" for current room, "0" to clear)',
            (v) => {
              if (v.toLowerCase() === 'here') {
                this.mob.spawnRoomId = this.player.roomId;
                return;
              }
              const id = Number.parseInt(v, 10);
              if (!Number.isNaN(id)) {
                this.mob.spawnRoomId = id > 0 ? id : null;
              }
            }
          ),
      },
      {
        key: '13',
        label: 'Boss Abilities',
        valuePreview: () =>
          `[${this.mob.aiFlags.filter((f) => (BOSS_ABILITY_OPTIONS as readonly string[]).includes(f)).join(', ') || 'None'}]`,
        onSelect: () =>
          this.editFlags(
            this.player.session,
            'Boss Special Combat Abilities & Enrage',
            [...BOSS_ABILITY_OPTIONS],
            () => this.mob.aiFlags.filter((f) => (BOSS_ABILITY_OPTIONS as readonly string[]).includes(f)),
            (next) => {
              const preserved = this.mob.aiFlags.filter(
                (f) => !(BOSS_ABILITY_OPTIONS as readonly string[]).includes(f)
              );
              this.mob.aiFlags = [...preserved, ...next];
            }
          ),
      },


    ];
  }
}

export class ItemEditState extends MenuOlcState {
  constructor(router: SessionRouter, player: LivePlayer, private item: ItemTemplate) {
    super(router, player);
  }
  protected getAuditTarget(): { targetType: AuditTargetType; targetId: number; snapshot: Record<string, unknown> } {
    return {
      targetType: 'ITEM',
      targetId: this.item.id,
      snapshot: structuredClone({ ...this.item }),
    };
  }
  protected getTitle(): string {
    return `OLC Item Editor [Item #${this.item.id}]`;
  }

  protected async saveToDatabase(): Promise<void> {
    await db.update(itemTemplates).set(this.item).where(eq(itemTemplates.id, this.item.id));
    this.router.world.itemPrototypes.set(this.item.id, this.item);
  }

  protected getEntries(): MenuEntry[] {
    return [
      { key: '1', label: 'Keywords', valuePreview: () => this.item.keywords, onSelect: () => this.promptValue(this.player.session, 'Keywords', (v) => { this.item.keywords = v; }) },
      { key: '2', label: 'Short Desc', valuePreview: () => this.item.shortDesc, onSelect: () => this.promptValue(this.player.session, 'Short Description', (v) => { this.item.shortDesc = v; }) },
      { key: '3', label: 'Long Desc', valuePreview: () => this.item.longDesc.slice(0, 44), onSelect: () => this.editMultiline(this.player.session, 'Item Ground Description', this.item.longDesc, (t) => { this.item.longDesc = t; }) },
      {
        key: '4', label: 'Item Type', valuePreview: () => this.item.itemType, onSelect: () => this.promptValue(this.player.session, 'Type (WEAPON|ARMOR|CONSUMABLE|CONTAINER|KEY|MISC)', (v) => {
          const up = v.toUpperCase() as ItemTemplate['itemType'];
          if (['WEAPON', 'ARMOR', 'CONSUMABLE', 'CONTAINER', 'KEY', 'MISC'].includes(up)) this.item.itemType = up;
        })
      },
      {
        key: '5',
        label: 'Wear Slot',
        valuePreview: () => this.item.wearSlot ?? 'NONE',
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Slot (LIGHT, HEAD, NECK, BODY, BACK, WAIST, ARMS, HANDS, WRIST_L, WRIST_R, FINGER_L, FINGER_R, LEGS, FEET, WIELD, SHIELD, or "none")',
            (v) => {
              const up = v.trim().toUpperCase();
              const valid = ['LIGHT', 'HEAD', 'NECK', 'BODY', 'BACK', 'WAIST', 'ARMS', 'HANDS', 'WRIST_L', 'WRIST_R', 'FINGER_L', 'FINGER_R', 'LEGS', 'FEET', 'WIELD', 'SHIELD'];
              if (up === 'NONE') {
                this.item.wearSlot = null;
              } else if (valid.includes(up)) {
                this.item.wearSlot = up;
              }
            }
          ),
      },
      {
        key: '6', label: 'Stat / Value Prop', valuePreview: () => JSON.stringify(this.item.properties), onSelect: () => this.promptValue(this.player.session, 'Enter "<key> <val|none>" (damageDice, ac, hitroll, damroll, str, dex, con, int, wis, maxHp, maxMana, healHp, healMana, capacity, keyId, value)', (v) => {
          const [k, ...rest] = v.split(/\s+/);
          const raw = rest.join(' ');
          if (!k || !raw) return;
          const next = { ...this.item.properties };
          if (raw.toLowerCase() === 'none') delete next[k];
          else if (!Number.isNaN(Number(raw))) next[k] = Number(raw);
          else next[k] = raw;
          this.item.properties = next;
        })
      },
      {
        key: '7', label: 'Wear Spell', valuePreview: () => String(this.item.properties.wearSpell ?? 'None'), onSelect: () => this.promptValue(this.player.session, 'Wear Spell (sanctuary|haste|infravision|detect invis|fly|none)', (v) => {
          const next = { ...this.item.properties };
          if (v.toLowerCase() === 'none') delete next.wearSpell;
          else next.wearSpell = v.toLowerCase();
          this.item.properties = next;
        })
      },
      {
        key: '8', label: 'Weapon Proc', valuePreview: () => this.item.properties.procSpell ? `${this.item.properties.procSpell} (${this.item.properties.procChance ?? 15}%)` : 'None', onSelect: () => this.promptValue(this.player.session, 'Enter "<spell|none> [chance 1-75]" (e.g. fireball 20)', (v) => {
          const next = { ...this.item.properties };
          const parts = v.split(/\s+/);
          if (parts[0].toLowerCase() === 'none') {
            delete next.procSpell;
            delete next.procChance;
          } else {
            const maybeNum = Number.parseInt(parts[parts.length - 1], 10);
            const hasNum = !Number.isNaN(maybeNum) && parts.length >= 2;
            next.procSpell = (hasNum ? parts.slice(0, -1).join(' ') : parts.join(' ')).toLowerCase();
            next.procChance = Math.min(75, Math.max(1, hasNum ? maybeNum : 15));
          }
          this.item.properties = next;
        })
      },
      {
        key: '9',
        label: 'Level & Bind Rule',
        valuePreview: () => {
          const lvl = this.item.properties.minLevel ?? 1;
          const boe = this.item.properties.bindOnEquip ? 'Bind-on-Equip' : 'Unbound';
          return `Min Lvl ${lvl} | ${boe}`;
        },
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<minLevel> <boe|unbound>" (e.g. 15 boe)',
            (v) => {
              const [lvlStr, bindStr] = v.split(/\s+/);
              const next = { ...this.item.properties };
              const lvl = Number.parseInt(lvlStr ?? '', 10);
              if (!Number.isNaN(lvl) && lvl >= 1) {
                if (lvl === 1) delete next.minLevel;
                else next.minLevel = lvl;
              }
              if (bindStr?.toLowerCase() === 'boe') {
                next.bindOnEquip = true;
              } else if (bindStr?.toLowerCase() === 'unbound') {
                delete next.bindOnEquip;
              }
              this.item.properties = next;
            }
          ),
      },
      {
        key: '10',
        label: 'Equipment Set',
        valuePreview: () => this.item.setName ?? 'None',
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter Set ID, Set Name (creates if new), or "none"',
            async (v) => {
              if (v.toLowerCase() === 'none') {
                this.item.setName = null;
                return;
              }
              const numId = Number.parseInt(v, 10);
              if (!Number.isNaN(numId)) {
                const byId = Array.from(this.router.world.equipmentSets.values()).find((s) => s.id === numId);
                if (byId) {
                  this.item.setName = byId.name;
                  return;
                }
              }
              const cleanName = v.trim();
              const existing = this.router.world.equipmentSets.get(cleanName.toLowerCase());
              if (existing) {
                this.item.setName = existing.name;
                return;
              }
              // Auto-create the set in PostgreSQL so builders can edit its tiers with `setedit`
              const [created] = await db.insert(equipmentSets).values({
                name: cleanName,
                displayName: `{Y${cleanName}{x`,
                tiers: [{ piecesRequired: 2, ac: 2, hitroll: 1, damroll: 1 }],
              }).returning();
              this.router.world.equipmentSets.set(created.name.toLowerCase(), created);
              syncEquipmentSetsFromWorld(this.router.world);
              this.item.setName = created.name;
              this.player.session.sendLine(`{GCreated new equipment set '${created.name}' (#${created.id}). Use 'setedit ${created.id}' to customize tiers!{x`);
            }
          ),
      },
      {
        key: '11',
        label: 'Spawn Room & Limits',
        valuePreview: () => {
          const roomStr = this.item.spawnRoomId ? `Room #${this.item.spawnRoomId}` : 'None';
          const wStr = this.item.maxWorld != null ? `WorldMax ${this.item.maxWorld}` : 'World Unlimited';
          const rStr = `RoomMax ${this.item.maxRoom ?? 1}`;
          return `${roomStr} | ${wStr} | ${rStr}`;
        },
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<roomId|none> [maxWorld|unlimited] [maxRoom]" (e.g. 1 1 1)',
            (v) => {
              const [rStr, wStr, rmStr] = v.trim().split(/\s+/);
              if (!rStr) return;
              if (rStr.toLowerCase() === 'none') {
                this.item.spawnRoomId = null;
                return;
              }
              const rId = Number.parseInt(rStr, 10);
              if (!Number.isNaN(rId) && this.router.world.rooms.has(rId)) {
                this.item.spawnRoomId = rId;
              }
              if (wStr) {
                if (wStr.toLowerCase() === 'unlimited' || wStr.toLowerCase() === 'none') {
                  this.item.maxWorld = null;
                } else {
                  const wNum = Number.parseInt(wStr, 10);
                  if (!Number.isNaN(wNum) && wNum >= 1) this.item.maxWorld = wNum;
                }
              }
              if (rmStr) {
                const rmNum = Number.parseInt(rmStr, 10);
                if (!Number.isNaN(rmNum) && rmNum >= 1) this.item.maxRoom = rmNum;
              }
            }
          ),
      },
    ];
  }
}
