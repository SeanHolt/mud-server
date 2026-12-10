import { randomUUID } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { riftLeaderboard } from '../db/schema.js';
import { LiveMob, LivePlayer } from './Entities.js';
import { Room } from './Room.js';
import { World } from './World.js';
import { getRemortCount } from '../commands/RemortCommands.js';

export interface RiftBoon {
    id: string;
    name: string;
    description: string;
    lifestealPct?: number;
    damageMult?: number;
    manaCostMult?: number;
    thornsDamage?: number;
    grantHaste?: boolean;
    executeBonus?: boolean;
}

export const RIFT_BOONS: RiftBoon[] = [
    { id: 'vampiric', name: 'Vampiric Strikes', description: 'Heal for 10% of physical melee damage dealt.', lifestealPct: 0.1 },
    { id: 'arcane_echo', name: 'Arcane Echo', description: 'Spells cost 25% less mana and deal +15% damage.', manaCostMult: 0.75, damageMult: 1.15 },
    { id: 'thorns', name: 'Thorns Aura', description: 'Reflect 12 damage back whenever a creature strikes you.', thornsDamage: 12 },
    { id: 'swiftness', name: 'Rift Swiftness', description: 'Gain permanent Haste for the remainder of the run.', grantHaste: true },
    { id: 'executioner', name: 'Executioner', description: 'Deal +30% bonus damage to enemies below 35% HP.', executeBonus: true },
    { id: 'brutality', name: 'Savage Brutality', description: 'Increase all damage dealt by +20%.', damageMult: 1.2 },
];

interface RiftBiome {
    name: string;
    color: string;
    roomTitles: string[];
    roomDescriptions: string[];
    mobNames: Array<{ keywords: string; shortDesc: string; longDesc: string }>;
    bossTitle: { keywords: string; shortDesc: string; longDesc: string };
    aiFlags: string[];
}

const BIOMES: RiftBiome[] = [
    {
        name: 'Ashen Caldera',
        color: '{R',
        roomTitles: ['Magma-Veined Gallery', 'Charred Obsidian Hall', 'Cinder-Choked Bridge', 'Smoldering Basalt Chamber'],
        roomDescriptions: [
            'Rivers of sluggish lava illuminate jagged obsidian pillars with a fierce crimson glow.',
            'Sulfurous ash drifts through the superheated air above cracked volcanic stone.',
        ],
        mobNames: [
            { keywords: 'cinder hound', shortDesc: 'a blazing cinder hound', longDesc: 'A hound of living embers prowls here, trailing sparks.' },
            { keywords: 'obsidian sentinel', shortDesc: 'an obsidian flame sentinel', longDesc: 'A towering volcanic construct stands guard with a molten halberd.' },
        ],
        bossTitle: { keywords: 'pyraxus rift lord', shortDesc: '{RPyraxus, Lord of the Ashen Rift{x', longDesc: 'Wreathed in roaring firestorms, Pyraxus bars the descent portal!' },
        aiFlags: ['AGGRESSIVE', 'WEAK_ICE', 'RES_FIRE'],
    },
    {
        name: 'Frozen Abyss',
        color: '{C',
        roomTitles: ['Glacial Mirror Hall', 'Frost-Rimed Vault', 'Howling Ice Chasm', 'Crystalline Sanctum'],
        roomDescriptions: [
            'Towering walls of ancient blue ice reflect every flicker of light into endless shards.',
            'Bitter sub-zero winds howl through frozen archways draped in razor-sharp icicles.',
        ],
        mobNames: [
            { keywords: 'frost wraith', shortDesc: 'a shrieking frost wraith', longDesc: 'A translucent spirit of winter swirls across the frozen floor.' },
            { keywords: 'glacier brute', shortDesc: 'a hulking glacier brute', longDesc: 'A massive elemental of jagged permafrost lumbers toward you.' },
        ],
        bossTitle: { keywords: 'kryos abyssal warden', shortDesc: '{CKryos, Warden of the Frozen Abyss{x', longDesc: 'Encased in runic glacier armor, Kryos radiates lethal cold!' },
        aiFlags: ['AGGRESSIVE', 'WEAK_FIRE', 'RES_ICE'],
    },
    {
        name: 'Shadow Crypt',
        color: '{M',
        roomTitles: ['Whispering Catacomb', 'Hall of Black Mirrors', 'Dusk-Shrouded Nave', 'Void-Touched Ossuary'],
        roomDescriptions: [
            'Twisting tendrils of living shadow cling to the crumbling stone walls.',
            'An eerie silence hangs over rows of cracked black marble sarcophagi.',
        ],
        mobNames: [
            { keywords: 'void stalker', shortDesc: 'a chitinous void stalker', longDesc: 'A many-eyed shadow fiend crouches in the gloom, ready to pounce.' },
            { keywords: 'dread knight', shortDesc: 'an abyssal dread knight', longDesc: 'An armored phantom clutches a runed greatsword dripping violet mist.' },
        ],
        bossTitle: { keywords: 'malgath shadow archon', shortDesc: '{MMalgath, Archon of the Void{x', longDesc: 'Floating above a swirling rift of darkness, Malgath commands the shadows!' },
        aiFlags: ['AGGRESSIVE', 'WEAK_HOLY', 'RES_SHADOW'],
    },
];

export interface ActiveRiftRun {
    runId: string;
    leaderId: number;
    participantIds: Set<number>;
    baseLevel: number;
    floor: number;
    startedAt: number;
    roomIds: number[];
    entranceRoomId: number;
    bossRoomId: number;
    guardianInstanceId: string;
    guardianDefeated: boolean;
    pendingBoonChoices: RiftBoon[];
    boons: RiftBoon[];
}

export class RiftManager {
    private static nextTempRoomId = -10000;
    private static activeRuns = new Map<string, ActiveRiftRun>();
    private static playerToRun = new Map<number, string>();

    public static getRunForPlayer(characterId: number): ActiveRiftRun | undefined {
        const runId = this.playerToRun.get(characterId);
        return runId ? this.activeRuns.get(runId) : undefined;
    }

    public static getPlayerBoons(characterId: number): RiftBoon[] {
        return this.getRunForPlayer(characterId)?.boons ?? [];
    }

    public static hasBoon(characterId: number, boonId: string): boolean {
        return this.getPlayerBoons(characterId).some((b) => b.id === boonId);
    }

    public static startRun(leader: LivePlayer, partyMembers: LivePlayer[], world: World): ActiveRiftRun {
        const members = partyMembers.length > 0 ? partyMembers : [leader];
        const baseLevel = Math.max(...members.map((m) => m.level));

        const run: ActiveRiftRun = {
            runId: randomUUID(),
            leaderId: leader.characterId,
            participantIds: new Set(members.map((m) => m.characterId)),
            baseLevel,
            floor: 1,
            startedAt: Date.now(),
            roomIds: [],
            entranceRoomId: 0,
            bossRoomId: 0,
            guardianInstanceId: '',
            guardianDefeated: false,
            pendingBoonChoices: [],
            boons: [],
        };

        this.activeRuns.set(run.runId, run);
        for (const m of members) {
            this.playerToRun.set(m.characterId, run.runId);
        }

        this.generateFloor(run, world);
        return run;
    }

    public static generateFloor(run: ActiveRiftRun, world: World): void {
        // Clean up previous floor's temporary rooms from World
        for (const oldId of run.roomIds) {
            world.rooms.delete(oldId);
        }
        run.roomIds = [];
        run.guardianDefeated = false;
        run.pendingBoonChoices = [];

        const biome = BIOMES[Math.floor(Math.random() * BIOMES.length)];
        const roomCount = Math.min(9, 6 + Math.floor(run.floor / 2));
        const dirs = ['north', 'east', 'south', 'west'] as const;
        const opposite: Record<string, string> = { north: 'south', south: 'north', east: 'west', west: 'east' };
        const deltas: Record<string, { dx: number; dy: number }> = {
            north: { dx: 0, dy: -1 },
            south: { dx: 0, dy: 1 },
            east: { dx: 1, dy: 0 },
            west: { dx: -1, dy: 0 },
        };

        const grid = new Map<string, Room>();
        const createdRooms: Room[] = [];

        const makeRoom = (x: number, y: number, title: string, desc: string, flags: string[] = []): Room => {
            const id = this.nextTempRoomId--;
            const room = new Room({
                id,
                zoneId: 1,
                title: `${biome.color}[Rift F${run.floor}] ${title}{x`,
                description: desc,
                exits: {},
                flags: ['NO_MOB', ...flags],
            });
            grid.set(`${x},${y}`, room);
            world.rooms.set(id, room);
            run.roomIds.push(id);
            createdRooms.push(room);
            return room;
        };

        const entrance = makeRoom(0, 0, `${biome.name} Threshold`, 'A swirling arcane rift anchors this threshold. Deeper chambers stretch outward.', ['SAFE']);
        run.entranceRoomId = entrance.id;

        let frontier: Array<{ x: number; y: number; room: Room }> = [{ x: 0, y: 0, room: entrance }];
        let lastCoord = { x: 0, y: 0 };

        while (createdRooms.length < roomCount && frontier.length > 0) {
            const idx = Math.floor(Math.random() * frontier.length);
            const current = frontier[idx];
            const shuffledDirs = [...dirs].sort(() => Math.random() - 0.5);
            let branched = false;

            for (const d of shuffledDirs) {
                if (createdRooms.length >= roomCount) break;
                const nx = current.x + deltas[d].dx;
                const ny = current.y + deltas[d].dy;
                const key = `${nx},${ny}`;
                if (grid.has(key)) continue;

                const isLast = createdRooms.length === roomCount - 1;
                const title = isLast
                    ? `${biome.name} Guardian Sanctum`
                    : biome.roomTitles[Math.floor(Math.random() * biome.roomTitles.length)];
                const desc = isLast
                    ? 'A towering obsidian archway pulses with dimensional energy, guarded by the master of this floor!'
                    : biome.roomDescriptions[Math.floor(Math.random() * biome.roomDescriptions.length)];

                const nextRoom = makeRoom(nx, ny, title, desc);
                current.room.exits[d] = { targetRoomId: nextRoom.id };
                nextRoom.exits[opposite[d]] = { targetRoomId: current.room.id };

                frontier.push({ x: nx, y: ny, room: nextRoom });
                lastCoord = { x: nx, y: ny };
                branched = true;
            }

            if (!branched) frontier.splice(idx, 1);
        }

        const bossRoom = grid.get(`${lastCoord.x},${lastCoord.y}`) ?? createdRooms[createdRooms.length - 1];
        run.bossRoomId = bossRoom.id;
        // Build level-appropriate Rift loot pools from existing world item prototypes
        const scaledLevel = run.baseLevel + (run.floor - 1) * 2;
        const scaleMult = 1 + (run.floor - 1) * 0.25;

        const consumables = Array.from(world.itemPrototypes.values()).filter(
            (it) => it.itemType === 'CONSUMABLE'
        );
        const eligibleGear = Array.from(world.itemPrototypes.values()).filter((it) => {
            if (it.itemType !== 'WEAPON' && it.itemType !== 'ARMOR' && it.itemType !== 'CONTAINER') return false;
            const reqLvl = typeof it.properties.minLevel === 'number' ? it.properties.minLevel : 1;
            return reqLvl <= scaledLevel + 3;
        });

        const pickLootFlags = (isBoss: boolean, isMajorBoss: boolean): string[] => {
            const flags: string[] = [];
            if (consumables.length > 0) {
                const pot = consumables[Math.floor(Math.random() * consumables.length)];
                flags.push(`LOOT_${pot.id}_${isBoss ? 75 : 25}`);
            }
            if (eligibleGear.length > 0) {
                // Prefer higher-value gear on deeper floors
                const sorted = [...eligibleGear].sort(
                    (a, b) => Number(a.properties.value ?? 0) - Number(b.properties.value ?? 0)
                );
                const startIdx = isMajorBoss
                    ? Math.floor(sorted.length * 0.5)
                    : isBoss
                        ? Math.floor(sorted.length * 0.25)
                        : 0;
                const slice = sorted.slice(startIdx);
                const chosen = slice[Math.floor(Math.random() * slice.length)];
                const dropChance = isMajorBoss ? 100 : isBoss ? 50 : 12;
                flags.push(`LOOT_${chosen.id}_${dropChance}`);
            }
            return flags;
        };

        // Populate intermediate rooms with scaled Rift monsters
        for (const r of createdRooms) {
            if (r.id === entrance.id || r.id === bossRoom.id) continue;
            const count = Math.random() < 0.45 ? 2 : 1;
            for (let i = 0; i < count; i++) {
                const mobDef = biome.mobNames[Math.floor(Math.random() * biome.mobNames.length)];
                const hp = Math.round((45 + scaledLevel * 22) * scaleMult);
                const diceCount = Math.max(1, Math.min(6, Math.ceil(scaledLevel / 5)));
                const diceBonus = Math.round(scaledLevel * 0.8 * scaleMult);
                const instanceId = randomUUID();

                const mob: LiveMob = {
                    instanceId,
                    templateId: 0,
                    keywords: mobDef.keywords,
                    shortDesc: mobDef.shortDesc,
                    longDesc: mobDef.longDesc,
                    level: scaledLevel,
                    hp,
                    maxHp: hp,
                    damageDice: `${diceCount}d6+${diceBonus}`,
                    expReward: Math.round((40 + scaledLevel * 18) * scaleMult),
                    goldReward: Math.round((15 + scaledLevel * 6) * scaleMult),
                    aiFlags: [...biome.aiFlags, ...pickLootFlags(false, false)],
                    roomId: r.id,
                };
                r.mobs.set(instanceId, mob);
            }
        }

        // Spawn the Floor Guardian / Abyssal Boss in bossRoom
        const isMajorBoss = run.floor % 5 === 0;
        const bossHp = Math.round((120 + scaledLevel * 45) * scaleMult * (isMajorBoss ? 1.5 : 1.0));
        const bossDice = `${Math.max(2, Math.min(8, Math.ceil(scaledLevel / 4)))}d8+${Math.round(scaledLevel * 1.2 * scaleMult)}`;
        const guardianId = randomUUID();
        run.guardianInstanceId = guardianId;

        bossRoom.mobs.set(guardianId, {
            instanceId: guardianId,
            templateId: 0,
            keywords: `${biome.bossTitle.keywords} guardian boss`,
            shortDesc: isMajorBoss ? `{Y[ABYSSAL] ${biome.bossTitle.shortDesc}` : biome.bossTitle.shortDesc,
            longDesc: biome.bossTitle.longDesc,
            level: scaledLevel + (isMajorBoss ? 3 : 1),
            hp: bossHp,
            maxHp: bossHp,
            damageDice: bossDice,
            expReward: Math.round((150 + scaledLevel * 40) * scaleMult),
            goldReward: Math.round((60 + scaledLevel * 20) * scaleMult),
            aiFlags: [...biome.aiFlags, ...pickLootFlags(true, isMajorBoss)],
            roomId: bossRoom.id,
        });

    }

    public static onMobKilled(mob: LiveMob, world: World): ActiveRiftRun | undefined {
        for (const run of this.activeRuns.values()) {
            if (run.guardianInstanceId === mob.instanceId && !run.guardianDefeated) {
                run.guardianDefeated = true;
                // Offer 3 random Rift Boons not yet stacked (or any 3 if all owned)
                const pool = RIFT_BOONS.filter((b) => !run.boons.some((owned) => owned.id === b.id));
                const source = pool.length >= 3 ? pool : RIFT_BOONS;
                run.pendingBoonChoices = [...source].sort(() => Math.random() - 0.5).slice(0, 3);

                for (const charId of run.participantIds) {
                    const p = world.players.get(charId);
                    if (!p) continue;
                    p.session.sendLine(`\r\n{Y*** FLOOR ${run.floor} GUARDIAN DEFEATED! ***{x`);
                    p.session.sendLine('{GChoose a Rift Boon before descending (`rift boon <1-3>`), then type `rift descend`!{x');
                    run.pendingBoonChoices.forEach((b, idx) => {
                        p.session.sendLine(`  {C[${idx + 1}]{x {W${b.name}{x - ${b.description}`);
                    });
                }
                return run;
            }
        }
        return undefined;
    }

    public static async endRun(run: ActiveRiftRun, world: World, reason: string): Promise<void> {
        if (!this.activeRuns.has(run.runId)) return;
        this.activeRuns.delete(run.runId);

        const clearedFloors = run.guardianDefeated ? run.floor : run.floor - 1;
        const elapsedSeconds = Math.max(1, Math.floor((Date.now() - run.startedAt) / 1000));
        const recallRoom = world.rooms.get(1);

        for (const charId of run.participantIds) {
            this.playerToRun.delete(charId);
            const p = world.players.get(charId);
            if (!p) continue;

            if (run.roomIds.includes(p.roomId) && recallRoom) {
                world.rooms.get(p.roomId)?.players.delete(p.characterId);
                p.targetId = undefined;
                p.roomId = recallRoom.id;
                recallRoom.players.set(p.characterId, p);
            }

            p.session.sendLine(`\r\n{M[Rift Ended] ${reason} (Floors Cleared: ${clearedFloors}, Time: ${elapsedSeconds}s){x`);

            if (clearedFloors > 0) {
                await this.recordLeaderboard(p, clearedFloors, elapsedSeconds);
            }
        }

        for (const roomId of run.roomIds) {
            world.rooms.delete(roomId);
        }
    }

    private static async recordLeaderboard(player: LivePlayer, deepestFloor: number, clearTimeSeconds: number): Promise<void> {
        const [existing] = await db
            .select()
            .from(riftLeaderboard)
            .where(eq(riftLeaderboard.characterId, player.characterId));

        if (!existing) {
            await db.insert(riftLeaderboard).values({
                characterId: player.characterId,
                characterName: player.name,
                characterClass: player.characterClass,
                remortTier: getRemortCount(player),
                deepestFloor,
                clearTimeSeconds,
            });
        } else if (
            deepestFloor > existing.deepestFloor ||
            (deepestFloor === existing.deepestFloor && clearTimeSeconds < existing.clearTimeSeconds)
        ) {
            await db
                .update(riftLeaderboard)
                .set({
                    characterClass: player.characterClass,
                    remortTier: getRemortCount(player),
                    deepestFloor,
                    clearTimeSeconds,
                    achievedAt: new Date(),
                })
                .where(eq(riftLeaderboard.id, existing.id));
        }
    }
    public static async getTopLeaderboard(limit = 10) {
        return db
            .select()
            .from(riftLeaderboard)
            .orderBy(desc(riftLeaderboard.deepestFloor), riftLeaderboard.clearTimeSeconds)
            .limit(limit);
    }
}