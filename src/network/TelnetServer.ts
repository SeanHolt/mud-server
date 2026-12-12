import net from "node:net";
import { randomUUID } from "node:crypto";
import { ClientSession } from "./ClientSession.js";
import { TelnetNegotiator } from "./TelnetNegotiator.js";

export class TelnetServer {
  private server: net.Server;

  constructor(onNewSession: (session: ClientSession) => void) {
    this.server = net.createServer((socket) => {
      let lineBuffer = "";

      const session = new ClientSession(randomUUID(), "TELNET", {
        write: (data) => {
          if (!socket.destroyed) socket.write(data);
        },
        writeRaw: (bytes) => {
          if (!socket.destroyed) socket.write(bytes);
        },
        close: () => {
          if (!socket.destroyed) socket.end();
        },
      });
      TelnetNegotiator.sendInitialHandshake(socket);

      socket.on("data", (chunk: Buffer) => {
        const cleanBuf = TelnetNegotiator.extractCleanText(
          chunk,
          socket,
          session,
        );
        lineBuffer += cleanBuf.toString("utf8");
        const lines = lineBuffer.split(/\r\n|\r|\n/);
        lineBuffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          const clean = rawLine.replace(/\0/g, "").trim();
          if (!clean && !session.hasPendingPage()) continue; // Ignore stray empty CR/LF packets
          session.enqueueCommand(clean);
          session.emit("input", clean);
        }
      });

      socket.on("close", () => session.emit("disconnect"));
      socket.on("error", () => session.emit("disconnect"));

      onNewSession(session);
    });
  }

  public listen(port: number): void {
    this.server.listen(port, () => {
      console.log(`[Telnet] Listening on port ${port}`);
    });
  }
}
