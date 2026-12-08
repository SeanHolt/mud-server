import net from 'node:net';
import { ClientSession } from './ClientSession.js';

const IAC  = 255;
const DONT = 254;
const DO   = 253;
const WONT = 252;
const WILL = 251;
const SB   = 250;
const SE   = 240;

const OPT_ECHO  = 1;  // Echo
const OPT_SGA   = 3;  // Suppress Go Ahead
const OPT_TTYPE = 24; // Terminal Type
const OPT_NAWS  = 31; // Negotiate About Window Size

export class TelnetNegotiator {
  public static sendInitialHandshake(socket: net.Socket): void {
    // Ask client to send window size (NAWS) & terminal type (TTYPE), and suppress Go-Ahead
    socket.write(Buffer.from([
      IAC, DO, OPT_NAWS,
      IAC, DO, OPT_TTYPE,
      IAC, WILL, OPT_SGA,
    ]));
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

      // Escaped 255 literal
      if (cmd === IAC) {
        cleaned.push(255);
        i += 2;
        continue;
      }

      // Variable-length Subnegotiation: IAC SB <opt> ... IAC SE
      if (cmd === SB) {
        let end = i + 2;
        while (end < chunk.length - 1) {
          if (chunk[end] === IAC && chunk[end + 1] === SE) break;
          end++;
        }
        const opt = chunk[i + 2];
        const payload = chunk.subarray(i + 3, end);
        this.handleSubnegotiation(opt, payload, socket, session);
        i = end + 2;
        continue;
      }

      // 3-byte Option Negotiation: IAC <WILL|WONT|DO|DONT> <opt>
      if (i + 2 >= chunk.length) break;
      const opt = chunk[i + 2];
      this.handleOption(cmd, opt, socket);
      i += 3;
    }

    return Buffer.from(cleaned);
  }

  private static handleOption(cmd: number, opt: number, socket: net.Socket): void {
    if (cmd === WILL) {
      if (opt === OPT_NAWS) {
        socket.write(Buffer.from([IAC, DO, OPT_NAWS]));
      } else if (opt === OPT_TTYPE) {
        socket.write(Buffer.from([IAC, DO, OPT_TTYPE, IAC, SB, OPT_TTYPE, 1, IAC, SE]));
      } else if (opt === OPT_SGA) {
        socket.write(Buffer.from([IAC, DO, OPT_SGA]));
      } else {
        socket.write(Buffer.from([IAC, DONT, opt]));
      }
    } else if (cmd === DO) {
      if (opt === OPT_ECHO || opt === OPT_SGA) {
        socket.write(Buffer.from([IAC, WILL, opt]));
      } else {
        socket.write(Buffer.from([IAC, WONT, opt]));
      }
    }
  }

  private static handleSubnegotiation(opt: number, payload: Buffer, _socket: net.Socket, session: ClientSession): void {
    // NAWS: 4 bytes -> [widthHi, widthLo, heightHi, heightLo]
    if (opt === OPT_NAWS && payload.length >= 4) {
      const width = payload.readUInt16BE(0);
      const height = payload.readUInt16BE(2);
      if (width >= 20 && width <= 300) session.terminalWidth = width;
      if (height >= 10 && height <= 150) session.terminalHeight = height;
    }

    // TTYPE: [0 (IS), ...asciiBytes]
    if (opt === OPT_TTYPE && payload.length > 1 && payload[0] === 0) {
      session.clientName = payload.subarray(1).toString('ascii').trim() || 'unknown';
    }
  }
}
