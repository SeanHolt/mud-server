import type { LiveItem, LiveMob, LivePlayer, RoomExit } from './Entities.js';

export class Room {
  public id: number;
  public zoneId: number;
  public title: string;
  public description: string;
  public exits: Record<string, RoomExit>;
  public flags: string[];
  public players: Map<number, LivePlayer> = new Map();
  public mobs: Map<string, LiveMob> = new Map();
  public items: LiveItem[] = [];

  constructor(data: {
    id: number;
    zoneId: number;
    title: string;
    description: string;
    exits: Record<string, RoomExit>;
    flags: string[];
  }) {
    this.id = data.id;
    this.zoneId = data.zoneId;
    this.title = data.title;
    this.description = data.description;
    this.exits = data.exits;
    this.flags = data.flags;
  }

  public broadcast(message: string, excludeCharacterId?: number): void {
    for (const player of this.players.values()) {
      if (player.characterId !== excludeCharacterId) {
        player.session.sendLine(message);
      }
    }
  }
}
