import type { AreaParser, ParsedArea, ParsedItem, ParsedRoom } from './AreaImporterTypes.js';

export const DIR_INDEX: Record<number, string> = {
  0: 'north',
  1: 'east',
  2: 'south',
  3: 'west',
  4: 'up',
  5: 'down',
};

export class AreaScanner {
  private pos = 0;
  constructor(
    private src: string,
    private skipLeadingLineBreaks = false,
  ) {}

  public eof(): boolean {
    return this.pos >= this.src.length;
  }

  public skipWhitespace(): void {
    while (!this.eof() && /\s/.test(this.src[this.pos])) this.pos++;
  }

  public peekNonSpace(): string {
    this.skipWhitespace();
    return this.src[this.pos] ?? '';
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

  public readWord(): string {
    this.skipWhitespace();
    let end = this.pos;
    while (end < this.src.length && !/\s/.test(this.src[end])) end++;
    const word = this.src.slice(this.pos, end);
    this.pos = end;
    return word;
  }

  public readLine(): string {
    if (this.skipLeadingLineBreaks) {
      while (!this.eof() && (this.src[this.pos] === '\r' || this.src[this.pos] === '\n')) {
        this.pos++;
      }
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
}

export function estimateDiceAvg(dice: string): number {
  const m = /^(\d+)d(\d+)([+-]\d+)?$/.exec(dice.trim());
  if (!m) return 40;
  const count = Number(m[1]);
  const sides = Number(m[2]);
  const mod = m[3] ? Number(m[3]) : 0;
  return Math.max(10, Math.round(count * ((sides + 1) / 2) + mod));
}
export class DikuRomParser implements AreaParser {
  public readonly formatName = 'Diku/ROM (.are)';

  public canParse(content: string, filename: string): boolean {
    return filename.toLowerCase().endsWith('.are') || /#AREA|#ROOMS|#MOBILES/.test(content);
  }

  public parse(content: string): ParsedArea {
    const area: ParsedArea = {
      zoneName: 'Imported Diku/ROM Realm',
      minLevel: 1,
      maxLevel: 50,
      resetIntervalMinutes: 15,
      rooms: [],
      mobs: [],
      items: [],
      shopStockByMobVnum: new Map(),
    };

    const scanner = new AreaScanner(content);

    while (!scanner.eof()) {
      const token = scanner.readWord();
      if (!token) break;

      if (token === '#AREA') {
        const header = scanner.readTildeString();
        const lvlMatch = /\{\s*(\d+)\s+(\d+)\s*\}/.exec(header);
        if (lvlMatch) {
          area.minLevel = Number(lvlMatch[1]);
          area.maxLevel = Number(lvlMatch[2]);
        }
        const cleaned = header.replace(/\{[^}]*\}/g, '').trim();
        if (cleaned) area.zoneName = cleaned.slice(0, 64);
      } else if (token === '#ROOMS') {
        this.parseRooms(scanner, area);
      } else if (token === '#MOBILES') {
        this.parseMobs(scanner, area);
      } else if (token === '#OBJECTS') {
        this.parseItems(scanner, area);
      } else if (token === '#RESETS') {
        this.parseResets(scanner, area);
      } else if (token === '#$') {
        break;
      }
    }

    return area;
  }

  private parseRooms(scanner: AreaScanner, area: ParsedArea): void {
    while (!scanner.eof()) {
      const header = scanner.readWord();
      if (!header.startsWith('#') || header === '#0') break;

      const vnum = Number.parseInt(header.slice(1), 10);
      const title = scanner.readTildeString() || `Room #${vnum}`;
      const description = scanner.readTildeString() || 'An imported room.';
      const roomFlagsLine = scanner.readLine();
      const flags: string[] = [];
      if (/\b(safe|1024)\b/i.test(roomFlagsLine)) flags.push('SAFE');
      if (/\b(no_mob|4)\b/i.test(roomFlagsLine)) flags.push('NO_MOB');

      const room: ParsedRoom = { vnum, title, description, flags, exits: {} };

      while (!scanner.eof()) {
        const sub = scanner.readWord();
        if (sub === 'S') break;
        if (sub.startsWith('D') && sub.length === 2) {
          const dir = DIR_INDEX[Number.parseInt(sub[1], 10)];
          scanner.readTildeString(); // exit desc
          scanner.readTildeString(); // exit keywords
          const exitNums = scanner.readLine().split(/\s+/).map(Number);
          const [locks = 0, keyVnum = -1, targetVnum = 0] = exitNums;
          if (dir && targetVnum > 0) {
            const doorFlags: string[] = [];
            if (locks >= 1) doorFlags.push('DOOR', 'CLOSED');
            if (locks >= 2) doorFlags.push('LOCKED');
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

  private parseMobs(scanner: AreaScanner, area: ParsedArea): void {
    while (!scanner.eof()) {
      const header = scanner.readWord();
      if (!header.startsWith('#') || header === '#0') break;

      const vnum = Number.parseInt(header.slice(1), 10);
      const keywords = scanner.readTildeString() || `mob ${vnum}`;
      const shortDesc = scanner.readTildeString() || `a creature (#${vnum})`;
      const longDesc = scanner.readTildeString() || `${shortDesc} is standing here.`;
      scanner.readTildeString(); // detailed look desc
      scanner.readTildeString(); // race

      const actLine = scanner.readLine();
      const aiFlags: string[] = [];
      if (/\b(sentinel|2|B)\b/i.test(actLine)) aiFlags.push('SENTINEL');
      else aiFlags.push('WANDER');
      if (/\b(aggressive|32|F)\b/i.test(actLine)) aiFlags.push('AGGRESSIVE');

      const statLine = scanner.readLine().split(/\s+/);
      const level = Math.max(1, Number.parseInt(statLine[0], 10) || 1);
      const hitDice = statLine[2]?.includes('d') ? statLine[2] : `${level}d8+${level * 10}`;
      const damageDice = statLine[4]?.includes('d')
        ? statLine[4]
        : `1d${Math.max(4, level + 3)}+${Math.floor(level / 2)}`;

      scanner.readLine(); // armor class line
      scanner.readLine(); // off/imm/res/vuln line
      scanner.readLine(); // position/sex/wealth line

      area.mobs.push({
        vnum,
        keywords,
        shortDesc,
        longDesc,
        level,
        maxHp: estimateDiceAvg(hitDice),
        damageDice,
        expReward: level * 25,
        goldReward: level * 5,
        aiFlags,
      });
    }
  }

  private parseItems(scanner: AreaScanner, area: ParsedArea): void {
    while (!scanner.eof()) {
      const header = scanner.readWord();
      if (!header.startsWith('#') || header === '#0') break;

      const vnum = Number.parseInt(header.slice(1), 10);
      const keywords = scanner.readTildeString() || `item ${vnum}`;
      const shortDesc = scanner.readTildeString() || `an item (#${vnum})`;
      const longDesc = scanner.readTildeString() || `${shortDesc} lies here.`;
      scanner.readTildeString(); // material

      const typeLine = scanner.readLine().split(/\s+/);
      const rawType = (typeLine[0] ?? '').toLowerCase();
      const wearBits = (typeLine[2] ?? '').toUpperCase();

      const valLine = scanner.readLine().split(/\s+/);
      const costLine = scanner.readLine().split(/\s+/);
      const value = Math.max(1, Number.parseInt(costLine[1], 10) || 10);

      let itemType: ParsedItem['itemType'] = 'MISC';
      let wearSlot: string | null = null;
      const properties: Record<string, unknown> = { value };

      if (rawType === 'weapon' || rawType === '5') {
        itemType = 'WEAPON';
        wearSlot = 'WIELD';
        const dCount = Number.parseInt(valLine[1], 10) || 1;
        const dSides = Number.parseInt(valLine[2], 10) || 6;
        properties.damageDice = `${Math.max(1, dCount)}d${Math.max(4, dSides)}+1`;
      } else if (rawType === 'armor' || rawType === '9') {
        itemType = 'ARMOR';
        wearSlot = wearBits.includes('HEAD') ? 'HEAD' : wearBits.includes('SHIELD') ? 'SHIELD' : 'BODY';
        properties.ac = Math.max(1, Number.parseInt(valLine[0], 10) || 2);
      } else if (rawType === 'potion' || rawType === '10' || rawType === 'food' || rawType === '19') {
        itemType = 'CONSUMABLE';
        properties.healHp = 25;
      } else if (rawType === 'container' || rawType === '15') {
        itemType = 'CONTAINER';
        properties.capacity = 15;
      } else if (rawType === 'key' || rawType === '18') {
        itemType = 'KEY';
      }

      area.items.push({ vnum, keywords, shortDesc, longDesc, itemType, wearSlot, properties });
    }
  }

  private parseResets(scanner: AreaScanner, area: ParsedArea): void {
    let lastMobVnum: number | undefined;

    while (!scanner.eof()) {
      const cmd = scanner.readWord();
      if (!cmd || cmd === 'S') break;
      if (cmd.startsWith('*')) {
        scanner.readLine();
        continue;
      }

      const parts = scanner.readLine().split(/\s+/).map(Number);
      if (cmd === 'M') {
        const [, mobVnum, , roomVnum] = parts;
        lastMobVnum = mobVnum;
        const mob = area.mobs.find((m) => m.vnum === mobVnum);
        if (mob && !mob.spawnRoomVnum) mob.spawnRoomVnum = roomVnum;
      } else if ((cmd === 'G' || cmd === 'E') && lastMobVnum !== undefined) {
        const [, itemVnum] = parts;
        const list = area.shopStockByMobVnum.get(lastMobVnum) ?? [];
        if (!list.includes(itemVnum)) list.push(itemVnum);
        area.shopStockByMobVnum.set(lastMobVnum, list);
      }
    }
  }
}
