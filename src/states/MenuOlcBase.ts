import { AuditLogger, type AuditTargetType } from '../db/AuditLogger.js';
import type { ClientSession } from '../network/ClientSession.js';
import type { LivePlayer } from '../world/Entities.js';
import { PlayingState } from './CharacterStates.js';
import type { ConnectionState, SessionRouter } from './ConnectionState.js';

export type MenuInputMode =
  | { kind: 'MAIN' }
  | { kind: 'PROMPT'; promptText: string; onSubmit: (val: string) => Promise<void> | void }
  | { kind: 'MULTILINE'; label: string; lines: string[]; onSave: (text: string) => Promise<void> | void }
  | {
      kind: 'FLAGS';
      label: string;
      options: string[];
      getFlags: () => string[];
      setFlags: (next: string[]) => Promise<void> | void;
    };

export interface MenuEntry {
  key: string;
  label: string;
  valuePreview: () => string;
  onSelect: () => Promise<void> | void;
}

export abstract class MenuOlcState implements ConnectionState {
  protected mode: MenuInputMode = { kind: 'MAIN' };

  constructor(
    protected router: SessionRouter,
    protected player: LivePlayer,
  ) {}

  protected abstract getTitle(): string;
  protected abstract getEntries(): MenuEntry[];
  protected abstract saveToDatabase(): Promise<void>;

  protected abstract getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  };

  protected getParentState(): ConnectionState | null {
    return null;
  }

  private async commitWithAudit(): Promise<void> {
    const before = this.getAuditTarget();
    await this.saveToDatabase();
    const after = this.getAuditTarget();
    await AuditLogger.log({
      actorName: this.player.name,
      actorRole: this.player.role,
      category: 'OLC',
      action: `EDIT_${before.targetType}`,
      targetType: before.targetType,
      targetId: before.targetId,
      summary: `Edited ${before.targetType} #${before.targetId}`,
      beforeSnapshot: before.snapshot,
      afterSnapshot: after.snapshot,
    });
  }

  public enter(session: ClientSession): void {
    this.mode = { kind: 'MAIN' };
    session.sendLine(`\r\n{Y=== ${this.getTitle()} ==={x`);
    for (const entry of this.getEntries()) {
      session.sendLine(
        `  {G[${entry.key.padStart(2)}]{x ${entry.label.padEnd(18)}: {W${entry.valuePreview()}{x`,
      );
    }
    const exitLabel = this.getParentState() ? 'Back to Previous Menu' : 'Exit Editor';
    session.sendLine(`  {R[ 0]{x ${exitLabel}`);
    session.send('Select option: ');
  }

  protected promptValue(
    session: ClientSession,
    promptText: string,
    onSubmit: (val: string) => Promise<void> | void,
  ): void {
    this.mode = { kind: 'PROMPT', promptText, onSubmit };
    session.send(`${promptText}: `);
  }

  protected editMultiline(
    session: ClientSession,
    label: string,
    currentText: string,
    onSave: (text: string) => Promise<void> | void,
  ): void {
    const lines = currentText ? currentText.split('\n') : [];
    this.mode = { kind: 'MULTILINE', label, lines, onSave };
    session.sendLine(`\r\n{C--- Editing ${label} ---{x`);
    session.sendLine('{DCommands: .c (clear) | .d (delete last line) | .s (show) | @ (save & return){x');
    lines.forEach((l, i) => session.sendLine(`  ${i + 1}: ${l}`));
    session.send('> ');
  }

  protected editFlags(
    session: ClientSession,
    label: string,
    options: string[],
    getFlags: () => string[],
    setFlags: (next: string[]) => Promise<void> | void,
  ): void {
    this.mode = { kind: 'FLAGS', label, options, getFlags, setFlags };
    this.renderFlagsMenu(session);
  }

  private renderFlagsMenu(session: ClientSession): void {
    if (this.mode.kind !== 'FLAGS') return;
    const active = new Set(this.mode.getFlags().map((f) => f.toUpperCase()));
    session.sendLine(
      `\r\n{C--- Toggle ${this.mode.label} (type numbers separated by space, or 0 to return) ---{x`,
    );
    this.mode.options.forEach((opt, idx) => {
      const mark = active.has(opt.toUpperCase()) ? '{G[X]{x' : '{D[ ]{x';
      session.sendLine(`  {Y${String(idx + 1).padStart(2)}.{x ${mark} ${opt}`);
    });
    session.send('Toggle # (0 = done): ');
  }

  public async handleInput(session: ClientSession, input: string): Promise<void> {
    const trimmed = input.trim();

    if (this.mode.kind === 'PROMPT') {
      if (trimmed) {
        await this.mode.onSubmit(trimmed);
        await this.commitWithAudit();
        session.sendLine('{GSaved.{x');
      }
      this.enter(session);
      return;
    }

    if (this.mode.kind === 'MULTILINE') {
      if (trimmed === '@') {
        await this.mode.onSave(this.mode.lines.join('\n').trim());
        await this.commitWithAudit();
        session.sendLine('{GSaved text.{x');
        this.enter(session);
        return;
      }
      if (trimmed === '.c') {
        this.mode.lines = [];
        session.sendLine('{YBuffer cleared.{x');
      } else if (trimmed === '.d') {
        this.mode.lines.pop();
        session.sendLine('{YRemoved last line.{x');
      } else if (trimmed === '.s') {
        this.mode.lines.forEach((l, i) => session.sendLine(`  ${i + 1}: ${l}`));
      } else {
        this.mode.lines.push(input);
      }
      session.send('> ');
      return;
    }

    if (this.mode.kind === 'FLAGS') {
      if (!trimmed || trimmed === '0') {
        this.enter(session);
        return;
      }
      const current = new Set(this.mode.getFlags().map((f) => f.toUpperCase()));
      for (const token of trimmed.split(/\s+/)) {
        const idx = Number.parseInt(token, 10) - 1;
        const opt = this.mode.options[idx];
        if (!opt) continue;
        const upper = opt.toUpperCase();
        if (current.has(upper)) current.delete(upper);
        else current.add(upper);
      }
      await this.mode.setFlags(Array.from(current));
      await this.commitWithAudit();
      this.renderFlagsMenu(session);
      return;
    }

    // MAIN MENU
    if (trimmed === '0' || trimmed.toLowerCase() === 'done') {
      const parent = this.getParentState();
      if (parent) {
        this.router.world.rebuildSpawnIndex();
        this.router.setState(session, parent);
      } else {
        this.router.setState(session, new PlayingState(this.player));
      }
      return;
    }

    const entry = this.getEntries().find((e) => e.key.toLowerCase() === trimmed.toLowerCase());
    if (!entry) {
      session.sendLine('{RInvalid menu option.{x');
      this.enter(session);
      return;
    }

    await entry.onSelect();
  }
}
