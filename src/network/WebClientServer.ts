import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

export class WebClientServer {
  private server: http.Server;

  constructor(private wsPort: number) {
    this.server = http.createServer((req, res) => {
      if (req.url === '/config.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript' });
        res.end(`window.MUD_WS_PORT = ${this.wsPort};`);
        return;
      }

      const filePath = path.join(process.cwd(), 'public', 'index.html');
      fs.readFile(filePath, (err, content) => {
        if (err) {
          res.writeHead(500, { 'Content-Type': 'text/plain' });
          res.end('Failed to load web client.');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(content);
      });
    });
  }

  public listen(port: number): void {
    this.server.listen(port, () => {
      console.log(`[WebClient] Browser terminal available at http://localhost:${port}`);
    });
  }
}
