import { eq } from 'drizzle-orm';
import type { AuditTargetType } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { recipes } from '../db/schema.js';
import type { LivePlayer } from '../world/Entities.js';
import type { SessionRouter } from './ConnectionState.js';
import { type MenuEntry, MenuOlcState } from './MenuOlcBase.js';

type RecipeDef = typeof recipes.$inferSelect;

export class CraftEditState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private recipe: RecipeDef,
  ) {
    super(router, player);
  }

  protected getTitle(): string {
    return `OLC Recipe Editor [Recipe #${this.recipe.id}]`;
  }

  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'RECIPE',
      targetId: this.recipe.id,
      snapshot: structuredClone({ ...this.recipe }),
    };
  }

  protected async saveToDatabase(): Promise<void> {
    await db.update(recipes).set(this.recipe).where(eq(recipes.id, this.recipe.id));
    this.router.world.recipes.set(this.recipe.id, this.recipe);
  }

  protected getEntries(): MenuEntry[] {
    return [
      {
        key: '1',
        label: 'Recipe Name',
        valuePreview: () => this.recipe.name,
        onSelect: () =>
          this.promptValue(this.player.session, 'Recipe Name', (v) => {
            this.recipe.name = v;
          }),
      },
      {
        key: '2',
        label: 'Station Flag',
        valuePreview: () => this.recipe.stationFlag ?? 'None (Anywhere)',
        onSelect: () =>
          this.promptValue(this.player.session, 'Station Flag (FORGE | ALCHEMY | none)', (v) => {
            this.recipe.stationFlag = v.toLowerCase() === 'none' ? null : v.toUpperCase();
          }),
      },
      {
        key: '3',
        label: 'Min Level',
        valuePreview: () => `Level ${this.recipe.minLevel}`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Minimum Level', (v) => {
            const lvl = Number.parseInt(v, 10);
            if (lvl >= 1) this.recipe.minLevel = lvl;
          }),
      },
      {
        key: '4',
        label: 'Ingredients',
        valuePreview: () =>
          this.recipe.ingredients.map((i) => `#${i.itemTemplateId} x${i.count}`).join(', ') || 'None',
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<itemId>:<count>" pairs (e.g. 7:2 8:1)', (v) => {
            const parsed: Array<{ itemTemplateId: number; count: number }> = [];
            for (const pair of v.split(/\s+/)) {
              const [idStr, cntStr] = pair.split(':');
              const id = Number.parseInt(idStr ?? '', 10);
              const count = Math.max(1, Number.parseInt(cntStr ?? '1', 10) || 1);
              if (id > 0) parsed.push({ itemTemplateId: id, count });
            }
            if (parsed.length > 0) this.recipe.ingredients = parsed;
          }),
      },
      {
        key: '5',
        label: 'Result Item',
        valuePreview: () => `Item #${this.recipe.resultItemId} (x${this.recipe.resultCount})`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<resultItemId> [count]"', (v) => {
            const [id, cnt] = v.split(/\s+/).map(Number);
            if (id > 0) this.recipe.resultItemId = id;
            if (cnt >= 1) this.recipe.resultCount = cnt;
          }),
      },
    ];
  }
}
