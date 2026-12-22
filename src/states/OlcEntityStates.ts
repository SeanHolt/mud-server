import { eq } from 'drizzle-orm';
import { BOSS_ABILITY_OPTIONS } from '../combat/BossMechanics.js';
import type { AuditTargetType } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { equipmentSets, itemTemplates, mobTemplates } from '../db/schema.js';
import type { LivePlayer } from '../world/Entities.js';
import { syncEquipmentSetsFromWorld } from '../world/EquipmentSets.js';
import { FACTIONS, type FactionKey } from '../world/FactionManager.js';
import {
  ELEMENT_FLAG_KEYS,
  ITEM_FLAG_KEYS,
  ITEM_TYPES,
  isScriptTag,
  MOB_BEHAVIOR_KEYS,
  normalizeScriptTag,
  WEAR_SLOTS,
} from '../world/FlagCatalog.js';
import { LOOK_AND_FEEL_STYLES } from '../world/WardrobeManager.js';
import type { ItemTemplate, MobTemplate } from '../world/World.js';
import type { SessionRouter } from './ConnectionState.js';
import { type MenuEntry, MenuOlcState } from './MenuOlcBase.js';

const MOB_BEHAVIOR_OPTIONS = [...MOB_BEHAVIOR_KEYS];
const MOB_ELEMENT_OPTIONS = [...ELEMENT_FLAG_KEYS];

export class MobEditState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private mob: MobTemplate,
  ) {
    super(router, player);
  }
  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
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
    this.router.world.onMobPrototypeUpdated(this.mob);
  }

  protected getEntries(): MenuEntry[] {
    return [
      {
        key: '1',
        label: 'Keywords',
        valuePreview: () => this.mob.keywords,
        onSelect: () =>
          this.promptValue(this.player.session, 'Keywords', (v) => {
            this.mob.keywords = v;
          }),
      },
      {
        key: '2',
        label: 'Short Desc',
        valuePreview: () => this.mob.shortDesc,
        onSelect: () =>
          this.promptValue(this.player.session, 'Short Description', (v) => {
            this.mob.shortDesc = v;
          }),
      },
      {
        key: '3',
        label: 'Long Desc',
        valuePreview: () => this.mob.longDesc.slice(0, 44),
        onSelect: () =>
          this.editMultiline(this.player.session, 'Mob Long Description', this.mob.longDesc, (t) => {
            this.mob.longDesc = t;
          }),
      },
      {
        key: '4',
        label: 'Level & Max HP',
        valuePreview: () => `Lvl ${this.mob.level} / ${this.mob.maxHp} HP`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<level> <maxHp>" (e.g. 5 140)', (v) => {
            const [lvl, hp] = v.split(/\s+/).map(Number);
            if (lvl > 0) this.mob.level = lvl;
            if (hp > 0) this.mob.maxHp = hp;
          }),
      },
      {
        key: '5',
        label: 'Damage Dice',
        valuePreview: () => this.mob.damageDice,
        onSelect: () =>
          this.promptValue(this.player.session, 'Damage Dice (e.g. 2d6+3)', (v) => {
            this.mob.damageDice = v;
          }),
      },
      {
        key: '6',
        label: 'XP & Gold Reward',
        valuePreview: () => `${this.mob.expReward} XP / ${this.mob.goldReward} Gold`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<exp> <gold>" (e.g. 120 35)', (v) => {
            const [xp, gp] = v.split(/\s+/).map(Number);
            if (!Number.isNaN(xp)) this.mob.expReward = Math.max(0, xp);
            if (!Number.isNaN(gp)) this.mob.goldReward = Math.max(0, gp);
          }),
      },
      {
        key: '7',
        label: 'Behavior Flags',
        valuePreview: () =>
          `[${this.mob.aiFlags
            .filter(
              (f) =>
                !f.startsWith('SHOP_') &&
                !f.startsWith('LOOT_') &&
                !f.startsWith('WEAK_') &&
                !f.startsWith('RES_') &&
                !f.startsWith('RESIST_') &&
                !f.startsWith('IMMUNE_') &&
                !f.startsWith('FACTION_') &&
                !isScriptTag(f) &&
                !(BOSS_ABILITY_OPTIONS as readonly string[]).includes(f),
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
                  !f.startsWith('RESIST_') &&
                  !f.startsWith('IMMUNE_') &&
                  !f.startsWith('FACTION_') &&
                  !isScriptTag(f) &&
                  !(BOSS_ABILITY_OPTIONS as readonly string[]).includes(f),
              ),
            (next) => {
              const preserved = this.mob.aiFlags.filter(
                (f) =>
                  f.startsWith('SHOP_') ||
                  f.startsWith('LOOT_') ||
                  f.startsWith('WEAK_') ||
                  f.startsWith('RES_') ||
                  f.startsWith('RESIST_') ||
                  f.startsWith('IMMUNE_') ||
                  f.startsWith('FACTION_') ||
                  isScriptTag(f) ||
                  (BOSS_ABILITY_OPTIONS as readonly string[]).includes(f),
              );
              this.mob.aiFlags = [...next, ...preserved];
            },
          ),
      },
      {
        key: '8',
        label: 'Shop Stock IDs',
        valuePreview: () =>
          this.mob.aiFlags
            .filter((f) => f.startsWith('SHOP_'))
            .map((f) => f.slice(5))
            .join(', ') || 'None',
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter item IDs to toggle in shop (e.g. 1 2 3)', (v) => {
            for (const token of v.split(/\s+/)) {
              const id = Number.parseInt(token, 10);
              if (Number.isNaN(id)) continue;
              const tag = `SHOP_${id}`;
              if (this.mob.aiFlags.includes(tag))
                this.mob.aiFlags = this.mob.aiFlags.filter((f) => f !== tag);
              else this.mob.aiFlags.push(tag);
            }
            if (
              this.mob.aiFlags.some((f) => f.startsWith('SHOP_')) &&
              !this.mob.aiFlags.includes('SHOPKEEPER')
            ) {
              this.mob.aiFlags.push('SHOPKEEPER');
            }
          }),
      },
      {
        key: '9',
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
            },
          ),
      },
      {
        key: '10',
        label: 'Elemental Traits',
        valuePreview: () =>
          `[${
            this.mob.aiFlags
              .filter(
                (f) =>
                  f.startsWith('WEAK_') ||
                  f.startsWith('RES_') ||
                  f.startsWith('RESIST_') ||
                  f.startsWith('IMMUNE_'),
              )
              .join(', ') || 'None'
          }]`,
        onSelect: () =>
          this.editFlags(
            this.player.session,
            'Elemental Weaknesses & Resistances',
            MOB_ELEMENT_OPTIONS,
            () =>
              this.mob.aiFlags.filter(
                (f) =>
                  f.startsWith('WEAK_') ||
                  f.startsWith('RES_') ||
                  f.startsWith('RESIST_') ||
                  f.startsWith('IMMUNE_'),
              ),
            (next) => {
              const preserved = this.mob.aiFlags.filter(
                (f) =>
                  !f.startsWith('WEAK_') &&
                  !f.startsWith('RES_') &&
                  !f.startsWith('RESIST_') &&
                  !f.startsWith('IMMUNE_'),
              );
              this.mob.aiFlags = [...preserved, ...next];
            },
          ),
      },
      {
        key: '11',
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
                (f) => !(BOSS_ABILITY_OPTIONS as readonly string[]).includes(f),
              );
              this.mob.aiFlags = [...preserved, ...next];
            },
          ),
      },
      {
        key: '12',
        label: 'Faction Affiliation',
        valuePreview: () => {
          const tag = this.mob.aiFlags.find((f) => f.startsWith('FACTION_'));
          if (!tag) return 'Auto (Inferred from Zone / Keywords)';
          const key = tag.slice(8) as FactionKey;
          return `${FACTIONS[key]?.name ?? key} (${tag})`;
        },
        onSelect: () =>
          this.promptValue(
            this.player.session,
            `Enter Faction (${Object.keys(FACTIONS).join(' | ')} | auto)`,
            (v) => {
              const clean = v.trim().toUpperCase();
              this.mob.aiFlags = this.mob.aiFlags.filter((f) => !f.startsWith('FACTION_'));
              if (clean !== 'AUTO' && clean !== 'NONE' && FACTIONS[clean as FactionKey]) {
                this.mob.aiFlags.push(`FACTION_${clean}`);
                this.player.session.sendLine(
                  `{GAssigned FACTION_${clean} (${FACTIONS[clean as FactionKey].name}).{x`,
                );
              } else {
                this.player.session.sendLine(
                  '{YCleared explicit faction tag (will auto-infer from zone/keywords).{x',
                );
              }
            },
          ),
      },
      {
        key: '13',
        label: 'Script Tags (TAG_*)',
        valuePreview: () => `[${this.mob.aiFlags.filter(isScriptTag).join(', ') || 'None'}]`,
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter dynamic script tag to toggle (e.g. QUEST_BOSS -> TAG_QUEST_BOSS, or "clear")',
            (v) => {
              if (v.trim().toLowerCase() === 'clear') {
                this.mob.aiFlags = this.mob.aiFlags.filter((f) => !isScriptTag(f));
                return;
              }
              const tag = normalizeScriptTag(v);
              if (!tag) return;
              if (this.mob.aiFlags.includes(tag)) {
                this.mob.aiFlags = this.mob.aiFlags.filter((f) => f !== tag);
              } else {
                this.mob.aiFlags.push(tag);
              }
            },
          ),
      },
    ];
  }
}

export class ItemEditState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private item: ItemTemplate,
  ) {
    super(router, player);
  }
  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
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
    this.router.world.onItemPrototypeUpdated(this.item);
  }

  protected getEntries(): MenuEntry[] {
    return [
      {
        key: '1',
        label: 'Keywords',
        valuePreview: () => this.item.keywords,
        onSelect: () =>
          this.promptValue(this.player.session, 'Keywords', (v) => {
            this.item.keywords = v;
          }),
      },
      {
        key: '2',
        label: 'Short Desc',
        valuePreview: () => this.item.shortDesc,
        onSelect: () =>
          this.promptValue(this.player.session, 'Short Description', (v) => {
            this.item.shortDesc = v;
          }),
      },
      {
        key: '3',
        label: 'Long Desc',
        valuePreview: () => this.item.longDesc.slice(0, 44),
        onSelect: () =>
          this.editMultiline(this.player.session, 'Item Ground Description', this.item.longDesc, (t) => {
            this.item.longDesc = t;
          }),
      },
      {
        key: '4',
        label: 'Item Type',
        valuePreview: () => this.item.itemType,
        onSelect: () =>
          this.promptValue(this.player.session, `Type (${ITEM_TYPES.join('|')})`, (v) => {
            const up = v.toUpperCase() as ItemTemplate['itemType'];
            if ((ITEM_TYPES as readonly string[]).includes(up)) this.item.itemType = up;
          }),
      },
      {
        key: '5',
        label: 'Wear Slot',
        valuePreview: () => this.item.wearSlot ?? 'NONE',
        onSelect: () =>
          this.promptValue(this.player.session, `Slot (${WEAR_SLOTS.join(', ')}, or "none")`, (v) => {
            const up = v.trim().toUpperCase();
            if (up === 'NONE') {
              this.item.wearSlot = null;
            } else if ((WEAR_SLOTS as readonly string[]).includes(up)) {
              this.item.wearSlot = up;
            }
          }),
      },
      {
        key: '6',
        label: 'Stat / Value Prop',
        valuePreview: () => JSON.stringify(this.item.properties),
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<key> <val|none>" (damageDice, ac, hitroll, damroll, str, dex, con, int, wis, maxHp, maxMana, healHp, healMana, capacity, keyId, value)',
            (v) => {
              const [k, ...rest] = v.split(/\s+/);
              const raw = rest.join(' ');
              if (!k || !raw) return;
              const next = { ...this.item.properties };
              if (raw.toLowerCase() === 'none') delete next[k];
              else if (!Number.isNaN(Number(raw))) next[k] = Number(raw);
              else next[k] = raw;
              this.item.properties = next;
            },
          ),
      },
      {
        key: '7',
        label: 'Wear Spell',
        valuePreview: () => String(this.item.properties.wearSpell ?? 'None'),
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Wear Spell (sanctuary|haste|infravision|detect invis|fly|none)',
            (v) => {
              const next = { ...this.item.properties };
              if (v.toLowerCase() === 'none') delete next.wearSpell;
              else next.wearSpell = v.toLowerCase();
              this.item.properties = next;
            },
          ),
      },
      {
        key: '8',
        label: 'Weapon Proc',
        valuePreview: () =>
          this.item.properties.procSpell
            ? `${this.item.properties.procSpell} (${this.item.properties.procChance ?? 15}%)`
            : 'None',
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<spell|none> [chance 1-75]" (e.g. fireball 20)',
            (v) => {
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
            },
          ),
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
          this.promptValue(this.player.session, 'Enter "<minLevel> <boe|unbound>" (e.g. 15 boe)', (v) => {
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
          }),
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
              const [created] = await db
                .insert(equipmentSets)
                .values({
                  name: cleanName,
                  displayName: `{Y${cleanName}{x`,
                  tiers: [{ piecesRequired: 2, ac: 2, hitroll: 1, damroll: 1 }],
                })
                .returning();
              this.router.world.equipmentSets.set(created.name.toLowerCase(), created);
              syncEquipmentSetsFromWorld(this.router.world);
              this.item.setName = created.name;
              this.player.session.sendLine(
                `{GCreated new equipment set '${created.name}' (#${created.id}). Use 'setedit ${created.id}' to customize tiers!{x`,
              );
            },
          ),
      },
      {
        key: '11',
        label: 'Item Flags',
        valuePreview: () => {
          const flags = Array.isArray(this.item.properties.itemFlags)
            ? (this.item.properties.itemFlags as string[])
            : [];
          return `[${flags.join(', ') || 'None'}]`;
        },
        onSelect: () =>
          this.editFlags(
            this.player.session,
            'Item Behavior Flags',
            [...ITEM_FLAG_KEYS],
            () =>
              Array.isArray(this.item.properties.itemFlags)
                ? (this.item.properties.itemFlags as string[])
                : [],
            (next) => {
              const props = { ...this.item.properties };
              if (next.length === 0) delete props.itemFlags;
              else props.itemFlags = next;
              this.item.properties = props;
            },
          ),
      },
      {
        key: '12',
        label: 'Script Tags (TAG_*)',
        valuePreview: () => {
          const tags = Array.isArray(this.item.properties.scriptTags)
            ? (this.item.properties.scriptTags as string[])
            : [];
          return `[${tags.join(', ') || 'None'}]`;
        },
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter dynamic script tag to toggle (e.g. RELIC_KEY -> TAG_RELIC_KEY, or "clear")',
            (v) => {
              const props = { ...this.item.properties };
              const cur = Array.isArray(props.scriptTags) ? [...(props.scriptTags as string[])] : [];
              if (v.trim().toLowerCase() === 'clear') {
                delete props.scriptTags;
                this.item.properties = props;
                return;
              }
              const tag = normalizeScriptTag(v);
              if (!tag) return;
              const next = cur.includes(tag) ? cur.filter((t) => t !== tag) : [...cur, tag];
              if (next.length === 0) delete props.scriptTags;
              else props.scriptTags = next;
              this.item.properties = props;
            },
          ),
      },
      {
        key: '13',
        label: 'Look & Feel Style',
        valuePreview: () => String(this.item.properties.appearanceKey ?? 'Generic Default'),
        onSelect: () =>
          this.promptValue(
            this.player.session,
            `Enter Style Key or "default" (${Object.keys(LOOK_AND_FEEL_STYLES)
              .filter((k) => !k.startsWith('generic_'))
              .join(', ')})`,
            (v) => {
              const key = v.trim().toLowerCase();
              const props = { ...this.item.properties };
              if (key === 'default' || key === 'none') {
                delete props.appearanceKey;
                this.item.properties = props;
                return;
              }
              if (!LOOK_AND_FEEL_STYLES[key]) {
                this.player.session.sendLine(`{RUnknown Look & Feel style '${key}'.{x`);
                return;
              }
              props.appearanceKey = key;
              this.item.properties = props;
            },
          ),
      },
    ];
  }
}
