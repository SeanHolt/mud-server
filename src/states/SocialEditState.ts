import { eq } from 'drizzle-orm';
import type { AuditTargetType } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { type SocialRecord, socials } from '../db/schema.js';
import type { LivePlayer } from '../world/Entities.js';
import type { SessionRouter } from './ConnectionState.js';
import { type MenuEntry, MenuOlcState } from './MenuOlcBase.js';

export class SocialEditState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private social: SocialRecord,
  ) {
    super(router, player);
  }

  protected getTitle(): string {
    return `OLC Social Emote Editor [${this.social.verb.toUpperCase()}] ($n=Actor, $N=Target)`;
  }

  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'SCRIPT',
      targetId: this.social.id,
      snapshot: structuredClone(this.social),
    };
  }

  protected async saveToDatabase(): Promise<void> {
    await db
      .update(socials)
      .set({
        verb: this.social.verb,
        charNoArg: this.social.charNoArg,
        othersNoArg: this.social.othersNoArg,
        charFound: this.social.charFound,
        othersFound: this.social.othersFound,
        victFound: this.social.victFound,
        charAuto: this.social.charAuto,
        othersAuto: this.social.othersAuto,
      })
      .where(eq(socials.id, this.social.id));

    for (const [k, v] of this.router.world.socials.entries()) {
      if (v.id === this.social.id) this.router.world.socials.delete(k);
    }
    this.router.world.socials.set(this.social.verb.toLowerCase(), this.social);
  }

  protected getEntries(): MenuEntry[] {
    return [
      {
        key: '1',
        label: 'Social Verb',
        valuePreview: () => this.social.verb,
        onSelect: () =>
          this.promptValue(this.player.session, 'Social Verb (single lowercase word, e.g. bow)', (v) => {
            const clean = v
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9_-]/g, '');
            if (clean) this.social.verb = clean;
          }),
      },
      {
        key: '2',
        label: 'Char (No Target)',
        valuePreview: () => this.social.charNoArg,
        onSelect: () =>
          this.promptValue(this.player.session, 'Message shown to actor with no target', (v) => {
            if (v.trim()) this.social.charNoArg = v.trim();
          }),
      },
      {
        key: '3',
        label: 'Others (No Target)',
        valuePreview: () => this.social.othersNoArg,
        onSelect: () =>
          this.promptValue(this.player.session, 'Message shown to room with no target ($n)', (v) => {
            if (v.trim()) this.social.othersNoArg = v.trim();
          }),
      },
      {
        key: '4',
        label: 'Char (With Target)',
        valuePreview: () => this.social.charFound,
        onSelect: () =>
          this.promptValue(this.player.session, 'Message shown to actor targeting $N', (v) => {
            if (v.trim()) this.social.charFound = v.trim();
          }),
      },
      {
        key: '5',
        label: 'Others (With Target)',
        valuePreview: () => this.social.othersFound,
        onSelect: () =>
          this.promptValue(this.player.session, 'Message shown to room ($n and $N)', (v) => {
            if (v.trim()) this.social.othersFound = v.trim();
          }),
      },
      {
        key: '6',
        label: 'Target (Victim)',
        valuePreview: () => this.social.victFound,
        onSelect: () =>
          this.promptValue(this.player.session, 'Message shown to target ($n)', (v) => {
            if (v.trim()) this.social.victFound = v.trim();
          }),
      },
      {
        key: '7',
        label: 'Char (Self Target)',
        valuePreview: () => this.social.charAuto,
        onSelect: () =>
          this.promptValue(this.player.session, 'Message shown to actor targeting self', (v) => {
            if (v.trim()) this.social.charAuto = v.trim();
          }),
      },
      {
        key: '8',
        label: 'Others (Self Target)',
        valuePreview: () => this.social.othersAuto,
        onSelect: () =>
          this.promptValue(this.player.session, 'Message shown to room when actor targets self ($n)', (v) => {
            if (v.trim()) this.social.othersAuto = v.trim();
          }),
      },
    ];
  }
}
