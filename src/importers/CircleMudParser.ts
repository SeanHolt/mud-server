import fs from 'node:fs';
import path from 'node:path';
import type { AreaParser, ParsedArea, ParsedItem, ParsedRoom } from './AreaImporterTypes.js';

const DIR_INDEX: Record<number, string> = {
  0: 'north',
  1: 'east',
  2: 'south',
  3: 'west',
  4: 'up',
  5: 'down',
};

class CircleScanner {
  private pos = 0;
  constructor(private src: string) {}

  public eof(): boolean {
    return this.pos >= this.src.length;
  }

  public skipWhitespace(): void {
    while (!this.eof() && /\s/.test(this.src[this.pos])) this.pos++;
  }

  public readTildeString(): string {
    this.skipWhitespace();
    const end = this.src.indexOf('~', this.pos);
    if (end === -1) {
      const rest = this.src.slice(this.pos).trim();
      this.pos = this.src.length;
      return rest;
    }
    const str = this.src.slice(this.pos, end).replace(/\r?\n/g, ' ').trim();
    this.pos = end + 1;
    return str;
  }

  public readLine(): string {
    while (!this.eof() && (this.src[this.pos] === '\r' || this.src[this.pos] === '\n')) {
      this.pos++;
    }
    const end = this.src.indexOf('\n', this.pos);
    if (end === -1) {
      const rest = this.src.slice(this.pos).trim();
      this.pos = this.src.length;
      return rest;
    }
    const line = this.src.slice(this.pos, end).trim();
    this.pos = end + 1;
    return line;
  }

  public peekNonSpace(): string {
    this.skipWhitespace();
    return this.src[this.pos] ?? '';
  }
}

function estimateDiceAvg(dice: string): number {
  const m = /^(\d+)d(\d+)([+-]\d+)?$/.exec(dice.trim());
  if (!m) return 40;
  const count = Number(m[1]);
  const sides = Number(m[2]);
  const mod = m[3] ? Number(m[3]) : 0;
  return Math.max(10, Math.round(count * ((sides + 1) / 2) + mod));
}
export class CircleMudParser implements AreaParser {
  public readonly formatName = 'CircleMUD / tbaMUD (.wld/.mob/.obj/.zon)';

  public canParse(_content: string, filename: string): boolean {
    return /\.(wld|mob|obj|zon)$/i.test(filename);
  }

  public parse(_content: string, fullFilePath?: string): ParsedArea {
    const area: ParsedArea = {
      zoneName: 'Imported CircleMUD Zone',
      minLevel: 1,
      maxLevel: 50,
      resetIntervalMinutes: 15,
      rooms: [],
      mobs: [],
      items: [],
      shopStockByMobVnum: new Map(),
    };

    if (!fullFilePath) {
      this.parseWld(_content, area);
      return area;
    }

    const dir = path.dirname(fullFilePath);
    const base = path.basename(fullFilePath, path.extname(fullFilePath));

    const tryRead = (ext: string): string | null => {
      const candidate = path.join(dir, `${base}.${ext}`);
      return fs.existsSync(candidate) ? fs.readFileSync(candidate, 'utf8') : null;
    };

    const zonRaw = tryRead('zon');
    const wldRaw = tryRead('wld');
    const mobRaw = tryRead('mob');
    const objRaw = tryRead('obj');

    if (wldRaw) this.parseWld(wldRaw, area);
    if (mobRaw) this.parseMob(mobRaw, area);
    if (objRaw) this.parseObj(objRaw, area);
    if (zonRaw) this.parseZon(zonRaw, area);

    return area;
  }

  private parseZon(src: string, area: ParsedArea): void {
    const scanner = new CircleScanner(src);
    const header = scanner.readLine();
    if (!header.startsWith('#')) return;

    const name = scanner.readTildeString();
    if (name) area.zoneName = name.slice(0, 64);

    const meta = scanner.readLine().split(/\s+/).map(Number);
    if (meta[2] && meta[2] > 0) area.resetIntervalMinutes = meta[2];

    let lastMobVnum: number | undefined;
    while (!scanner.eof()) {
      const line = scanner.readLine();
      if (!line || line.startsWith('*')) continue;
      if (line === 'S' || line === '$~') break;

      const parts = line.split(/\s+/);
      const cmd = parts[0];
      if (cmd === 'M') {
        const mobVnum = Number(parts[2]);
        const roomVnum = Number(parts[4]);
        lastMobVnum = mobVnum;
        const mob = area.mobs.find((m) => m.vnum === mobVnum);
        if (mob && !mob.spawnRoomVnum) mob.spawnRoomVnum = roomVnum;
      } else if ((cmd === 'G' || cmd === 'E') && lastMobVnum !== undefined) {
        const itemVnum = Number(parts[2]);
        const list = area.shopStockByMobVnum.get(lastMobVnum) ?? [];
        if (!list.includes(itemVnum)) list.push(itemVnum);
        area.shopStockByMobVnum.set(lastMobVnum, list);
      }
    }
  }

  private parseWld(src: string, area: ParsedArea): void {
    const scanner = new CircleScanner(src);
    while (!scanner.eof()) {
      const header = scanner.readLine();
      if (!header) continue;
      if (header === '$~' || header === '#99999') break;
      if (!header.startsWith('#')) continue;

      const vnum = Number.parseInt(header.slice(1), 10);
      const title = scanner.readTildeString() || `Room #${vnum}`;
      const description = scanner.readTildeString() || 'An imported CircleMUD room.';
      const flagParts = scanner.readLine().split(/\s+/);
      const flags: string[] = [];
      if (/\b(safe|h|128)\b/i.test(flagParts[1] ?? '')) flags.push('SAFE');
      if (/\b(nomob|c|4)\b/i.test(flagParts[1] ?? '')) flags.push('NO_MOB');

      const room: ParsedRoom = { vnum, title, description, flags, exits: {} };

      while (!scanner.eof()) {
        const sub = scanner.readLine();
        if (!sub || sub === 'S') break;
        if (sub.startsWith('D') && sub.length === 2) {
          const dir = DIR_INDEX[Number.parseInt(sub[1], 10)];
          scanner.readTildeString(); // exit desc
          scanner.readTildeString(); // exit keywords
          const [doorFlag = 0, keyVnum = -1, targetVnum = 0] = scanner.readLine().split(/\s+/).map(Number);
          if (dir && targetVnum > 0) {
            const doorFlags: string[] = [];
            if (doorFlag >= 1) doorFlags.push('DOOR', 'CLOSED');
            if (doorFlag >= 2) doorFlags.push('LOCKED');
            room.exits[dir] = {
              targetVnum,
              ...(doorFlags.length > 0 ? { doorFlags } : {}),
              ...(keyVnum > 0 ? { keyVnum } : {}),
            };
          }
        } else if (sub === 'E') {
          scanner.readTildeString();
          scanner.readTildeString();
        }
      }

      area.rooms.push(room);
    }
  }

  private parseMob(src: string, area: ParsedArea): void {
    const scanner = new CircleScanner(src);
    while (!scanner.eof()) {
      const header = scanner.readLine();
      if (!header) continue;
      if (header === '$~' || header === '#99999') break;
      if (!header.startsWith('#')) continue;

      const vnum = Number.parseInt(header.slice(1), 10);
      const keywords = scanner.readTildeString() || `mob ${vnum}`;
      const shortDesc = scanner.readTildeString() || `a creature (#${vnum})`;
      const longDesc = scanner.readTildeString() || `${shortDesc} is standing here.`;
      scanner.readTildeString(); // detailed desc

      const actParts = scanner.readLine().split(/\s+/);
      const actFlags = actParts[0] ?? '';
      const aiFlags: string[] = [];
      if (/[bB]|\b2\b/.test(actFlags)) aiFlags.push('SENTINEL');
      else aiFlags.push('WANDER');
      if (/[fF]|\b32\b/.test(actFlags)) aiFlags.push('AGGRESSIVE');

      const statParts = scanner.readLine().split(/\s+/);
      const level = Math.max(1, Number.parseInt(statParts[0], 10) || 1);
      const hitDice = statParts[3]?.includes('d') ? statParts[3] : `${level}d8+${level * 8}`;
      const damageDice = statParts[4]?.includes('d') ? statParts[4] : `1d${Math.max(4, level + 3)}+1`;

      const rewardParts = scanner.readLine().split(/\s+/).map(Number);
      const goldReward = Math.max(0, rewardParts[0] || level * 5);
      const expReward = Math.max(10, rewardParts[1] || level * 25);

      scanner.readLine(); // position / default pos / sex
      // Skip optional CircleMUD E-spec key: value lines until next #vnum or $~
      while (!scanner.eof() && scanner.peekNonSpace() !== '#' && scanner.peekNonSpace() !== '$') {
        const extra = scanner.readLine();
        if (extra === 'E') break;
      }

      area.mobs.push({
        vnum,
        keywords,
        shortDesc,
        longDesc,
        level,
        maxHp: estimateDiceAvg(hitDice),
        damageDice,
        expReward,
        goldReward,
        aiFlags,
      });
    }
  }

  private parseObj(src: string, area: ParsedArea): void {
    const scanner = new CircleScanner(src);
    while (!scanner.eof()) {
      const header = scanner.readLine();
      if (!header) continue;
      if (header === '$~' || header === '#99999') break;
      if (!header.startsWith('#')) continue;

      const vnum = Number.parseInt(header.slice(1), 10);
      const keywords = scanner.readTildeString() || `item ${vnum}`;
      const shortDesc = scanner.readTildeString() || `an item (#${vnum})`;
      const longDesc = scanner.readTildeString() || `${shortDesc} lies here.`;
      scanner.readTildeString(); // action desc

      const typeParts = scanner.readLine().split(/\s+/);
      const typeNum = Number.parseInt(typeParts[0], 10) || 12;
      const wearBits = typeParts[2] ?? '';

      const valParts = scanner.readLine().split(/\s+/).map(Number);
      const costParts = scanner.readLine().split(/\s+/).map(Number);
      const value = Math.max(1, costParts[1] || 10);

      let itemType: ParsedItem['itemType'] = 'MISC';
      let wearSlot: string | null = null;
      const properties: Record<string, unknown> = { value };

      if (typeNum === 5) {
        itemType = 'WEAPON';
        wearSlot = 'WIELD';
        properties.damageDice = `${Math.max(1, valParts[1] || 1)}d${Math.max(4, valParts[2] || 6)}+1`;
      } else if (typeNum === 9) {
        itemType = 'ARMOR';
        wearSlot = /[eE]/.test(wearBits) ? 'HEAD' : /[lL]/.test(wearBits) ? 'SHIELD' : 'BODY';
        properties.ac = Math.max(1, valParts[0] || 2);
      } else if (typeNum === 10 || typeNum === 19) {
        itemType = 'CONSUMABLE';
        properties.healHp = 25;
      } else if (typeNum === 15) {
        itemType = 'CONTAINER';
        properties.capacity = Math.max(5, valParts[0] || 15);
      } else if (typeNum === 18) {
        itemType = 'KEY';
      } else if (typeNum === 1) {
        itemType = 'MISC';
        wearSlot = 'LIGHT';
      }

      // Skip optional E (extra desc) or A (affect) blocks until next #vnum or $~
      while (!scanner.eof() && scanner.peekNonSpace() !== '#' && scanner.peekNonSpace() !== '$') {
        const sub = scanner.readLine();
        if (sub === 'E') {
          scanner.readTildeString();
          scanner.readTildeString();
        } else if (sub === 'A') {
          const [loc = 0, mod = 0] = scanner.readLine().split(/\s+/).map(Number);
          if (loc === 1) properties.str = (Number(properties.str) || 0) + mod;
          if (loc === 2) properties.dex = (Number(properties.dex) || 0) + mod;
          if (loc === 3) properties.int = (Number(properties.int) || 0) + mod;
          if (loc === 4) properties.wis = (Number(properties.wis) || 0) + mod;
          if (loc === 5) properties.con = (Number(properties.con) || 0) + mod;
          if (loc === 12) properties.maxMana = (Number(properties.maxMana) || 0) + mod;
          if (loc === 13) properties.maxHp = (Number(properties.maxHp) || 0) + mod;
          if (loc === 17) properties.ac = (Number(properties.ac) || 0) + Math.abs(mod);
          if (loc === 18) properties.hitroll = (Number(properties.hitroll) || 0) + mod;
          if (loc === 19) properties.damroll = (Number(properties.damroll) || 0) + mod;
        }
      }

      area.items.push({
        vnum,
        keywords,
        shortDesc,
        longDesc,
        itemType,
        wearSlot,
        properties,
      });
    }
  }
}
