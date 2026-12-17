import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { World } from '../world/World.js';
import { AdminApiHandler } from './AdminApiHandler.js';
import { BuilderApiHandler } from './BuilderApiHandler.js';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

export class WebClientServer {
  private server: http.Server;
  private builderApi: BuilderApiHandler;
  private adminApi: AdminApiHandler;

  constructor(
    private wsPort: number,
    world: World,
  ) {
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
      const cleanUrl = (req.url ?? '/').split('?')[0];
      const publicDir = path.resolve(process.cwd(), 'public');

      let relativePath = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
      if (cleanUrl === '/builder') relativePath = 'builder.html';
      else if (cleanUrl === '/admin') relativePath = 'admin.html';

      const filePath = path.resolve(publicDir, relativePath);
      if (!filePath.startsWith(publicDir)) {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        res.end('Forbidden.');
        return;
      }

      fs.readFile(filePath, (err, content) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('File not found.');
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': contentType });
        res.end(content);
      });
    });
  }

  public listen(port: number): void {
    this.server.listen(port, () => {
      console.log(
        `[WebClient] Terminal: http://localhost:${port} | Builder: http://localhost:${port}/builder.html | Admin: http://localhost:${port}/admin.html`,
      );
    });
  }
}
