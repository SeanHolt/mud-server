import { WebSocketServer as WSServer, WebSocket } from 'ws';
import { randomUUID } from 'node:crypto';
import { ClientSession } from './ClientSession.js';

export class WebSocketServer {
  private wss?: WSServer;

  constructor(private onNewSession: (session: ClientSession) => void) { }

  public listen(port: number): void {
    this.wss = new WSServer({ port });

    this.wss.on('connection', (ws: WebSocket) => {
      const session = new ClientSession(randomUUID(), 'WEBSOCKET', {
        write: (data) => {
          if (ws.readyState === WebSocket.OPEN) ws.send(data);
        },
        close: () => {
          if (ws.readyState === WebSocket.OPEN) ws.close();
        },
      });
      session.on('gmcpOut', (payload: { pkg: string; data: unknown }) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(`\x00GMCP:${JSON.stringify(payload)}`);
        }
      });
      ws.on('message', (data) => {
        const text = data.toString('utf8').replace(/\r\n$|\r$|\n$/, '');
        for (const rawLine of text.split(/\r\n|\r|\n/)) {
          const clean = rawLine.replace(/\0/g, '').trim();
          if (!clean && !session.hasPendingPage()) continue;
          session.enqueueCommand(clean);
          session.emit('input', clean);
        }
      });

      ws.on('close', () => session.emit('disconnect'));
      ws.on('error', () => session.emit('disconnect'));

      this.onNewSession(session);
    });

    console.log(`[WebSocket] Listening on port ${port}`);
  }
}
