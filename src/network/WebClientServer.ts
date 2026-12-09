import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { World } from '../world/World.js';
import { BuilderApiHandler } from './BuilderApiHandler.js';
import { AdminApiHandler } from './AdminApiHandler.js';

export class WebClientServer {
  private server: http.Server;
  private builderApi: BuilderApiHandler;
  private adminApi: AdminApiHandler;

  constructor(private wsPort: number, world: World) {
    this.builderApi = new BuilderApiHandler(world);
    this.adminApi = new AdminApiHandler(world);

    this.server = http.createServer(async (req, res) => {
      if (await this.builderApi.handle(req, res)) return;
      if (await this.adminApi.handle(req, res)) return;

      if (req.url === '/config.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript' });
        res.end(`window.MUD_WS_PORT = ${this.wsPort};`);
        return;
      }

      const targetFile = req.url?.startsWith('/builder')
        ? 'builder.html'
        : req.url?.startsWith('/admin')
          ? 'admin.html'
          : 'index.html';

      const filePath = path.join(process.cwd(), 'public', targetFile);
      fs.readFile(filePath, (err, content) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('File not found.');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(content);
      });
    });
  }

  public listen(port: number): void {
    this.server.listen(port, () => {
      console.log(`[WebClient] Terminal: http://localhost:${port} | Builder: http://localhost:${port}/builder.html | Admin: http://localhost:${port}/admin.html`);
    });
  }
}
