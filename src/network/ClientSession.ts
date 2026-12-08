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

  constructor(id: string, protocol: ProtocolType, transport: TransportAdapter) {
    super();
    this.id = id;
    this.protocol = protocol;
    this.transport = transport;
  }

  public send(message: string): void {
    const formatted = AnsiFormatter.format(message, this.colorEnabled);
    this.transport.write(formatted);
  }

  public sendLine(message = ""): void {
    this.send(message + "\r\n");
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
