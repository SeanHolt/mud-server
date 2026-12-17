import type net from 'node:net';
import type { ClientSession } from './ClientSession.js';

const IAC = 255;
const DONT = 254;
const DO = 253;
const WONT = 252;
const WILL = 251;
const SB = 250;
const SE = 240;

const OPT_ECHO = 1; // Echo
const OPT_SGA = 3; // Suppress Go Ahead
const OPT_TTYPE = 24; // Terminal Type
const OPT_NAWS = 31; // Negotiate About Window Size
const OPT_MSDP = 69; // MUD Server Data Protocol
const OPT_GMCP = 201; // Generic MUD Communication Protocol (0xC9)

export class TelnetNegotiator {
  public static sendInitialHandshake(socket: net.Socket): void {
    socket.write(
      Buffer.from([
        IAC,
        DO,
        OPT_NAWS,
        IAC,
        DO,
        OPT_TTYPE,
        IAC,
        WILL,
        OPT_SGA,
        IAC,
        WILL,
        OPT_GMCP,
        IAC,
        WILL,
        OPT_MSDP,
      ]),
    );
  }

  public static extractCleanText(chunk: Buffer, socket: net.Socket, session: ClientSession): Buffer {
    const cleaned: number[] = [];
    let i = 0;

    while (i < chunk.length) {
      if (chunk[i] !== IAC) {
        const b = chunk[i];
        if (b === 10 || b === 13 || b >= 32) cleaned.push(b);
        i++;
        continue;
      }

      if (i + 1 >= chunk.length) break;
      const cmd = chunk[i + 1];

      if (cmd === IAC) {
        cleaned.push(255);
        i += 2;
        continue;
      }

      if (cmd === SB) {
        let end = i + 2;
        while (end < chunk.length - 1) {
          if (chunk[end] === IAC && chunk[end + 1] === SE) break;
          end++;
        }
        if (end >= chunk.length - 1) break; // Incomplete subnegotiation

        const opt = chunk[i + 2];
        const payload = chunk.subarray(i + 3, end);
        this.handleSubnegotiation(opt, payload, socket, session);
        i = end + 2;
        continue;
      }

      if (i + 2 >= chunk.length) break;
      const opt = chunk[i + 2];
      this.handleOption(cmd, opt, socket, session);
      i += 3;
    }

    return Buffer.from(cleaned);
  }

  private static handleOption(cmd: number, opt: number, socket: net.Socket, session: ClientSession): void {
    if (cmd === WILL) {
      if (opt === OPT_NAWS) {
        socket.write(Buffer.from([IAC, DO, OPT_NAWS]));
      } else if (opt === OPT_TTYPE) {
        socket.write(Buffer.from([IAC, DO, OPT_TTYPE, IAC, SB, OPT_TTYPE, 1, IAC, SE]));
      } else if (opt === OPT_SGA || opt === OPT_GMCP || opt === OPT_MSDP) {
        if (opt === OPT_GMCP) session.gmcpEnabled = true;
        socket.write(Buffer.from([IAC, DO, opt]));
      } else {
        socket.write(Buffer.from([IAC, DONT, opt]));
      }
    } else if (cmd === DO) {
      if (opt === OPT_ECHO || opt === OPT_SGA || opt === OPT_GMCP || opt === OPT_MSDP) {
        if (opt === OPT_GMCP) session.gmcpEnabled = true;
        socket.write(Buffer.from([IAC, WILL, opt]));
      } else {
        socket.write(Buffer.from([IAC, WONT, opt]));
      }
    } else if (cmd === DONT && opt === OPT_GMCP) {
      session.gmcpEnabled = false;
    }
  }

  private static handleSubnegotiation(
    opt: number,
    payload: Buffer,
    _socket: net.Socket,
    session: ClientSession,
  ): void {
    if (opt === OPT_NAWS && payload.length >= 4) {
      const width = payload.readUInt16BE(0);
      const height = payload.readUInt16BE(2);
      if (width >= 20 && width <= 300) session.terminalWidth = width;
      if (height >= 10 && height <= 150) session.terminalHeight = height;
    }

    if (opt === OPT_TTYPE && payload.length > 1 && payload[0] === 0) {
      session.clientName = payload.subarray(1).toString('ascii').trim() || 'unknown';
    }

    // GMCP Subnegotiation: "<Package.Name> <optional JSON payload>"
    if (opt === OPT_GMCP && payload.length > 0) {
      const raw = payload.toString('utf8').trim();
      const spaceIdx = raw.indexOf(' ');
      const pkg = spaceIdx === -1 ? raw : raw.slice(0, spaceIdx);
      let data: unknown = null;
      if (spaceIdx !== -1) {
        try {
          data = JSON.parse(raw.slice(spaceIdx + 1));
        } catch {
          data = raw.slice(spaceIdx + 1);
        }
      }

      const lowerPkg = pkg.toLowerCase();
      if (lowerPkg === 'core.hello' && data && typeof data === 'object') {
        const client = (data as Record<string, unknown>).client;
        if (typeof client === 'string' && client.trim()) {
          session.clientName = client.trim();
        }
      } else if (lowerPkg === 'core.supports.set' && Array.isArray(data)) {
        session.setGmcpSupports(data.filter((x): x is string => typeof x === 'string'));
      } else if (lowerPkg === 'core.supports.add' && Array.isArray(data)) {
        session.addGmcpSupports(data.filter((x): x is string => typeof x === 'string'));
      } else if (lowerPkg === 'core.supports.remove' && Array.isArray(data)) {
        session.removeGmcpSupports(data.filter((x): x is string => typeof x === 'string'));
      } else if (lowerPkg === 'core.ping') {
        session.sendGmcp('Core.Ping', undefined);
      }

      session.emit('gmcp', { pkg, data });
    }
  }
}
