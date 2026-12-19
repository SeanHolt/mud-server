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
    session.sendLine(
      '{DCommands: .l (list) | .d [#|#-#] (del) | .i <#> <text> (insert) | .r <#> <old> => <new> | .f (format) | .c (clear) | @ (save){x',
    );
    lines.forEach((l, i) => session.sendLine(`  ${String(i + 1).padStart(2, ' ')}: ${l}`));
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
      const printNumberedLines = (buf: string[]) => {
        if (buf.length === 0) {
          session.sendLine('  {D(Buffer is empty){x');
          return;
        }
        buf.forEach((l, i) => session.sendLine(`  ${String(i + 1).padStart(2, ' ')}: ${l}`));
      };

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
      } else if (trimmed === '.s' || trimmed === '.l' || trimmed === '.list') {
        printNumberedLines(this.mode.lines);
      } else if (trimmed === '.d') {
        if (this.mode.lines.length === 0) {
          session.sendLine('{YBuffer is already empty.{x');
        } else {
          this.mode.lines.pop();
          session.sendLine('{YRemoved last line.{x');
        }
      } else if (trimmed.startsWith('.d ')) {
        const spec = trimmed.slice(3).trim();
        const rangeMatch = /^(\d+)-(\d+)$/.exec(spec);
        if (rangeMatch) {
          const start = Number.parseInt(rangeMatch[1], 10);
          const end = Number.parseInt(rangeMatch[2], 10);
          if (start < 1 || end < start || end > this.mode.lines.length) {
            session.sendLine(`{RInvalid line range (1-${this.mode.lines.length}).{x`);
          } else {
            const count = end - start + 1;
            this.mode.lines.splice(start - 1, count);
            session.sendLine(`{YDeleted lines ${start}-${end} (${count} line(s)).{x`);
          }
        } else {
          const lineNum = Number.parseInt(spec, 10);
          if (Number.isNaN(lineNum) || lineNum < 1 || lineNum > this.mode.lines.length) {
            session.sendLine(`{RInvalid line number (1-${this.mode.lines.length}).{x`);
          } else {
            this.mode.lines.splice(lineNum - 1, 1);
            session.sendLine(`{YDeleted line ${lineNum}.{x`);
          }
        }
      } else if (trimmed.startsWith('.i ')) {
        const spaceIdx = trimmed.indexOf(' ', 3);
        const lineNum = Number.parseInt(spaceIdx === -1 ? trimmed.slice(3) : trimmed.slice(3, spaceIdx), 10);
        const rawInsert = spaceIdx === -1 ? '' : input.trimStart().slice(spaceIdx + 1);
        if (Number.isNaN(lineNum) || lineNum < 1) {
          session.sendLine('{RUsage: .i <line#> <text to insert>{x');
        } else {
          const idx = Math.min(this.mode.lines.length, lineNum - 1);
          this.mode.lines.splice(idx, 0, rawInsert);
          session.sendLine(`{GInserted at line ${idx + 1}.{x`);
        }
      } else if (trimmed.startsWith('.r ')) {
        const rest = input.trimStart().slice(3);
        const spaceIdx = rest.indexOf(' ');
        const lineNum = Number.parseInt(spaceIdx === -1 ? rest : rest.slice(0, spaceIdx), 10);
        const expr = spaceIdx === -1 ? '' : rest.slice(spaceIdx + 1);
        const arrowIdx = expr.indexOf('=>');
        if (Number.isNaN(lineNum) || lineNum < 1 || lineNum > this.mode.lines.length || arrowIdx === -1) {
          session.sendLine('{RUsage: .r <line#> <oldText> => <newText>{x');
        } else {
          const oldStr = expr.slice(0, arrowIdx).trim();
          const newStr = expr.slice(arrowIdx + 2).trim();
          const current = this.mode.lines[lineNum - 1];
          if (!current.includes(oldStr)) {
            session.sendLine(`{RLine ${lineNum} does not contain '${oldStr}'.{x`);
          } else {
            this.mode.lines[lineNum - 1] = current.replace(oldStr, newStr);
            session.sendLine(`{GUpdated line ${lineNum}: ${this.mode.lines[lineNum - 1]}{x`);
          }
        }
      } else if (trimmed === '.f' || trimmed === '.format') {
        // First expand any collapsed single-line pastes by breaking on ';', '{', and '}' outside quotes
        const expandedLines: string[] = [];
        for (const rawLine of this.mode.lines) {
          let buf = '';
          let inQuote: string | null = null;
          let parenDepth = 0;
          for (let i = 0; i < rawLine.length; i++) {
            const ch = rawLine[i];
            const prev = i > 0 ? rawLine[i - 1] : '';
            if (inQuote) {
              buf += ch;
              if (ch === inQuote && prev !== '\\') inQuote = null;
              continue;
            }
            if (ch === '"' || ch === "'" || ch === '`') {
              inQuote = ch;
              buf += ch;
              continue;
            }
            if (ch === '/' && rawLine[i + 1] === '/') {
              // Strip single-line // comments during flattened-paste expansion so they don't comment out subsequent code
              break;
            }
            if (ch === '(') parenDepth++;
            if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);

            if (ch === '{' && parenDepth === 0) {
              buf += ' {';
              expandedLines.push(buf.trim());
              buf = '';
            } else if (ch === '}' && parenDepth === 0) {
              if (buf.trim()) expandedLines.push(buf.trim());
              expandedLines.push('}');
              buf = '';
            } else if (ch === ';' && parenDepth === 0) {
              buf += ';';
              expandedLines.push(buf.trim());
              buf = '';
            } else {
              buf += ch;
            }
          }
          if (buf.trim()) expandedLines.push(buf.trim());
        }

        let indent = 0;
        const formatted: string[] = [];
        for (const code of expandedLines) {
          if (!code) continue;
          if (code.startsWith('}') || code.startsWith(']') || code.startsWith(')')) {
            indent = Math.max(0, indent - 1);
          }
          formatted.push(`${'  '.repeat(indent)}${code}`);
          const opens = (code.match(/[{[(]/g) ?? []).length;
          const closes = (code.match(/[}\])]/g) ?? []).length;
          const net =
            opens - closes + (code.startsWith('}') || code.startsWith(']') || code.startsWith(')') ? 1 : 0);
          indent = Math.max(0, indent + net);
        }
        this.mode.lines = formatted;
        session.sendLine('{GFormatted script into ' + formatted.length + ' indented lines:{x');
        printNumberedLines(this.mode.lines);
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
