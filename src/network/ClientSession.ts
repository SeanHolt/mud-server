import { EventEmitter } from 'node:events';
import { sprintf } from '../utils/sprintf.js';
import { AnsiFormatter } from './AnsiFormatter.js';

export type ProtocolType = 'TELNET' | 'WEBSOCKET';

export interface TransportAdapter {
  write(data: string): void;
  writeRaw?(bytes: Buffer): void;
  close(): void;
}

export class ClientSession extends EventEmitter {
  public readonly id: string;
  public readonly protocol: ProtocolType;
  public readonly commandQueue: string[] = [];
  public accountId?: number;
  public characterId?: number;
  public colorEnabled = true;
  private transport: TransportAdapter;
  public terminalWidth = 80;
  public terminalHeight = 24;
  public clientName = 'unknown';
  public gmcpEnabled = false;
  public gmcpSupports: Set<string> | null = null;
  public isQuietMode = false;
  public missedMessages: string[] = [];
  private pagedQueue: string[] = [];

  constructor(id: string, protocol: ProtocolType, transport: TransportAdapter) {
    super();
    this.id = id;
    this.protocol = protocol;
    this.transport = transport;
  }
  public setGmcpSupports(modules: string[]): void {
    this.gmcpSupports = new Set(modules.map((m) => m.trim().split(/\s+/)[0].toLowerCase()).filter(Boolean));
  }

  public addGmcpSupports(modules: string[]): void {
    if (!this.gmcpSupports) this.gmcpSupports = new Set();
    for (const m of modules) {
      const pkg = m.trim().split(/\s+/)[0].toLowerCase();
      if (pkg) this.gmcpSupports.add(pkg);
    }
  }

  public removeGmcpSupports(modules: string[]): void {
    if (!this.gmcpSupports) return;
    for (const m of modules) {
      const pkg = m.trim().split(/\s+/)[0].toLowerCase();
      if (pkg) this.gmcpSupports.delete(pkg);
    }
  }

  public supportsGmcpPackage(pkg: string): boolean {
    if (!this.gmcpSupports) return true; // Default allow until Core.Supports.Set narrows it
    const lower = pkg.toLowerCase();
    if (lower.startsWith('core.')) return true;
    for (const sub of this.gmcpSupports) {
      if (lower === sub || lower.startsWith(`${sub}.`)) return true;
    }
    return false;
  }
  public sendGmcp(pkg: string, data: unknown): void {
    if (!this.supportsGmcpPackage(pkg)) return;
    if (this.protocol === 'TELNET' && this.gmcpEnabled && this.transport.writeRaw) {
      const payload =
        data === undefined ? Buffer.from(pkg, 'utf8') : Buffer.from(`${pkg} ${JSON.stringify(data)}`, 'utf8');
      const packet = Buffer.concat([
        Buffer.from([0xff, 0xfa, 0xc9]), // IAC SB GMCP (201)
        payload,
        Buffer.from([0xff, 0xf0]), // IAC SE
      ]);
      this.transport.writeRaw(packet);
    } else if (this.protocol === 'WEBSOCKET') {
      // Optional: WebSocket clients can also receive structured GMCP frames if desired
      this.emit('gmcpOut', { pkg, data });
    }
  }

  public send(text: string, bypassQuiet = false): void {
    const formatted = AnsiFormatter.format(text, this.colorEnabled);
    if (this.isQuietMode && !bypassQuiet) {
      const cleaned = formatted.replace(/^\r?\n+/, '').trimEnd();
      if (cleaned) {
        this.missedMessages.push(cleaned);
        if (this.missedMessages.length > 100) this.missedMessages.shift();
      }
      return;
    }
    this.transport.write(formatted);
  }

  public sendf(template: string, ...args: unknown[]): void {
    this.send(sprintf(template, ...args), false);
  }

  public sendLine(text = '', bypassQuietOrArg?: boolean | unknown, ...restArgs: unknown[]): void {
    if (typeof bypassQuietOrArg === 'boolean' && restArgs.length === 0) {
      this.send(`${text}\r\n`, bypassQuietOrArg);
      return;
    }
    if (bypassQuietOrArg !== undefined) {
      const formatted = sprintf(text, bypassQuietOrArg, ...restArgs);
      this.send(`${formatted}\r\n`, false);
      return;
    }
    this.send(`${text}\r\n`, false);
  }

  public sendLinef(template: string, ...args: unknown[]): void {
    this.send(`${sprintf(template, ...args)}\r\n`, false);
  }

  public readAndClearMissed(): string[] {
    const copy = [...this.missedMessages];
    this.missedMessages = [];
    return copy;
  }
  public sendPaged(lines: string[], bypassQuiet = false): void {
    const pageSize = Math.max(10, (this.terminalHeight || 24) - 3);
    if (lines.length <= pageSize) {
      for (const line of lines) {
        this.sendLine(line, bypassQuiet);
      }
      return;
    }

    const firstPage = lines.slice(0, pageSize);
    this.pagedQueue = lines.slice(pageSize);

    for (const line of firstPage) {
      this.sendLine(line, bypassQuiet);
    }
    this.sendLine(
      `{C[More — ${this.pagedQueue.length} line(s) remaining | Press Enter for next page, 'q' to quit]{x`,
      bypassQuiet,
    );
  }

  public hasPendingPage(): boolean {
    return this.pagedQueue.length > 0;
  }

  public handlePagerInput(rawInput: string): boolean {
    if (this.pagedQueue.length === 0) return false;

    const cmd = rawInput.trim().toLowerCase();
    if (cmd === 'q' || cmd === 'quit' || cmd === 'stop') {
      const skipped = this.pagedQueue.length;
      this.pagedQueue = [];
      this.sendLine(`{Y[Pager stopped — ${skipped} line(s) skipped]{x`);
      return true;
    }

    const pageSize = Math.max(10, (this.terminalHeight || 24) - 3);
    const nextPage = this.pagedQueue.splice(0, pageSize);
    for (const line of nextPage) {
      this.sendLine(line);
    }

    if (this.pagedQueue.length > 0) {
      this.sendLine(
        `{C[More — ${this.pagedQueue.length} line(s) remaining | Press Enter for next page, 'q' to quit]{x`,
      );
    }
    return true;
  }

  public enqueueCommand(rawLine: string): void {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0) {
      if (this.hasPendingPage()) {
        this.commandQueue.push('');
      }
      return;
    }

    // Do not split semicolons inside free-text chat, emotes, alias definitions, or OLC/quiet mode
    const lower = trimmed.toLowerCase();
    const isFreeTextOrAlias =
      this.isQuietMode ||
      lower.startsWith("'") ||
      lower.startsWith(':') ||
      /^(say|ooc|gossip|tell|reply|gtell|gt|ctell|cc|shout|yell|emote|pose|alias|note|mail|clan\s+motd)\b/.test(
        lower,
      );

    if (!isFreeTextOrAlias && trimmed.includes(';')) {
      const parts = trimmed
        .split(';')
        .map((part) => part.trim())
        .filter((part) => part.length > 0);
      for (const part of parts) {
        this.commandQueue.push(part);
      }
      return;
    }

    this.commandQueue.push(trimmed);
  }

  public disconnect(): void {
    this.transport.close();
  }
  public setEcho(enabled: boolean): void {
    // Telnet IAC WILL ECHO (255, 251, 1) hides client local echo; IAC WONT ECHO (255, 252, 1) restores it
    if (this.protocol === 'TELNET' && this.transport.writeRaw) {
      this.transport.writeRaw(Buffer.from([0xff, enabled ? 0xfc : 0xfb, 0x01]));
    }
  }
}
