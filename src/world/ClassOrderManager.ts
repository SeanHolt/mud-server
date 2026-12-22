import { randomUUID } from 'node:crypto';
import type { LivePlayer } from './Entities.js';
import { FactionManager } from './FactionManager.js';
import { grantGemDropToPlayer } from './GemAndEnchantSystem.js';
import { MATERIALS } from './ProfessionCatalog.js';
import type { World } from './World.js';

type MissionHazard = 'MAGIC' | 'MINIONS' | 'BOSS';

interface OrderChampionDef {
  key: string;
  name: string;
  title: string;
  counters: MissionHazard;
  minPlayerLevel: number;
  recruitCostGold: number;
}

export interface ClassOrderHallDef {
  className: string;
  hallName: string;
  factionKey: string;
  champions: readonly OrderChampionDef[];
}

const CLASS_ORDER_HALLS: Record<string, ClassOrderHallDef> = {
  WARRIOR: {
    className: 'Warrior',
    hallName: 'Valorous Skyhold Bastion',
    factionKey: 'MIDGAARD',
    champions: [
      {
        key: 'thorin',
        name: 'Thorin Ironbreaker',
        title: 'Vanguard Captain',
        counters: 'BOSS',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'valkyra',
        name: 'Valkyra Stormshield',
        title: 'Battlemaiden',
        counters: 'MINIONS',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'korgath',
        name: 'Korgath Bladefist',
        title: 'Warmaster',
        counters: 'BOSS',
        minPlayerLevel: 25,
        recruitCostGold: 1200,
      },
      {
        key: 'sigrun',
        name: 'Sigrun Runebreaker',
        title: 'Spell-Sunderer',
        counters: 'MAGIC',
        minPlayerLevel: 45,
        recruitCostGold: 3000,
      },
    ],
  },
  MAGE: {
    className: 'Mage',
    hallName: 'Hall of the Astral Guardian',
    factionKey: 'ASTRAL',
    champions: [
      {
        key: 'lyra',
        name: 'Magister Lyra',
        title: 'Evoker',
        counters: 'MINIONS',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'varen',
        name: 'Archmage Varen',
        title: 'Abjurer',
        counters: 'MAGIC',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'seraphina',
        name: 'Seraphina Starweave',
        title: 'Chronomancer',
        counters: 'BOSS',
        minPlayerLevel: 25,
        recruitCostGold: 1200,
      },
      {
        key: 'malakor',
        name: 'Adept Malakor',
        title: 'Spellbreaker',
        counters: 'MAGIC',
        minPlayerLevel: 45,
        recruitCostGold: 3000,
      },
    ],
  },
  CLERIC: {
    className: 'Cleric',
    hallName: 'Netherlight Cathedral',
    factionKey: 'DAWNBLADE',
    champions: [
      {
        key: 'elena',
        name: 'High Priestess Elena',
        title: 'Lightbearer',
        counters: 'MAGIC',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'marcus',
        name: 'Brother Marcus',
        title: 'Templar Warden',
        counters: 'MINIONS',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'aurelia',
        name: 'Bishop Aurelia',
        title: 'Sun-Oracle',
        counters: 'BOSS',
        minPlayerLevel: 25,
        recruitCostGold: 1200,
      },
      {
        key: 'cassian',
        name: 'Inquisitor Cassian',
        title: 'Purifier',
        counters: 'MAGIC',
        minPlayerLevel: 45,
        recruitCostGold: 3000,
      },
    ],
  },
  ROGUE: {
    className: 'Rogue',
    hallName: 'The Uncrowned Shadow-Vault',
    factionKey: 'SYNDICATE',
    champions: [
      {
        key: 'vex',
        name: 'Vex Nightwhisper',
        title: 'Master Assassin',
        counters: 'BOSS',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'garrett',
        name: 'Garrett Quickblade',
        title: 'Duelist',
        counters: 'MINIONS',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'nyx',
        name: 'Nyx Veilwalker',
        title: 'Arcane Trickster',
        counters: 'MAGIC',
        minPlayerLevel: 25,
        recruitCostGold: 1200,
      },
      {
        key: 'corvus',
        name: 'Lord Corvus',
        title: 'Shadowbroker',
        counters: 'BOSS',
        minPlayerLevel: 45,
        recruitCostGold: 3000,
      },
    ],
  },
  PALADIN: {
    className: 'Paladin',
    hallName: 'Sanctum of the Silver Dawn',
    factionKey: 'DAWNBLADE',
    champions: [
      {
        key: 'uther',
        name: 'Sir Uther Dawnbringer',
        title: 'Crusader',
        counters: 'BOSS',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'liadrin',
        name: 'Lady Liadrin',
        title: 'Vindicator',
        counters: 'MINIONS',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'turalyon',
        name: 'High Exarch Turalyon',
        title: 'Lightforged',
        counters: 'MAGIC',
        minPlayerLevel: 25,
        recruitCostGold: 1200,
      },
      {
        key: 'galahad',
        name: 'Sir Galahad',
        title: 'Aegis Knight',
        counters: 'BOSS',
        minPlayerLevel: 45,
        recruitCostGold: 3000,
      },
    ],
  },
  NECROMANCER: {
    className: 'Necromancer',
    hallName: 'Acherus Ebon Necropolis',
    factionKey: 'SYNDICATE',
    champions: [
      {
        key: 'morgraine',
        name: 'Dreadlord Morgraine',
        title: 'Deathspeaker',
        counters: 'BOSS',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'lilith',
        name: 'Mistress Lilith',
        title: 'Soulbinder',
        counters: 'MAGIC',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'kelthuzad',
        name: 'Archlich Thuzad',
        title: 'Frostweaver',
        counters: 'MINIONS',
        minPlayerLevel: 25,
        recruitCostGold: 1200,
      },
      {
        key: 'ravak',
        name: 'Baron Ravak',
        title: 'Bone Colossus',
        counters: 'BOSS',
        minPlayerLevel: 45,
        recruitCostGold: 3000,
      },
    ],
  },
  RANGER: {
    className: 'Ranger',
    hallName: 'Trueshot Timber Lodge',
    factionKey: 'SYLVAN',
    champions: [
      {
        key: 'sylvanas',
        name: 'Ranger-General Sylva',
        title: 'Pathfinder',
        counters: 'MINIONS',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'rexxar',
        name: 'Rexxar Wildheart',
        title: 'Beastmaster',
        counters: 'BOSS',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'halduron',
        name: 'Halduron Brightwing',
        title: 'Farstrider',
        counters: 'MAGIC',
        minPlayerLevel: 25,
        recruitCostGold: 1200,
      },
      {
        key: 'alleria',
        name: 'Alleria Windrunner',
        title: 'Void-Scout',
        counters: 'BOSS',
        minPlayerLevel: 45,
        recruitCostGold: 3000,
      },
    ],
  },
  MONK: {
    className: 'Monk',
    hallName: 'Temple of the Five Dawns',
    factionKey: 'ASTRAL',
    champions: [
      {
        key: 'chen',
        name: 'Master Chen Stormstout',
        title: 'Brewmaster',
        counters: 'MINIONS',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'taran',
        name: 'Taran Zhu',
        title: 'Shadow-Pan',
        counters: 'BOSS',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'li',
        name: 'Mistweaver Li-Li',
        title: 'Spirit-Mender',
        counters: 'MAGIC',
        minPlayerLevel: 25,
        recruitCostGold: 1200,
      },
      {
        key: 'xuen',
        name: 'Elder Xuen',
        title: 'White Tiger',
        counters: 'BOSS',
        minPlayerLevel: 45,
        recruitCostGold: 3000,
      },
    ],
  },
  WIZARD: {
    className: 'Wizard',
    hallName: 'The High Astral Athenaeum',
    factionKey: 'ASTRAL',
    champions: [
      {
        key: 'khadgar',
        name: 'Archmage Khadgar',
        title: 'Loremaster',
        counters: 'MAGIC',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'medivh',
        name: 'Magus Medivh',
        title: 'Rift-Seer',
        counters: 'BOSS',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'jaina',
        name: 'Lady Jaina',
        title: 'Frost Archon',
        counters: 'MINIONS',
        minPlayerLevel: 25,
        recruitCostGold: 1200,
      },
      {
        key: 'aegwynn',
        name: 'Guardian Aegwynn',
        title: 'Runekeeper',
        counters: 'MAGIC',
        minPlayerLevel: 45,
        recruitCostGold: 3000,
      },
    ],
  },
  SHAMAN: {
    className: 'Shaman',
    hallName: 'Heart of the Elemental Maelstrom',
    factionKey: 'SYLVAN',
    champions: [
      {
        key: 'thrall',
        name: 'Farseer Thrall',
        title: 'Earthwarder',
        counters: 'BOSS',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'nobundo',
        name: 'Farseer Nobundo',
        title: 'Stormcaller',
        counters: 'MAGIC',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'rehgar',
        name: 'Rehgar Earthfury',
        title: 'Spiritwalker',
        counters: 'MINIONS',
        minPlayerLevel: 25,
        recruitCostGold: 1200,
      },
      {
        key: 'muln',
        name: 'Muln Earthfury',
        title: 'Earthen Ring',
        counters: 'BOSS',
        minPlayerLevel: 45,
        recruitCostGold: 3000,
      },
    ],
  },
  DRUID: {
    className: 'Druid',
    hallName: 'The Emerald Dreamgrove',
    factionKey: 'SYLVAN',
    champions: [
      {
        key: 'malfurion',
        name: 'Archdruid Malfurion',
        title: 'Stormrage',
        counters: 'MAGIC',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'broll',
        name: 'Broll Bearmantle',
        title: 'Guardian',
        counters: 'BOSS',
        minPlayerLevel: 1,
        recruitCostGold: 0,
      },
      {
        key: 'hamuul',
        name: 'Archdruid Hamuul',
        title: 'Runetotem',
        counters: 'MINIONS',
        minPlayerLevel: 25,
        recruitCostGold: 1200,
      },
      {
        key: 'remulos',
        name: 'Keeper Remulos',
        title: 'Grove-Lord',
        counters: 'MAGIC',
        minPlayerLevel: 45,
        recruitCostGold: 3000,
      },
    ],
  },
};
interface OrderMissionEntry {
  id: string;
  shortId: number;
  title: string;
  hazard: MissionHazard;
  durationMinutes: number;
  rewardGold: number;
  rewardExp: number;
  rewardMaterialKey: string;
  rewardMaterialQty: number;
  status: 'AVAILABLE' | 'IN_PROGRESS';
  assignedChampionKey?: string;
  completesAt?: number;
}

export interface PlayerClassOrderState {
  unlockedChampions: string[];
  missions: OrderMissionEntry[];
  completedCount: number;
}

const MISSION_TEMPLATES: ReadonlyArray<{
  title: string;
  hazard: MissionHazard;
  durationMinutes: number;
  goldBase: number;
  expBase: number;
  matKey: string;
  matQty: number;
}> = [
  {
    title: 'Scout the Shattered Leylines',
    hazard: 'MAGIC',
    durationMinutes: 15,
    goldBase: 120,
    expBase: 250,
    matKey: 'arcane_dust',
    matQty: 3,
  },
  {
    title: 'Clear Goblin Ambush Pass',
    hazard: 'MINIONS',
    durationMinutes: 20,
    goldBase: 160,
    expBase: 320,
    matKey: 'iron_ingot',
    matQty: 4,
  },
  {
    title: 'Harvest Moonpetal Grove',
    hazard: 'MINIONS',
    durationMinutes: 25,
    goldBase: 180,
    expBase: 380,
    matKey: 'wild_herb',
    matQty: 4,
  },
  {
    title: 'Delve the Mithril Deep-Vein',
    hazard: 'BOSS',
    durationMinutes: 45,
    goldBase: 340,
    expBase: 650,
    matKey: 'mithril_bar',
    matQty: 3,
  },
  {
    title: 'Seal the Abyssal Rift-Gate',
    hazard: 'MAGIC',
    durationMinutes: 60,
    goldBase: 480,
    expBase: 900,
    matKey: 'astral_shard',
    matQty: 2,
  },
  {
    title: 'Hunt the Elder Wyrm Matriarch',
    hazard: 'BOSS',
    durationMinutes: 90,
    goldBase: 750,
    expBase: 1400,
    matKey: 'wyrm_scale',
    matQty: 3,
  },
];

export class ClassOrderManager {
  public static getHallForPlayer(player: LivePlayer): ClassOrderHallDef {
    const key = player.characterClass.toUpperCase();
    return CLASS_ORDER_HALLS[key] ?? CLASS_ORDER_HALLS.WARRIOR;
  }

  public static getOrderState(player: LivePlayer): PlayerClassOrderState {
    const hall = this.getHallForPlayer(player);
    const starterKeys = hall.champions.filter((c) => c.recruitCostGold === 0).map((c) => c.key);

    const raw = player.flags['classOrder'];
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const parsed = raw as unknown as PlayerClassOrderState;
      if (Array.isArray(parsed.unlockedChampions) && Array.isArray(parsed.missions)) {
        for (const sk of starterKeys) {
          if (!parsed.unlockedChampions.includes(sk)) parsed.unlockedChampions.push(sk);
        }
        this.refillAvailableMissions(player, parsed);
        return parsed;
      }
    }

    const fresh: PlayerClassOrderState = {
      unlockedChampions: [...starterKeys],
      missions: [],
      completedCount: 0,
    };
    this.refillAvailableMissions(player, fresh);
    player.flags['classOrder'] = fresh as unknown as never;
    return fresh;
  }

  private static refillAvailableMissions(player: LivePlayer, state: PlayerClassOrderState): void {
    const usedIds = new Set(state.missions.map((m) => m.shortId));
    let nextId = 1;
    while (state.missions.length < 4) {
      while (usedIds.has(nextId)) nextId++;
      usedIds.add(nextId);

      const tpl = MISSION_TEMPLATES[Math.floor(Math.random() * MISSION_TEMPLATES.length)];
      const lvlScale = 1 + Math.floor(player.level / 10) * 0.25;
      state.missions.push({
        id: randomUUID(),
        shortId: nextId,
        title: tpl.title,
        hazard: tpl.hazard,
        durationMinutes: tpl.durationMinutes,
        rewardGold: Math.round(tpl.goldBase * lvlScale),
        rewardExp: Math.round(tpl.expBase * lvlScale),
        rewardMaterialKey: tpl.matKey,
        rewardMaterialQty: tpl.matQty,
        status: 'AVAILABLE',
      });
    }
  }

  public static getBusyChampionKeys(state: PlayerClassOrderState): Set<string> {
    const busy = new Set<string>();
    for (const m of state.missions) {
      if (m.status === 'IN_PROGRESS' && m.assignedChampionKey) {
        busy.add(m.assignedChampionKey);
      }
    }
    return busy;
  }

  public static recruitChampion(player: LivePlayer, champKeyRaw: string): { ok: boolean; msg: string } {
    const hall = this.getHallForPlayer(player);
    const state = this.getOrderState(player);
    const targetKey = champKeyRaw.trim().toLowerCase();
    const champ = hall.champions.find(
      (c) => c.key === targetKey || c.name.toLowerCase().startsWith(targetKey),
    );
    if (!champ) {
      return { ok: false, msg: `No champion matching '${champKeyRaw}' belongs to ${hall.hallName}.` };
    }
    if (state.unlockedChampions.includes(champ.key)) {
      return { ok: false, msg: `${champ.name} has already sworn fealty to your Order.` };
    }
    if (player.level < champ.minPlayerLevel) {
      return {
        ok: false,
        msg: `Recruiting ${champ.name} requires character Level ${champ.minPlayerLevel}.`,
      };
    }
    if (player.gold < champ.recruitCostGold) {
      return {
        ok: false,
        msg: `Recruiting ${champ.name} costs ${champ.recruitCostGold} gold (you have ${player.gold}g).`,
      };
    }

    player.gold -= champ.recruitCostGold;
    state.unlockedChampions.push(champ.key);
    return {
      ok: true,
      msg: `{G*** ${champ.name} (${champ.title} — Counters: ${champ.counters}) has joined ${hall.hallName}! ***{x`,
    };
  }

  public static dispatchMission(
    player: LivePlayer,
    missionShortId: number,
    champKeyRaw: string,
  ): { ok: boolean; msg: string } {
    const hall = this.getHallForPlayer(player);
    const state = this.getOrderState(player);
    const mission = state.missions.find((m) => m.shortId === missionShortId);
    if (!mission) {
      return { ok: false, msg: `Mission #${missionShortId} was not found on your Mission Table.` };
    }
    if (mission.status === 'IN_PROGRESS') {
      return { ok: false, msg: `Mission #${missionShortId} is already underway!` };
    }

    const cleanChamp = champKeyRaw.trim().toLowerCase();
    const champ = hall.champions.find(
      (c) =>
        state.unlockedChampions.includes(c.key) &&
        (c.key === cleanChamp || c.name.toLowerCase().startsWith(cleanChamp)),
    );
    if (!champ) {
      return {
        ok: false,
        msg: `You have no unlocked Order Champion matching '${champKeyRaw}'. Type \`champions\` to view your roster.`,
      };
    }

    const busy = this.getBusyChampionKeys(state);
    if (busy.has(champ.key)) {
      return { ok: false, msg: `${champ.name} is already deployed on another mission!` };
    }

    mission.status = 'IN_PROGRESS';
    mission.assignedChampionKey = champ.key;
    mission.completesAt = Date.now() + mission.durationMinutes * 60 * 1000;

    const matchedCounter = champ.counters === mission.hazard;

    return {
      ok: true,
      msg:
        `{G[Mission Table] Dispatched {W${champ.name}{G on '#${mission.shortId} ${mission.title}' (${mission.durationMinutes}m). ` +
        `Success Chance: ${matchedCounter ? '{C95% (Hazard Countered!)' : '{Y60%'}{G.{x`,
    };
  }

  public static claimCompletedMissions(player: LivePlayer, world: World): string[] {
    const hall = this.getHallForPlayer(player);
    const state = this.getOrderState(player);
    const now = Date.now();
    const logs: string[] = [];

    const remaining: OrderMissionEntry[] = [];
    for (const m of state.missions) {
      if (m.status !== 'IN_PROGRESS' || (m.completesAt ?? 0) > now) {
        remaining.push(m);
        continue;
      }

      const champ = hall.champions.find((c) => c.key === m.assignedChampionKey);
      const successChance = champ?.counters === m.hazard ? 0.95 : 0.6;
      const succeeded = Math.random() < successChance;

      if (!succeeded) {
        logs.push(
          `{R[Mission Failed] ${champ?.name ?? 'Your Champion'} returned wounded from '${m.title}' (Hazard: ${m.hazard}).{x`,
        );
        continue;
      }

      player.gold += m.rewardGold;
      player.exp += m.rewardExp;
      const curMat = player.materials.get(m.rewardMaterialKey) ?? 0;
      player.materials.set(m.rewardMaterialKey, curMat + m.rewardMaterialQty);
      state.completedCount += 1;

      const matName = MATERIALS[m.rewardMaterialKey]?.name ?? m.rewardMaterialKey;
      logs.push(
        `{G[Mission Complete] '${m.title}' succeeded! Claimed +${m.rewardGold}g, +${m.rewardExp} XP, and +${m.rewardMaterialQty}x ${matName}.{x`,
      );
      FactionManager.adjustReputation(player, hall.factionKey, 20, false, world);

      // 15% bonus socket gem on successful mission completion
      if (Math.random() < 0.15) {
        const baseProtoId =
          Array.from(world.itemPrototypes.values()).find((it) => it.itemType === 'MISC')?.id ?? 1;
        const gem = grantGemDropToPlayer(player, player.level, baseProtoId);
        logs.push(
          `{M  [Bonus Loot] ${champ?.name ?? 'Your Champion'} recovered a socketable gem: ${gem.shortDesc}{M!{x`,
        );
      }
    }

    state.missions = remaining;
    this.refillAvailableMissions(player, state);
    return logs;
  }
}
