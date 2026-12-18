import { eq } from 'drizzle-orm';
import { type CharacterClass, CLASS_CONFIG } from '../combat/Skills.js';
import { notifyUnreadMail } from '../commands/BoardMailCommands.js';
import { db } from '../db/index.js';
import {
  type accounts,
  characterAliases,
  characterBestiary,
  characterFactions,
  characterKeyring,
  characterKnownRecipes,
  characterMaterials,
  characterMentorships,
  characterMercenaries,
  characterMounts,
  characterProfessions,
  characterRelics,
  characterSkillEvolutions,
  characterSkills,
  characterSpellbook,
  characters,
  characterTalents,
  clanMembers,
  clans,
  itemInstances,
  itemTemplates,
  mercenaryEquipment,
} from '../db/schema.js';
import type { ClientSession } from '../network/ClientSession.js';
import { ClanManager } from '../world/ClanManager.js';
import type {
  LiveItem,
  LiveMercenary,
  LivePlayer,
  MercenaryRole,
  PlayerClanInfo,
  PlayerMount,
  PlayerProfession,
  PlayerRelic,
} from '../world/Entities.js';
import { createLiveItemFromPrototype } from '../world/PlayerUtils.js';
import { type PlayerRace, RACES } from '../world/Races.js';
import type { ConnectionState, SessionRouter } from './ConnectionState.js';

type AccountRow = typeof accounts.$inferSelect;
type CharacterRow = typeof characters.$inferSelect;

export class CharacterSelectState implements ConnectionState {
  private chars: CharacterRow[] = [];

  constructor(
    private router: SessionRouter,
    private account: AccountRow,
  ) {}

  public async enter(session: ClientSession): Promise<void> {
    this.chars = await db.select().from(characters).where(eq(characters.accountId, this.account.id));
    session.sendLine('\r\n{Y--- Your Characters ---{x');
    this.chars.forEach((c, idx) => {
      session.sendLine(`  [{G${idx + 1}{x] ${c.name} (Level ${c.level})`);
    });
    session.sendLine('  [{CN{x] Create a new character');
    session.send('Select an option: ');
  }

  public async handleInput(session: ClientSession, input: string): Promise<void> {
    const choice = input.trim().toLowerCase();
    if (!choice) {
      session.send('Select an option: ');
      return;
    }
    if (choice === 'n') {
      this.router.setState(session, new CharacterCreateNameState(this.router, this.account));
      return;
    }

    const index = Number.parseInt(choice, 10) - 1;
    const selected = this.chars[index];
    if (!selected) {
      session.send('Invalid choice. Select a number or [N]: ');
      return;
    }

    await this.spawnPlayer(session, selected);
  }

  private async spawnPlayer(session: ClientSession, charRow: CharacterRow): Promise<void> {
    const [
      ownedRows,
      bestiaryRows,
      aliasRows,
      apprenticeRows,
      asMentorRows,
      talentRows,
      skillRows,
      evolvedRows,
      keyringRows,
      profRows,
      matRows,
      recipeRows,
      relicRows,
      mountRows,
      clanMembershipRows,
      spellbookRows,
      mercRows,
      factionRows,
    ] = await Promise.all([
      db
        .select({ instance: itemInstances, template: itemTemplates })
        .from(itemInstances)
        .leftJoin(itemTemplates, eq(itemInstances.templateId, itemTemplates.id))
        .where(eq(itemInstances.ownerCharacterId, charRow.id)),
      db.select().from(characterBestiary).where(eq(characterBestiary.characterId, charRow.id)),
      db.select().from(characterAliases).where(eq(characterAliases.characterId, charRow.id)),
      db
        .select()
        .from(characterMentorships)
        .where(eq(characterMentorships.apprenticeCharacterId, charRow.id)),
      db.select().from(characterMentorships).where(eq(characterMentorships.mentorCharacterId, charRow.id)),
      db.select().from(characterTalents).where(eq(characterTalents.characterId, charRow.id)),
      db.select().from(characterSkills).where(eq(characterSkills.characterId, charRow.id)),
      db.select().from(characterSkillEvolutions).where(eq(characterSkillEvolutions.characterId, charRow.id)),
      db.select().from(characterKeyring).where(eq(characterKeyring.characterId, charRow.id)),
      db.select().from(characterProfessions).where(eq(characterProfessions.characterId, charRow.id)),
      db.select().from(characterMaterials).where(eq(characterMaterials.characterId, charRow.id)),
      db.select().from(characterKnownRecipes).where(eq(characterKnownRecipes.characterId, charRow.id)),
      db.select().from(characterRelics).where(eq(characterRelics.characterId, charRow.id)),
      db.select().from(characterMounts).where(eq(characterMounts.characterId, charRow.id)),
      db
        .select({ member: clanMembers, clan: clans })
        .from(clanMembers)
        .innerJoin(clans, eq(clanMembers.clanId, clans.id))
        .where(eq(clanMembers.characterId, charRow.id)),
      db.select().from(characterSpellbook).where(eq(characterSpellbook.characterId, charRow.id)),
      db.select().from(characterMercenaries).where(eq(characterMercenaries.characterId, charRow.id)),
      db.select().from(characterFactions).where(eq(characterFactions.characterId, charRow.id)),
    ]);

    const inventory: LiveItem[] = [];
    const equipment: Record<string, LiveItem> = {};
    for (const { instance, template } of ownedRows) {
      let liveItem: LiveItem;
      if (!template) {
        const ov = (instance.overrides ?? {}) as Record<string, unknown>;
        const cleanProps = { ...ov };
        const keywords =
          typeof ov._dynKeywords === 'string'
            ? ov._dynKeywords
            : (instance.customName ?? 'dynamic item')
                .replace(/\{[a-zA-Z]/g, '')
                .toLowerCase()
                .replace(/[^a-z0-9\s]/g, '');
        const longDesc =
          typeof ov._dynLongDesc === 'string'
            ? ov._dynLongDesc
            : `${instance.customName ?? 'A custom item'} lies here.`;
        const itemType = typeof ov._dynItemType === 'string' ? ov._dynItemType : 'ARMOR';
        const wearSlot = typeof ov._dynWearSlot === 'string' ? ov._dynWearSlot : null;
        const setName = typeof ov._dynSetName === 'string' ? ov._dynSetName : null;

        delete cleanProps._dynKeywords;
        delete cleanProps._dynLongDesc;
        delete cleanProps._dynItemType;
        delete cleanProps._dynWearSlot;
        delete cleanProps._dynSetName;

        liveItem = {
          instanceId: instance.id,
          templateId: 0,
          keywords,
          shortDesc: instance.customName ?? 'A custom item',
          longDesc,
          itemType,
          wearSlot,
          setName,
          properties: cleanProps,
        };
      } else {
        liveItem = createLiveItemFromPrototype(
          template,
          instance.overrides,
          instance.customName,
          instance.id,
        );
      }

      if (instance.equippedSlot) {
        equipment[instance.equippedSlot] = liveItem;
      } else {
        inventory.push(liveItem);
      }
    }

    const bestiary = new Map<number, number>();
    for (const row of bestiaryRows) bestiary.set(row.mobTemplateId, row.killCount);

    const aliases = new Map<string, string>();
    for (const row of aliasRows) aliases.set(row.aliasName, row.expansion);

    const asApprentice = apprenticeRows[0];
    const mentorId = asApprentice?.status === 'ACTIVE' ? asApprentice.mentorCharacterId : null;
    const apprenticeIds = new Set<number>(
      asMentorRows.filter((r) => r.status === 'ACTIVE').map((r) => r.apprenticeCharacterId),
    );

    const talents = new Map<string, number>();
    for (const row of talentRows) talents.set(row.nodeKey, row.rank);

    const skillProficiency = new Map<string, number>();
    for (const row of skillRows) skillProficiency.set(row.skillName, row.proficiency);

    const evolvedSkills = new Set<string>(evolvedRows.map((r) => r.skillName));
    const keyring = new Set<number>(keyringRows.map((r) => r.keyTemplateId));

    const profRow = profRows[0];
    const profession: PlayerProfession | null = profRow
      ? {
          profession: profRow.profession as PlayerProfession['profession'],
          level: profRow.level,
          exp: profRow.exp,
        }
      : null;

    const materials = new Map<string, number>();
    for (const r of matRows) {
      if (r.quantity > 0) materials.set(r.materialKey, r.quantity);
    }

    const knownRecipes = new Set<string>(recipeRows.map((r) => r.recipeKey));

    const relicRow = relicRows[0];
    const relic: PlayerRelic | null = relicRow
      ? {
          weaponName: relicRow.weaponName,
          baseTemplateId: relicRow.baseTemplateId,
          level: relicRow.level,
          exp: relicRow.exp,
          perkPoints: relicRow.perkPoints,
          unlockedPerks: relicRow.unlockedPerks,
        }
      : null;

    const mounts = new Map<string, PlayerMount>();
    let activeMountKey: string | null = null;
    for (const m of mountRows) {
      mounts.set(m.mountKey, {
        mountKey: m.mountKey,
        customName: m.customName,
      });
      if (m.isMounted) activeMountKey = m.mountKey;
    }

    const membership = clanMembershipRows[0];
    const clan: PlayerClanInfo | null = membership
      ? {
          clanId: membership.clan.id,
          clanName: membership.clan.name,
          clanTag: membership.clan.tag,
          rank: membership.member.rank as PlayerClanInfo['rank'],
        }
      : null;

    const spellbookRow = spellbookRows[0];
    const spellbook = {
      scribedSpells: new Set<string>(spellbookRow?.scribedSpells ?? []),
      memorizedSpells: new Set<string>(spellbookRow?.memorizedSpells ?? []),
    };
    const mercenaries = new Map<MercenaryRole, LiveMercenary>();
    if (mercRows.length > 0) {
      const mercIds = mercRows.map((m) => m.id);
      const allMercGear = await db
        .select({ eqRow: mercenaryEquipment, template: itemTemplates })
        .from(mercenaryEquipment)
        .innerJoin(itemTemplates, eq(mercenaryEquipment.templateId, itemTemplates.id));

      for (const m of mercRows) {
        const role = m.role as MercenaryRole;
        const eqMap: Record<string, LiveItem> = {};
        for (const { eqRow, template } of allMercGear) {
          if (eqRow.mercenaryId !== m.id || !mercIds.includes(eqRow.mercenaryId)) continue;
          eqMap[eqRow.slot] = createLiveItemFromPrototype(
            template,
            eqRow.overrides,
            eqRow.customName,
            eqRow.id,
          );
        }
        mercenaries.set(role, {
          id: m.id,
          role,
          name: m.name,
          level: m.level,
          exp: m.exp,
          hp: m.hp,
          maxHp: m.maxHp,
          mana: m.mana,
          maxMana: m.maxMana,
          stats: m.stats,
          equipment: eqMap,
          isSummoned: m.isSummoned,
          isIncapacitated: m.isIncapacitated,
        });
      }
    }
    const reputations = new Map<string, number>();
    for (const f of factionRows) {
      reputations.set(f.factionKey, f.standing);
    }
    const player: LivePlayer = {
      characterId: charRow.id,
      accountId: this.account.id,
      role: this.account.role,
      session,
      name: charRow.name,
      level: charRow.level,
      exp: charRow.exp,
      gold: charRow.gold,
      bankGold: charRow.bankGold,
      hp: charRow.hp,
      maxHp: charRow.maxHp,
      mana: charRow.mana,
      maxMana: charRow.maxMana,
      moves: charRow.moves,
      maxMoves: charRow.maxMoves,
      stats: charRow.stats,
      roomId: charRow.roomId,
      flags: charRow.flags,
      inventory,
      equipment,
      waitTicks: 0,
      characterClass: charRow.characterClass,
      bestiary,
      aliases,
      mentorId,
      apprenticeIds,
      talentPoints: charRow.talentPoints,
      ascensionExp: charRow.ascensionExp,
      talents,
      keyring,
      trains: charRow.trains,
      practices: charRow.practices,
      skillProficiency,
      profession,
      materials,
      knownRecipes,
      paragon: {
        might: charRow.paragonMight,
        arcana: charRow.paragonArcana,
        fortune: charRow.paragonFortune,
      },
      evolvedSkills,
      relic,
      mounts,
      activeMountKey,
      clan,
      spellbook,
      mercenaries,
      reputation: reputations,
    };
    if (typeof player.flags['pref_color'] === 'boolean') {
      session.colorEnabled = player.flags['pref_color'];
    }
    session.characterId = player.characterId;
    session.isQuietMode = false;
    session.missedMessages = [];
    ClanManager.stripInvalidClanGear(player);
    await notifyUnreadMail(player);
    this.router.setState(session, new PlayingState(player));
    this.router.onEnterWorld(player);
  }
}

class CharacterCreateNameState implements ConnectionState {
  constructor(
    private router: SessionRouter,
    private account: AccountRow,
  ) {}

  public enter(session: ClientSession): void {
    session.send('Enter your new character name (3-16 letters): ');
  }

  public async handleInput(session: ClientSession, input: string): Promise<void> {
    const raw = input.trim();
    if (!/^[a-zA-Z]{3,16}$/.test(raw)) {
      session.sendLine('{RName must be 3-16 letters only.{x');
      session.send('Enter your new character name: ');
      return;
    }

    const formattedName = raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
    const [existing] = await db.select().from(characters).where(eq(characters.name, formattedName));
    if (existing) {
      session.sendLine('{RThat character name is already taken.{x');
      session.send('Choose another name: ');
      return;
    }

    await db.insert(characters).values({
      accountId: this.account.id,
      name: formattedName,
      stats: { str: 14, dex: 13, con: 14, int: 10, wis: 10 },
      roomId: 1,
    });

    session.sendLine(`{GCharacter ${formattedName} created!{x`);
    this.router.setState(session, new CharacterCreateRaceState(this.router, this.account, formattedName));
  }
}
class CharacterCreateRaceState implements ConnectionState {
  constructor(
    private router: SessionRouter,
    private account: typeof accounts.$inferSelect,
    private charName: string,
  ) {}

  public enter(session: ClientSession): void {
    session.sendLine(`\r\n{YChoose a Race for ${this.charName}:{x`);
    session.sendLine(`  {G[1]{x Human    - ${RACES.HUMAN.description}`);
    session.sendLine(`  {C[2]{x Elf      - ${RACES.ELF.description}`);
    session.sendLine(`  {Y[3]{x Dwarf    - ${RACES.DWARF.description}`);
    session.sendLine(`  {M[4]{x Halfling - ${RACES.HALFLING.description}`);
    session.send('Select race (1-4): ');
  }

  public handleInput(session: ClientSession, input: string): void {
    const map: Record<string, PlayerRace> = {
      '1': 'HUMAN',
      human: 'HUMAN',
      '2': 'ELF',
      elf: 'ELF',
      '3': 'DWARF',
      dwarf: 'DWARF',
      '4': 'HALFLING',
      halfling: 'HALFLING',
    };
    const chosen = map[input.trim().toLowerCase()];
    if (!chosen) {
      session.sendLine('{RInvalid race selection.{x');
      session.send('Select race (1-4): ');
      return;
    }

    this.router.setState(
      session,
      new CharacterCreateClassState(this.router, this.account, this.charName, chosen),
    );
  }
}

class CharacterCreateClassState implements ConnectionState {
  constructor(
    private router: SessionRouter,
    private account: AccountRow,
    private charName: string,
    private race: PlayerRace = 'HUMAN',
  ) {}

  public enter(session: ClientSession): void {
    session.sendLine('\r\n{YChoose your class:{x');
    session.sendLine('  [{GW{x] Warrior     - High HP and brutal melee strikes (Bash, Cleave)');
    session.sendLine(
      '  [{CM{x] Mage        - Devastating spontaneous arcane spells (Magic Missile, Fireball)',
    );
    session.sendLine('  [{YC{x] Cleric      - Divine healing and radiant smites (Heal, Smite)');
    session.sendLine('  [{MR{x] Rogue       - High dexterity and lethal openers (Backstab, Eviscerate)');
    session.sendLine('  [{YP{x] Paladin     - Holy plate crusader with smites, auras & Lay on Hands');
    session.sendLine('  [{MN{x] Necromancer - Dark life-siphoning caster with bone shields & plagues');
    session.sendLine('  [{GR{x] Ranger      - Wilderness marksman & dual-blade hunter with nature mending');
    session.sendLine(
      '  [{CK{x] Monk        - High-evasion martial artist with rapid chi combos & palm strikes',
    );
    session.sendLine(
      '  [{CZ{x] Wizard      - Master scholar who scribes & memorizes spells into a Spellbook',
    );
    session.sendLine(
      '  [{YS{x] Shaman      - Totemic storm & spirit caller blending lightning, earth & totems',
    );
    session.sendLine('  [{GD{x] Druid       - Nature shapeshifter wielding starfire, thorns & rejuvenation');
    session.send('Select class [W/M/C/R/P/N/Ra/K/Z/S/D or full name]: ');
  }

  public async handleInput(session: ClientSession, input: string): Promise<void> {
    const map: Record<string, CharacterClass> = {
      w: 'WARRIOR',
      warrior: 'WARRIOR',
      m: 'MAGE',
      mage: 'MAGE',
      c: 'CLERIC',
      cleric: 'CLERIC',
      r: 'ROGUE',
      rogue: 'ROGUE',
      p: 'PALADIN',
      paladin: 'PALADIN',
      n: 'NECROMANCER',
      necromancer: 'NECROMANCER',
      ra: 'RANGER',
      ranger: 'RANGER',
      k: 'MONK',
      monk: 'MONK',
      z: 'WIZARD',
      wizard: 'WIZARD',
      s: 'SHAMAN',
      shaman: 'SHAMAN',
      d: 'DRUID',
      druid: 'DRUID',
    };
    const chosen = map[input.trim().toLowerCase()];
    if (!chosen) {
      session.send(
        'Invalid choice. Enter class name (Warrior, Mage, Cleric, Rogue, Paladin, Necromancer, Ranger, Monk, Wizard, Shaman, Druid): ',
      );
      return;
    }

    const cfg = CLASS_CONFIG[chosen];
    await db.insert(characters).values({
      accountId: this.account.id,
      name: this.charName,
      characterClass: chosen,
      hp: cfg.baseHp,
      maxHp: cfg.baseHp,
      mana: cfg.baseMana,
      maxMana: cfg.baseMana,
      stats: cfg.stats,
      roomId: 1,
      flags: { race: this.race },
    });

    session.sendLine(`{G${this.charName} the ${RACES[this.race].name} ${cfg.label} has been created!{x`);
    this.router.setState(session, new CharacterSelectState(this.router, this.account));
  }
}

export class PlayingState implements ConnectionState {
  constructor(public readonly player: LivePlayer) {}

  public enter(session: ClientSession): void {
    session.isQuietMode = false;
    session.sendLine('{G[Returned to game]{x');

    if (session.missedMessages.length > 0) {
      session.sendLine(
        `{Y[Buffered] You received ${session.missedMessages.length} message(s) while busy. Type 'missed' to read and clear them.{x`,
      );
    }
  }
  public handleInput(_session: ClientSession, _input: string): void {
    // Active gameplay commands are drained from session.commandQueue by the Pulse Loop
  }
}
