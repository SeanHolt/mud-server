import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { mobTemplates, itemTemplates } from "../db/schema.js";
import { ClientSession } from "../network/ClientSession.js";
import { ConnectionState, SessionRouter } from "./ConnectionState.js";
import { PlayingState } from "./CharacterStates.js";
import { LivePlayer } from "../world/Entities.js";
import { MobTemplate, ItemTemplate } from "../world/World.js";

export class MobEditState implements ConnectionState {
  constructor(private router: SessionRouter, private player: LivePlayer, private mob: MobTemplate) {}

  public enter(session: ClientSession): void {
    const shopItems = this.mob.aiFlags.filter((f) => f.startsWith('SHOP_')).map((f) => f.slice(5));
    const weaknesses = this.mob.aiFlags.filter((f) => f.startsWith('WEAK_')).map((f) => f.slice(5));
    const resistances = this.mob.aiFlags.filter((f) => f.startsWith('RES_')).map((f) => f.slice(4));
    const behaviorFlags = this.mob.aiFlags.filter(
      (f) => !f.startsWith('SHOP_') && !f.startsWith('WEAK_') && !f.startsWith('RES_')
    );

    session.sendLine(`\r\n{Y=== OLC Mob Editor [Mob #${this.mob.id}] ==={x`);
    session.sendLine(`  Keywords: ${this.mob.keywords} | Short: ${this.mob.shortDesc}`);
    session.sendLine(`  Level: ${this.mob.level} | HP: ${this.mob.maxHp} | Dice: ${this.mob.damageDice} | SpawnRoom: ${this.mob.spawnRoomId ?? 'none'}`);
    session.sendLine(`  Rewards: ${this.mob.expReward} XP, ${this.mob.goldReward} Gold`);
    session.sendLine(`  AI Flags: [${behaviorFlags.join(', ')}]`);
    session.sendLine(`  Weak: [${weaknesses.join(', ')}] | Res: [${resistances.join(', ')}]`);
    if (this.mob.aiFlags.includes('SHOPKEEPER')) {
      session.sendLine(`  Shop Stock IDs: [${shopItems.join(', ')}]`);
    }
    session.sendLine(`{CCommands: keywords | short | long | level | hp | dice | exp | gold | spawn | flag <NAME>{x`);
    session.sendLine(`{C         weak <FIRE|ICE|LIGHTNING|HOLY|SHADOW|PHYSICAL> | res <ELEMENT> | shop <add|del> <itemId> | done{x`);
    session.send('[medit]> ');
  }

  public async handleInput(session: ClientSession, input: string): Promise<void> {
    const [cmd, ...rest] = input.trim().split(/\s+/);
    const arg = rest.join(' ');

    if (!cmd || cmd === 'show') return this.enter(session);
    if (cmd === 'done') return this.router.setState(session, new PlayingState(this.player));

    if (cmd === 'keywords' && arg) this.mob.keywords = arg;
    else if (cmd === 'short' && arg) this.mob.shortDesc = arg;
    else if (cmd === 'long' && arg) this.mob.longDesc = arg;
    else if (cmd === 'level' && arg) this.mob.level = Number.parseInt(arg, 10);
    else if (cmd === 'hp' && arg) this.mob.maxHp = Number.parseInt(arg, 10);
    else if (cmd === 'dice' && arg) this.mob.damageDice = arg;
    else if (cmd === 'exp' && arg) this.mob.expReward = Math.max(0, Number.parseInt(arg, 10));
    else if (cmd === 'gold' && arg) this.mob.goldReward = Math.max(0, Number.parseInt(arg, 10));
    else if (cmd === 'spawn' && arg) this.mob.spawnRoomId = Number.parseInt(arg, 10);
    else if (cmd === 'flag' && arg) {
      const upper = arg.toUpperCase();
      this.mob.aiFlags = this.mob.aiFlags.includes(upper)
        ? this.mob.aiFlags.filter((f) => f !== upper)
        : [...this.mob.aiFlags, upper];
    } else if (cmd === 'weak' && arg) {
      const tag = `WEAK_${arg.toUpperCase()}`;
      this.mob.aiFlags = this.mob.aiFlags.includes(tag)
        ? this.mob.aiFlags.filter((f) => f !== tag)
        : [...this.mob.aiFlags, tag];
    } else if (cmd === 'res' && arg) {
      const tag = `RES_${arg.toUpperCase()}`;
      this.mob.aiFlags = this.mob.aiFlags.includes(tag)
        ? this.mob.aiFlags.filter((f) => f !== tag)
        : [...this.mob.aiFlags, tag];
    } else if (cmd === 'shop' && rest.length >= 2) {
      const action = rest[0].toLowerCase();
      const itemId = Number.parseInt(rest[1], 10);
      const tag = `SHOP_${itemId}`;
      if (action === 'add' && !Number.isNaN(itemId)) {
        if (!this.mob.aiFlags.includes('SHOPKEEPER')) this.mob.aiFlags.push('SHOPKEEPER');
        if (!this.mob.aiFlags.includes(tag)) this.mob.aiFlags.push(tag);
      } else if (action === 'del') {
        this.mob.aiFlags = this.mob.aiFlags.filter((f) => f !== tag);
      }
    } else {
      session.sendLine('{RUnknown medit command.{x');
      session.send('[medit]> ');
      return;
    }

    await db.update(mobTemplates).set(this.mob).where(eq(mobTemplates.id, this.mob.id));
    this.router.world.mobPrototypes.set(this.mob.id, this.mob);
    session.sendLine('{GSaved mob prototype.{x');
    this.enter(session);
  }
}

const VALID_ITEM_TYPES = [
  "WEAPON",
  "ARMOR",
  "CONSUMABLE",
  "CONTAINER",
  "KEY",
  "MISC",
] as const;

export class ItemEditState implements ConnectionState {
  constructor(
    private router: SessionRouter,
    private player: LivePlayer,
    private item: ItemTemplate,
  ) {}

  public enter(session: ClientSession): void {
    session.sendLine(`\r\n{Y=== OLC Item Editor [Item #${this.item.id}] ==={x`);
    session.sendLine(
      `  Keywords: ${this.item.keywords} | Short: ${this.item.shortDesc}`,
    );
    session.sendLine(`  Long:     ${this.item.longDesc}`);
    session.sendLine(
      `  Type:     ${this.item.itemType} | Slot: ${this.item.wearSlot ?? "NONE"}`,
    );
    session.sendLine(`  Props:    ${JSON.stringify(this.item.properties)}`);
    session.sendLine(
      `{CCommands: keywords | short | long | type <WEAPON|ARMOR|CONSUMABLE|CONTAINER|KEY|MISC>{x`,
    );
    session.sendLine(
      `{C         slot <LIGHT|HEAD|NECK|BODY|BACK|WAIST|ARMS|HANDS|WRIST|FINGER|LEGS|FEET|WIELD|SHIELD|NONE>{x`,
    );
    session.sendLine(
      `{C         dice <1d6+1> | ac <n> | value <gold> | heal <hp> | mana <mp> | capacity <n> | keyid <id>{x`,
    );
    session.sendLine(
      `{C         hitroll | damroll | str | dex | con | int | wis | maxhp | maxmana <n>{x`,
    );
    session.sendLine(
      `{C         affect <FLAG> | wearspell <spell|none> | proc <spell|none> [chance] | prop <k> <v|none> | done{x`,
    );
    session.send("[oedit]> ");
  }

  public async handleInput(
    session: ClientSession,
    input: string,
  ): Promise<void> {
    const [cmd, ...rest] = input.trim().split(/\s+/);
    const arg = rest.join(" ");

    if (!cmd || cmd === "show") return this.enter(session);
    if (cmd === "done")
      return this.router.setState(session, new PlayingState(this.player));

    if (cmd === "keywords" && arg) this.item.keywords = arg;
    else if (cmd === "short" && arg) this.item.shortDesc = arg;
    else if (cmd === "long" && arg) this.item.longDesc = arg;
    else if (cmd === "type" && arg) {
      const upper = arg.toUpperCase() as (typeof VALID_ITEM_TYPES)[number];
      if (!VALID_ITEM_TYPES.includes(upper)) {
        session.sendLine(`{RValid types: ${VALID_ITEM_TYPES.join(", ")}{x`);
        session.send("[oedit]> ");
        return;
      }
      this.item.itemType = upper;
    } else if (cmd === "slot" && arg) {
      this.item.wearSlot =
        arg.toUpperCase() === "NONE" ? null : arg.toUpperCase();
    } else if (cmd === "dice" && arg) {
      this.item.properties = { ...this.item.properties, damageDice: arg };
    } else if (cmd === "ac" && arg) {
      this.item.properties = {
        ...this.item.properties,
        ac: Number.parseInt(arg, 10),
      };
    } else if (cmd === "value" && arg) {
      this.item.properties = {
        ...this.item.properties,
        value: Number.parseInt(arg, 10),
      };
    } else if (cmd === "heal" && arg) {
      this.item.properties = {
        ...this.item.properties,
        healHp: Number.parseInt(arg, 10),
      };
    } else if (cmd === "mana" && arg) {
      this.item.properties = {
        ...this.item.properties,
        healMana: Number.parseInt(arg, 10),
      };
    } else if (cmd === "capacity" && arg) {
      this.item.properties = {
        ...this.item.properties,
        capacity: Math.max(1, Number.parseInt(arg, 10)),
      };
    } else if (cmd === "keyid" && arg) {
      this.item.properties = {
        ...this.item.properties,
        keyId: Number.parseInt(arg, 10),
      };
    } else if (
      [
        "hitroll",
        "damroll",
        "str",
        "dex",
        "con",
        "int",
        "wis",
        "maxhp",
        "maxmana",
      ].includes(cmd) &&
      arg
    ) {
      const keyMap: Record<string, string> = {
        maxhp: "maxHp",
        maxmana: "maxMana",
      };
      const propKey = keyMap[cmd] ?? cmd;
      this.item.properties = {
        ...this.item.properties,
        [propKey]: Number.parseInt(arg, 10),
      };
    } else if (cmd === "affect" && arg) {
      const upper = arg.toUpperCase();
      const current = Array.isArray(this.item.properties.wearAffects)
        ? (this.item.properties.wearAffects as string[])
        : [];
      const next = current.includes(upper)
        ? current.filter((a) => a !== upper)
        : [...current, upper];
      this.item.properties = { ...this.item.properties, wearAffects: next };
    } else if (cmd === "wearspell" && arg) {
      const nextProps = { ...this.item.properties };
      if (arg.toLowerCase() === "none") delete nextProps.wearSpell;
      else nextProps.wearSpell = arg.toLowerCase();
      this.item.properties = nextProps;
    } else if (cmd === "proc" && rest.length >= 1) {
      const nextProps = { ...this.item.properties };
      if (rest[0].toLowerCase() === "none") {
        delete nextProps.procSpell;
        delete nextProps.procChance;
      } else {
        const lastToken = rest[rest.length - 1];
        const parsedChance = Number.parseInt(lastToken, 10);
        const hasChance = !Number.isNaN(parsedChance) && rest.length >= 2;
        const rawSpell = (
          hasChance ? rest.slice(0, -1).join(" ") : rest.join(" ")
        )
          .replace(/^'|'$/g, "")
          .toLowerCase();
        const clamped = Math.min(
          75,
          Math.max(1, hasChance ? parsedChance : 15),
        );
        nextProps.procSpell = rawSpell;
        nextProps.procChance = clamped;
      }
      this.item.properties = nextProps;
    } else if (cmd === "prop" && rest.length >= 2) {
      const key = rest[0];
      const rawVal = rest.slice(1).join(" ");
      const nextProps = { ...this.item.properties };

      if (rawVal.toLowerCase() === "none") {
        delete nextProps[key];
      } else if (rawVal === "true" || rawVal === "false") {
        nextProps[key] = rawVal === "true";
      } else if (!Number.isNaN(Number(rawVal))) {
        nextProps[key] = Number(rawVal);
      } else {
        nextProps[key] = rawVal;
      }
      this.item.properties = nextProps;
    } else {
      session.sendLine("{RUnknown oedit command.{x");
      session.send("[oedit]> ");
      return;
    }

    await db
      .update(itemTemplates)
      .set(this.item)
      .where(eq(itemTemplates.id, this.item.id));
    this.router.world.itemPrototypes.set(this.item.id, this.item);
    session.sendLine("{GSaved item prototype.{x");
    this.enter(session);
  }
}
