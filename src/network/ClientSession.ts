import { EventEmitter } from "node:events";
import { AnsiFormatter } from "./AnsiFormatter.js";

export type ProtocolType = "TELNET" | "WEBSOCKET";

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
  public clientName = "unknown";
  public gmcpEnabled = false;
  public isQuietMode = false;
  public missedMessages: string[] = [];

  constructor(id: string, protocol: ProtocolType, transport: TransportAdapter) {
    super();
    this.id = id;
    this.protocol = protocol;
    this.transport = transport;
  }
  public sendGmcp(pkg: string, data: unknown): void {
    if (this.protocol === 'TELNET' && this.gmcpEnabled && this.transport.writeRaw) {
      const payload = Buffer.from(`${pkg} ${JSON.stringify(data)}`, 'utf8');
      const packet = Buffer.concat([
        Buffer.from([0xff, 0xfa, 0xc9]), // IAC SB GMCP (201)
        payload,
        Buffer.from([0xff, 0xf0]),       // IAC SE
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

  public sendLine(text = '', bypassQuiet = false): void {
    this.send(`${text}\r\n`, bypassQuiet);
  }

  public readAndClearMissed(): string[] {
    const copy = [...this.missedMessages];
    this.missedMessages = [];
    return copy;
  }

  public enqueueCommand(rawLine: string): void {
    const trimmed = rawLine.trim();
    if (trimmed.length > 0) {
      this.commandQueue.push(trimmed);
    }
  }

  public disconnect(): void {
    this.transport.close();
  }
  public setEcho(enabled: boolean): void {
    // Telnet IAC WILL ECHO (255, 251, 1) hides client local echo; IAC WONT ECHO (255, 252, 1) restores it
    if (this.protocol === "TELNET" && this.transport.writeRaw) {
      this.transport.writeRaw(Buffer.from([0xff, enabled ? 0xfc : 0xfb, 0x01]));
    }
  }
}
