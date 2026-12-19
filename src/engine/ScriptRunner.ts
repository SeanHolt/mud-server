import { randomUUID } from "node:crypto";
import {
  getQuickJS,
  type QuickJSContext,
  type QuickJSWASMModule,
} from "quickjs-emscripten";
import { AffectManager } from "../combat/Affects.js";
import type { LiveItem, LiveMob, LivePlayer } from "../world/Entities.js";
import { ItemStats } from "../world/ItemStats.js";
import {
  createLiveItemFromPrototype,
  movePlayerToRoom,
} from "../world/PlayerUtils.js";
import type { Room } from "../world/Room.js";
import type { ScriptRecord, World } from "../world/World.js";
import { FeatureFlags } from "./FeatureFlags.js";

export type ScriptTriggerType =
  | "ON_ENTER"
  | "ON_SAY"
  | "ON_FIGHT_TICK"
  | "ON_DEATH"
  | "ON_USE"
  | "ON_RANDOM"
  | "ON_HOUR"
  | "ON_COMMAND"
  | "ON_GIVE"
  | "ON_DROP";

export interface ScriptExecutionContext {
  world: World;
  room: Room;
  player?: LivePlayer;
  mob?: LiveMob;
  item?: LiveItem;
  speech?: string;
  commandVerb?: string;
  commandArgs?: string;
  givenGold?: number;
  hour?: number;
  commandHandled?: boolean;
}

const SCRIPT_TIMEOUT_MS = 15;
const SCRIPT_MEMORY_LIMIT_BYTES = 2 * 1024 * 1024; // 2 MB cap per script run

interface ScheduledScriptTimer {
  executeAt: number;
  code: string;
  execCtx: ScriptExecutionContext;
}

export class ScriptRunner {
  private static qjsModule?: QuickJSWASMModule;
  private static scopedVars = new Map<string, string | number | boolean>();
  private static globalVars = new Map<string, string | number | boolean>();
  private static delayedTimers: ScheduledScriptTimer[] = [];

  private static async getModule(): Promise<QuickJSWASMModule> {
    if (!this.qjsModule) {
      this.qjsModule = await getQuickJS();
    }
    return this.qjsModule;
  }

  public static async processDelayedTimers(): Promise<void> {
    if (this.delayedTimers.length === 0) return;
    const now = Date.now();
    const due: ScheduledScriptTimer[] = [];
    this.delayedTimers = this.delayedTimers.filter((t) => {
      if (t.executeAt <= now) {
        due.push(t);
        return false;
      }
      return true;
    });

    for (const timer of due) {
      await this.runScript(
        {
          id: 0,
          name: "Delayed Script Callback",
          trigger: "ON_RANDOM",
          targetType: "ROOM",
          targetTemplateId: timer.execCtx.room.id,
          condition: null,
          code: timer.code,
          isActive: true,
        },
        timer.execCtx,
      );
    }
  }

  public static async trigger(
    triggerType: ScriptTriggerType,
    targetType: "ROOM" | "MOB" | "ITEM",
    targetTemplateId: number,
    execCtx: ScriptExecutionContext,
  ): Promise<boolean> {
    if (!FeatureFlags.isEnabled("SCRIPTS")) return false;
    const matching = execCtx.world.activeScripts.filter(
      (s) =>
        s.isActive &&
        s.trigger === triggerType &&
        s.targetType === targetType &&
        s.targetTemplateId === targetTemplateId,
    );

    let firedAny = false;
    for (const script of matching) {
      if (script.condition) {
        const cond = script.condition.trim().toLowerCase();
        if (triggerType === "ON_SAY") {
          if (!(execCtx.speech ?? "").toLowerCase().includes(cond)) continue;
        } else if (triggerType === "ON_COMMAND") {
          const verb = (execCtx.commandVerb ?? "").toLowerCase();
          const full = `${verb} ${execCtx.commandArgs ?? ""}`
            .trim()
            .toLowerCase();
          if (verb !== cond && !full.startsWith(cond)) continue;
        } else if (triggerType === "ON_RANDOM") {
          const pct = Number.parseInt(cond, 10);
          if (!Number.isNaN(pct) && Math.random() * 100 >= pct) continue;
        } else if (triggerType === "ON_HOUR") {
          const targetHr = Number.parseInt(cond, 10);
          if (!Number.isNaN(targetHr) && execCtx.hour !== targetHr) continue;
        } else if (triggerType === "ON_GIVE") {
          const targetId = Number.parseInt(cond, 10);
          if (!Number.isNaN(targetId) && execCtx.item?.templateId !== targetId)
            continue;
        }
      }
      await this.runScript(script, execCtx);
      if (triggerType !== "ON_COMMAND" || execCtx.commandHandled) {
        firedAny = true;
      }
    }
    return firedAny;
  }

  public static async triggerRoomAndContentsCommand(
    player: LivePlayer,
    room: Room,
    commandVerb: string,
    commandArgs: string,
    world: World,
  ): Promise<boolean> {
    if (!FeatureFlags.isEnabled("SCRIPTS")) return false;
    const baseCtx: ScriptExecutionContext = {
      world,
      room,
      player,
      commandVerb,
      commandArgs,
    };

    if (await this.trigger('ON_COMMAND', 'ROOM', room.id, baseCtx)) return true;

    for (const mob of room.mobs.values()) {
      baseCtx.mob = mob;
      baseCtx.item = undefined;
      if (await this.trigger('ON_COMMAND', 'MOB', mob.templateId, baseCtx)) return true;
    }

    for (const item of [...room.items, ...player.inventory, ...Object.values(player.equipment)]) {
      if (!item) continue;
      baseCtx.mob = undefined;
      baseCtx.item = item;
      if (await this.trigger('ON_COMMAND', 'ITEM', item.templateId, baseCtx)) return true;
    }

    return false;
  }
  public static async runScript(
    script: ScriptRecord,
    execCtx: ScriptExecutionContext,
  ): Promise<void> {
    const qjs = await this.getModule();
    const runtime = qjs.newRuntime();
    runtime.setMemoryLimit(SCRIPT_MEMORY_LIMIT_BYTES);

    const deadline = Date.now() + SCRIPT_TIMEOUT_MS;
    runtime.setInterruptHandler(() => Date.now() > deadline);

    const vm = runtime.newContext();

    try {
      this.bindMiddleware(vm, execCtx);

      // Wrap builder code inside an IIFE so `return` statements work cleanly
      const wrappedCode = `(function() {\n${script.code}\n})();`;
      const result = vm.evalCode(wrappedCode, `script_${script.id}.js`);

      if (result.error) {
        const errDump = vm.dump(result.error);
        result.error.dispose();
        console.error(
          `[ScriptRunner] Error in Script #${script.id} (${script.name}):`,
          errDump,
        );
      } else {
        result.value.dispose();
      }
    } catch (err) {
      console.error(
        `[ScriptRunner] Fatal exception in Script #${script.id}:`,
        err,
      );
    } finally {
      vm.dispose();
      runtime.dispose();
    }
  }

  private static bindMiddleware(
    vm: QuickJSContext,
    execCtx: ScriptExecutionContext,
  ): void {
    const { world, room, player, mob, item, speech } = execCtx;
    const ctxHandle = vm.newObject();

    // 1. Read-only metadata properties on `ctx`
    vm.setProp(ctxHandle, "roomId", vm.newNumber(room.id));
    vm.setProp(ctxHandle, "zoneId", vm.newNumber(room.zoneId));
    vm.setProp(ctxHandle, "playerName", vm.newString(player?.name ?? ""));
    vm.setProp(
      ctxHandle,
      "playerClass",
      vm.newString(player?.characterClass ?? ""),
    );
    vm.setProp(ctxHandle, "playerLevel", vm.newNumber(player?.level ?? 0));
    vm.setProp(ctxHandle, "playerHp", vm.newNumber(player?.hp ?? 0));
    vm.setProp(
      ctxHandle,
      "playerMaxHp",
      vm.newNumber(player ? ItemStats.getEffectiveMaxHp(player) : 0),
    );
    vm.setProp(ctxHandle, "playerMana", vm.newNumber(player?.mana ?? 0));
    vm.setProp(
      ctxHandle,
      "playerMaxMana",
      vm.newNumber(player ? ItemStats.getEffectiveMaxMana(player) : 0),
    );
    vm.setProp(ctxHandle, "playerGold", vm.newNumber(player?.gold ?? 0));
    vm.setProp(ctxHandle, "mobName", vm.newString(mob?.shortDesc ?? ""));
    vm.setProp(ctxHandle, "mobLevel", vm.newNumber(mob?.level ?? 0));
    vm.setProp(ctxHandle, "mobHp", vm.newNumber(mob?.hp ?? 0));
    vm.setProp(ctxHandle, "mobMaxHp", vm.newNumber(mob?.maxHp ?? 0));
    vm.setProp(ctxHandle, "itemName", vm.newString(item?.shortDesc ?? ""));
    vm.setProp(
      ctxHandle,
      "itemTemplateId",
      vm.newNumber(item?.templateId ?? 0),
    );
    vm.setProp(ctxHandle, "speech", vm.newString(speech ?? ""));
    vm.setProp(
      ctxHandle,
      "commandVerb",
      vm.newString(execCtx.commandVerb ?? ""),
    );
    vm.setProp(
      ctxHandle,
      "commandArgs",
      vm.newString(execCtx.commandArgs ?? ""),
    );
    vm.setProp(ctxHandle, "givenGold", vm.newNumber(execCtx.givenGold ?? 0));
    vm.setProp(ctxHandle, "hour", vm.newNumber(execCtx.hour ?? 0));

    // 2. Messaging helpers
    const sayFn = vm.newFunction("say", (msgHandle) => {
      const text = vm.getString(msgHandle);
      const speaker = mob ? mob.shortDesc : "A disembodied voice";
      room.broadcast(`\r\n{C${speaker} says, '${text}'{x`);
    });
    vm.setProp(ctxHandle, "say", sayFn);
    sayFn.dispose();

    const echoFn = vm.newFunction("echo", (msgHandle) => {
      const text = vm.getString(msgHandle);
      room.broadcast(`\r\n${text}`);
    });
    vm.setProp(ctxHandle, "echo", echoFn);
    echoFn.dispose();

    const sendToPlayerFn = vm.newFunction("sendToPlayer", (msgHandle) => {
      if (!player) return;
      player.session.sendLine(vm.getString(msgHandle));
    });
    vm.setProp(ctxHandle, "sendToPlayer", sendToPlayerFn);
    sendToPlayerFn.dispose();

    // 3. Combat & Vital helpers
    const damagePlayerFn = vm.newFunction("damagePlayer", (amtHandle) => {
      if (!player) return;
      const dmg = Math.max(1, Math.floor(vm.getNumber(amtHandle)));
      player.hp = Math.max(1, player.hp - dmg);
      player.session.sendLine(`{RYou take ${dmg} damage!{x`);
    });
    vm.setProp(ctxHandle, "damagePlayer", damagePlayerFn);
    damagePlayerFn.dispose();

    const healPlayerFn = vm.newFunction("healPlayer", (amtHandle) => {
      if (!player) return;
      const heal = Math.max(1, Math.floor(vm.getNumber(amtHandle)));
      player.hp = Math.min(
        ItemStats.getEffectiveMaxHp(player),
        player.hp + heal,
      );
      player.session.sendLine(`{GYou are healed for ${heal} HP!{x`);
    });
    vm.setProp(ctxHandle, "healPlayer", healPlayerFn);
    healPlayerFn.dispose();

    // 4. Items, Gold & Spawning helpers
    const giveGoldFn = vm.newFunction("giveGold", (amtHandle) => {
      if (!player) return;
      const gold = Math.floor(vm.getNumber(amtHandle));
      player.gold = Math.max(0, player.gold + gold);
      player.session.sendLine(
        gold >= 0
          ? `{YYou receive ${gold} gold.{x`
          : `{YYou lose ${Math.abs(gold)} gold.{x`,
      );
    });
    vm.setProp(ctxHandle, "giveGold", giveGoldFn);
    giveGoldFn.dispose();

    const giveItemFn = vm.newFunction("giveItem", (idHandle) => {
      if (!player) return;
      const proto = world.itemPrototypes.get(
        Math.floor(vm.getNumber(idHandle)),
      );
      if (!proto) return;
      player.inventory.push({
        templateId: proto.id,
        keywords: proto.keywords,
        shortDesc: proto.shortDesc,
        longDesc: proto.longDesc,
        itemType: proto.itemType,
        wearSlot: proto.wearSlot,
        properties: { ...proto.properties },
      });
      player.session.sendLine(`{GYou receive ${proto.shortDesc}!{x`);
    });
    vm.setProp(ctxHandle, "giveItem", giveItemFn);
    giveItemFn.dispose();

    const spawnMobFn = vm.newFunction("spawnMob", (idHandle) => {
      const proto = world.mobPrototypes.get(Math.floor(vm.getNumber(idHandle)));
      if (!proto) return;
      const instanceId = randomUUID();
      room.mobs.set(instanceId, {
        instanceId,
        templateId: proto.id,
        keywords: proto.keywords,
        shortDesc: proto.shortDesc,
        longDesc: proto.longDesc,
        level: proto.level,
        hp: proto.maxHp,
        maxHp: proto.maxHp,
        damageDice: proto.damageDice,
        expReward: proto.expReward,
        goldReward: proto.goldReward,
        aiFlags: [...proto.aiFlags],
        roomId: room.id,
      });
      room.broadcast(`\r\n{R${proto.shortDesc} suddenly appears!{x`);
    });
    vm.setProp(ctxHandle, "spawnMob", spawnMobFn);
    spawnMobFn.dispose();

    // 5. Persistent Player Flag helpers
    const getFlagFn = vm.newFunction("getFlag", (keyHandle) => {
      if (!player) return vm.undefined;
      const val = player.flags[vm.getString(keyHandle)];
      if (typeof val === "number") return vm.newNumber(val);
      if (typeof val === "boolean") return val ? vm.true : vm.false;
      if (typeof val === "string") return vm.newString(val);
      return vm.undefined;
    });
    vm.setProp(ctxHandle, "getFlag", getFlagFn);
    getFlagFn.dispose();

    const setFlagFn = vm.newFunction("setFlag", (keyHandle, valHandle) => {
      if (!player) return;
      const key = vm.getString(keyHandle);
      const raw = vm.dump(valHandle);
      if (raw === null || raw === undefined) {
        delete player.flags[key];
      } else if (
        typeof raw === "string" ||
        typeof raw === "number" ||
        typeof raw === "boolean"
      ) {
        player.flags[key] = raw;
      }
    });
    vm.setProp(ctxHandle, "setFlag", setFlagFn);
    setFlagFn.dispose();

    // 6. Extended World, Door, Affect & Inventory helpers
    const hasItemFn = vm.newFunction("hasItem", (idHandle) => {
      if (!player) return vm.false;
      const tid = Math.floor(vm.getNumber(idHandle));
      const inInv = player.inventory.some((i) => i.templateId === tid);
      const inEq = Object.values(player.equipment).some(
        (i) => i && i.templateId === tid,
      );
      return inInv || inEq ? vm.true : vm.false;
    });
    vm.setProp(ctxHandle, "hasItem", hasItemFn);
    hasItemFn.dispose();

    const takeItemFn = vm.newFunction("takeItem", (idHandle) => {
      if (!player) return vm.false;
      const tid = Math.floor(vm.getNumber(idHandle));
      const idx = player.inventory.findIndex((i) => i.templateId === tid);
      if (idx === -1) return vm.false;
      player.inventory.splice(idx, 1);
      return vm.true;
    });
    vm.setProp(ctxHandle, "takeItem", takeItemFn);
    takeItemFn.dispose();

    const teleportFn = vm.newFunction("teleportPlayer", (roomHandle) => {
      if (!player) return;
      const destId = Math.floor(vm.getNumber(roomHandle));
      const destRoom = world.rooms.get(destId);
      if (!destRoom) return;
      movePlayerToRoom(player, destRoom, world, {
        departMsg: `${player.name} vanishes in a swirl of arcane light!`,
        arriveMsg: `${player.name} appears in a flash of arcane light!`,
      });
    });
    vm.setProp(ctxHandle, "teleportPlayer", teleportFn);
    teleportFn.dispose();

    const unlockExitFn = vm.newFunction("unlockExit", (dirHandle) => {
      const dir = vm.getString(dirHandle).toLowerCase();
      const ex = room.exits[dir];
      if (!ex?.doorFlags) return;
      ex.doorFlags = ex.doorFlags.filter(
        (f) => f !== "CLOSED" && f !== "LOCKED",
      );
      room.broadcast(
        `\r\n{YWith a heavy mechanical click, the ${dir} passage unlocks and swings open!{x`,
      );
    });
    vm.setProp(ctxHandle, "unlockExit", unlockExitFn);
    unlockExitFn.dispose();

    const applyAffectFn = vm.newFunction(
      "applyAffect",
      (nameHandle, secondsHandle) => {
        if (!player) return;
        const affName = vm.getString(nameHandle).toUpperCase();
        const durationSeconds = Math.max(
          5,
          Math.floor(vm.getNumber(secondsHandle) || 60),
        );
        AffectManager.applyToPlayer(player, {
          label: affName,
          durationSeconds,
          type: "BLESS",
          isDebuff: false,
        });
        player.session.sendLine(
          `{CYou feel the surge of ${affName} (${durationSeconds}s)!{x`,
        );
      },
    );
    vm.setProp(ctxHandle, "applyAffect", applyAffectFn);
    applyAffectFn.dispose();

    const awardExpFn = vm.newFunction("awardExp", (xpHandle) => {
      if (!player) return;
      const xp = Math.max(1, Math.floor(vm.getNumber(xpHandle)));
      player.exp += xp;
      player.session.sendLine(`{YYou gain ${xp} bonus experience!{x`);
    });
    vm.setProp(ctxHandle, "awardExp", awardExpFn);
    awardExpFn.dispose();

    const announceFn = vm.newFunction("worldAnnounce", (msgHandle) => {
      const msg = vm.getString(msgHandle);
      for (const p of world.players.values()) {
        p.session.sendLine(`\r\n{M[Realm Event] ${msg}{x`);
      }
    });
    vm.setProp(ctxHandle, "worldAnnounce", announceFn);
    announceFn.dispose();
    const handledFn = vm.newFunction("handled", () => {
      execCtx.commandHandled = true;
    });
    vm.setProp(ctxHandle, "handled", handledFn);
    handledFn.dispose();

    // 7. DGScripts Scoped Room/Mob Vars, Global Server Vars, Floor Item Spawning & Delayed Callbacks
    const scopePrefix = mob ? `mob:${mob.instanceId}` : `room:${room.id}`;

    const getVarFn = vm.newFunction("getVar", (keyHandle) => {
      const val = this.scopedVars.get(
        `${scopePrefix}:${vm.getString(keyHandle)}`,
      );
      if (typeof val === "number") return vm.newNumber(val);
      if (typeof val === "boolean") return val ? vm.true : vm.false;
      if (typeof val === "string") return vm.newString(val);
      return vm.undefined;
    });
    vm.setProp(ctxHandle, "getVar", getVarFn);
    getVarFn.dispose();

    const setVarFn = vm.newFunction("setVar", (keyHandle, valHandle) => {
      const fullKey = `${scopePrefix}:${vm.getString(keyHandle)}`;
      const raw = vm.dump(valHandle);
      if (raw === null || raw === undefined) {
        this.scopedVars.delete(fullKey);
      } else if (
        typeof raw === "string" ||
        typeof raw === "number" ||
        typeof raw === "boolean"
      ) {
        this.scopedVars.set(fullKey, raw);
      }
    });
    vm.setProp(ctxHandle, "setVar", setVarFn);
    setVarFn.dispose();

    const getGlobalVarFn = vm.newFunction("getGlobalVar", (keyHandle) => {
      const val = this.globalVars.get(vm.getString(keyHandle));
      if (typeof val === "number") return vm.newNumber(val);
      if (typeof val === "boolean") return val ? vm.true : vm.false;
      if (typeof val === "string") return vm.newString(val);
      return vm.undefined;
    });
    vm.setProp(ctxHandle, "getGlobalVar", getGlobalVarFn);
    getGlobalVarFn.dispose();

    const setGlobalVarFn = vm.newFunction(
      "setGlobalVar",
      (keyHandle, valHandle) => {
        const key = vm.getString(keyHandle);
        const raw = vm.dump(valHandle);
        if (raw === null || raw === undefined) {
          this.globalVars.delete(key);
        } else if (
          typeof raw === "string" ||
          typeof raw === "number" ||
          typeof raw === "boolean"
        ) {
          this.globalVars.set(key, raw);
        }
      },
    );
    vm.setProp(ctxHandle, "setGlobalVar", setGlobalVarFn);
    setGlobalVarFn.dispose();

    const spawnItemFn = vm.newFunction("spawnItem", (idHandle) => {
      const proto = world.itemPrototypes.get(
        Math.floor(vm.getNumber(idHandle)),
      );
      if (!proto) return;
      const spawned = createLiveItemFromPrototype(proto);
      room.items.push(spawned);
      room.broadcast(`\r\n{Y${proto.shortDesc} materializes on the ground!{x`);
    });
    vm.setProp(ctxHandle, "spawnItem", spawnItemFn);
    spawnItemFn.dispose();

    const delayFn = vm.newFunction("delay", (msHandle, codeHandle) => {
      const delayMs = Math.max(
        250,
        Math.min(60_000, Math.floor(vm.getNumber(msHandle))),
      );
      const code = vm.getString(codeHandle);
      if (!code.trim() || this.delayedTimers.length >= 200) return;
      this.delayedTimers.push({
        executeAt: Date.now() + delayMs,
        code,
        execCtx: { ...execCtx },
      });
    });
    vm.setProp(ctxHandle, "delay", delayFn);
    delayFn.dispose();

    vm.setProp(vm.global, "ctx", ctxHandle);
    ctxHandle.dispose();
  }
}
