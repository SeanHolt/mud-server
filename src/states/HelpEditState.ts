import { eq } from 'drizzle-orm';
import { COMMAND_HELP } from '../commands/CommandHelpCatalog.js';
import type { CommandMeta } from '../commands/CommandRegistry.js';
import type { AuditTargetType } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { type HelpEntryRecord, helpEntries } from '../db/schema.js';
import type { LivePlayer } from '../world/Entities.js';
import type { World } from '../world/World.js';
import type { SessionRouter } from './ConnectionState.js';
import { type MenuEntry, MenuOlcState } from './MenuOlcBase.js';

export async function importCommandsToHelpEntries(
  metas: CommandMeta[],
  world: World,
  overwriteExisting = false,
): Promise<{ inserted: number; updated: number; skipped: number }> {
  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  for (const meta of metas) {
    const topic = meta.name.toLowerCase();
    const catalogEntry = COMMAND_HELP[meta.name];
    const usage = meta.usage ?? catalogEntry?.usage ?? meta.name;
    const description =
      meta.description ?? catalogEntry?.description ?? `Executes the '${meta.name}' command.`;

    const existing = world.helpEntries.get(topic);
    if (existing) {
      if (!overwriteExisting) {
        skipped++;
        continue;
      }
      const [saved] = await db
        .update(helpEntries)
        .set({
          category: meta.category,
          aliases: [...meta.aliases],
          usage,
          description,
          builderOnly: meta.builderOnly,
          updatedAt: new Date(),
        })
        .where(eq(helpEntries.id, existing.id))
        .returning();
      if (saved) world.helpEntries.set(topic, saved);
      updated++;
    } else {
      const [created] = await db
        .insert(helpEntries)
        .values({
          topic,
          category: meta.category,
          aliases: [...meta.aliases],
          usage,
          description,
          builderOnly: meta.builderOnly,
        })
        .onConflictDoNothing()
        .returning();
      if (created) {
        world.helpEntries.set(topic, created);
        inserted++;
      } else {
        skipped++;
      }
    }
  }

  return { inserted, updated, skipped };
}

export class HelpEditState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private entry: HelpEntryRecord,
  ) {
    super(router, player);
  }

  protected getTitle(): string {
    return `OLC Help & Lore Editor [${this.entry.topic.toUpperCase()}]`;
  }

  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'SCRIPT',
      targetId: this.entry.id,
      snapshot: structuredClone(this.entry),
    };
  }

  protected async saveToDatabase(): Promise<void> {
    await db
      .update(helpEntries)
      .set({
        topic: this.entry.topic,
        category: this.entry.category,
        aliases: this.entry.aliases,
        usage: this.entry.usage,
        description: this.entry.description,
        builderOnly: this.entry.builderOnly,
        updatedAt: new Date(),
      })
      .where(eq(helpEntries.id, this.entry.id));

    for (const [k, v] of this.router.world.helpEntries.entries()) {
      if (v.id === this.entry.id) this.router.world.helpEntries.delete(k);
    }
    this.router.world.helpEntries.set(this.entry.topic.toLowerCase(), this.entry);
  }

  protected getEntries(): MenuEntry[] {
    return [
      {
        key: '1',
        label: 'Topic Keyword',
        valuePreview: () => this.entry.topic,
        onSelect: () =>
          this.promptValue(this.player.session, 'Topic Keyword (e.g. lore_midgaard or cast)', (v) => {
            const clean = v.trim().toLowerCase().replace(/\s+/g, '_');
            if (clean) this.entry.topic = clean;
          }),
      },
      {
        key: '2',
        label: 'Category',
        valuePreview: () => this.entry.category,
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Category (e.g. General, Combat, Lore, World, OLC / Admin)',
            (v) => {
              if (v.trim()) this.entry.category = v.trim();
            },
          ),
      },
      {
        key: '3',
        label: 'Aliases',
        valuePreview: () => (this.entry.aliases.length > 0 ? this.entry.aliases.join(', ') : 'None'),
        onSelect: () =>
          this.promptValue(this.player.session, 'Space-separated aliases (or "none")', (v) => {
            if (v.trim().toLowerCase() === 'none') {
              this.entry.aliases = [];
            } else {
              this.entry.aliases = v
                .split(/\s+/)
                .map((a) => a.trim().toLowerCase())
                .filter(Boolean);
            }
          }),
      },
      {
        key: '4',
        label: 'Usage Syntax',
        valuePreview: () => this.entry.usage,
        onSelect: () =>
          this.promptValue(this.player.session, 'Usage Syntax (e.g. cast <spell> [target])', (v) => {
            if (v.trim()) this.entry.usage = v.trim();
          }),
      },
      {
        key: '5',
        label: 'Description / Lore',
        valuePreview: () => this.entry.description.slice(0, 48),
        onSelect: () =>
          this.editMultiline(
            this.player.session,
            `Help Text (${this.entry.topic})`,
            this.entry.description,
            (t) => {
              this.entry.description = t;
            },
          ),
      },
      {
        key: '6',
        label: 'Staff-Only Visibility',
        valuePreview: () => (this.entry.builderOnly ? '{RYES (Staff Only){x' : '{GNO (Public){x'),
        onSelect: async () => {
          this.entry.builderOnly = !this.entry.builderOnly;
          await this.saveToDatabase();
          this.enter(this.player.session);
        },
      },
    ];
  }
}
