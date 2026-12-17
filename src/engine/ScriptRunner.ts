import { randomUUID } from 'node:crypto';
import { getQuickJS, type QuickJSContext, type QuickJSWASMModule } from 'quickjs-emscripten';
import { AffectManager } from '../combat/Affects.js';
import type { LiveItem, LiveMob, LivePlayer } from '../world/Entities.js';
import { ItemStats } from '../world/ItemStats.js';
import { movePlayerToRoom } from '../world/PlayerUtils.js';
import type { Room } from '../world/Room.js';
import type { ScriptRecord, World } from '../world/World.js';
import { FeatureFlags } from './FeatureFlags.js';

export type ScriptTriggerType = 'ON_ENTER' | 'ON_SAY' | 'ON_FIGHT_TICK' | 'ON_DEATH' | 'ON_USE';

export interface ScriptExecutionContext {
  world: World;
  room: Room;
  player?: LivePlayer;
  mob?: LiveMob;
  item?: LiveItem;
  speech?: string;
}

const SCRIPT_TIMEOUT_MS = 15;
const SCRIPT_MEMORY_LIMIT_BYTES = 2 * 1024 * 1024; // 2 MB cap per script run

export class ScriptRunner {
  private static qjsModule?: QuickJSWASMModule;

  private static async getModule(): Promise<QuickJSWASMModule> {
    if (!this.qjsModule) {
      this.qjsModule = await getQuickJS();
    }
    return this.qjsModule;
  }

  public static async trigger(
    triggerType: ScriptTriggerType,
    targetType: 'ROOM' | 'MOB' | 'ITEM',
    targetTemplateId: number,
    execCtx: ScriptExecutionContext,
  ): Promise<void> {
    if (!FeatureFlags.isEnabled('SCRIPTS')) return;
    const matching = execCtx.world.activeScripts.filter(
      (s) =>
        s.isActive &&
        s.trigger === triggerType &&
        s.targetType === targetType &&
        s.targetTemplateId === targetTemplateId,
    );

    for (const script of matching) {
      if (script.condition && triggerType === 'ON_SAY') {
        const spoken = (execCtx.speech ?? '').toLowerCase();
        if (!spoken.includes(script.condition.toLowerCase())) continue;
      }
      await this.runScript(script, execCtx);
    }
  }
  public static async runScript(script: ScriptRecord, execCtx: ScriptExecutionContext): Promise<void> {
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
        console.error(`[ScriptRunner] Error in Script #${script.id} (${script.name}):`, errDump);
      } else {
        result.value.dispose();
      }
    } catch (err) {
      console.error(`[ScriptRunner] Fatal exception in Script #${script.id}:`, err);
    } finally {
      vm.dispose();
      runtime.dispose();
    }
  }

  private static bindMiddleware(vm: QuickJSContext, execCtx: ScriptExecutionContext): void {
    const { world, room, player, mob, item, speech } = execCtx;
    const ctxHandle = vm.newObject();

    // 1. Read-only metadata properties on `ctx`
    vm.setProp(ctxHandle, 'roomId', vm.newNumber(room.id));
    vm.setProp(ctxHandle, 'zoneId', vm.newNumber(room.zoneId));
    vm.setProp(ctxHandle, 'playerName', vm.newString(player?.name ?? ''));
    vm.setProp(ctxHandle, 'playerClass', vm.newString(player?.characterClass ?? ''));
    vm.setProp(ctxHandle, 'playerLevel', vm.newNumber(player?.level ?? 0));
    vm.setProp(ctxHandle, 'playerHp', vm.newNumber(player?.hp ?? 0));
    vm.setProp(ctxHandle, 'playerMaxHp', vm.newNumber(player ? ItemStats.getEffectiveMaxHp(player) : 0));
    vm.setProp(ctxHandle, 'playerMana', vm.newNumber(player?.mana ?? 0));
    vm.setProp(ctxHandle, 'playerMaxMana', vm.newNumber(player ? ItemStats.getEffectiveMaxMana(player) : 0));
    vm.setProp(ctxHandle, 'playerGold', vm.newNumber(player?.gold ?? 0));
    vm.setProp(ctxHandle, 'mobName', vm.newString(mob?.shortDesc ?? ''));
    vm.setProp(ctxHandle, 'mobLevel', vm.newNumber(mob?.level ?? 0));
    vm.setProp(ctxHandle, 'mobHp', vm.newNumber(mob?.hp ?? 0));
    vm.setProp(ctxHandle, 'mobMaxHp', vm.newNumber(mob?.maxHp ?? 0));
    vm.setProp(ctxHandle, 'itemName', vm.newString(item?.shortDesc ?? ''));
    vm.setProp(ctxHandle, 'speech', vm.newString(speech ?? ''));

    // 2. Messaging helpers
    const sayFn = vm.newFunction('say', (msgHandle) => {
      const text = vm.getString(msgHandle);
      const speaker = mob ? mob.shortDesc : 'A disembodied voice';
      room.broadcast(`\r\n{C${speaker} says, '${text}'{x`);
    });
    vm.setProp(ctxHandle, 'say', sayFn);
    sayFn.dispose();

    const echoFn = vm.newFunction('echo', (msgHandle) => {
      const text = vm.getString(msgHandle);
      room.broadcast(`\r\n${text}`);
    });
    vm.setProp(ctxHandle, 'echo', echoFn);
    echoFn.dispose();

    const sendToPlayerFn = vm.newFunction('sendToPlayer', (msgHandle) => {
      if (!player) return;
      player.session.sendLine(vm.getString(msgHandle));
    });
    vm.setProp(ctxHandle, 'sendToPlayer', sendToPlayerFn);
    sendToPlayerFn.dispose();

    // 3. Combat & Vital helpers
    const damagePlayerFn = vm.newFunction('damagePlayer', (amtHandle) => {
      if (!player) return;
      const dmg = Math.max(1, Math.floor(vm.getNumber(amtHandle)));
      player.hp = Math.max(1, player.hp - dmg);
      player.session.sendLine(`{RYou take ${dmg} damage!{x`);
    });
    vm.setProp(ctxHandle, 'damagePlayer', damagePlayerFn);
    damagePlayerFn.dispose();

    const healPlayerFn = vm.newFunction('healPlayer', (amtHandle) => {
      if (!player) return;
      const heal = Math.max(1, Math.floor(vm.getNumber(amtHandle)));
      player.hp = Math.min(ItemStats.getEffectiveMaxHp(player), player.hp + heal);
      player.session.sendLine(`{GYou are healed for ${heal} HP!{x`);
    });
    vm.setProp(ctxHandle, 'healPlayer', healPlayerFn);
    healPlayerFn.dispose();

    // 4. Items, Gold & Spawning helpers
    const giveGoldFn = vm.newFunction('giveGold', (amtHandle) => {
      if (!player) return;
      const gold = Math.floor(vm.getNumber(amtHandle));
      player.gold = Math.max(0, player.gold + gold);
      player.session.sendLine(
        gold >= 0 ? `{YYou receive ${gold} gold.{x` : `{YYou lose ${Math.abs(gold)} gold.{x`,
      );
    });
    vm.setProp(ctxHandle, 'giveGold', giveGoldFn);
    giveGoldFn.dispose();

    const giveItemFn = vm.newFunction('giveItem', (idHandle) => {
      if (!player) return;
      const proto = world.itemPrototypes.get(Math.floor(vm.getNumber(idHandle)));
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
    vm.setProp(ctxHandle, 'giveItem', giveItemFn);
    giveItemFn.dispose();

    const spawnMobFn = vm.newFunction('spawnMob', (idHandle) => {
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
    vm.setProp(ctxHandle, 'spawnMob', spawnMobFn);
    spawnMobFn.dispose();

    // 5. Persistent Player Flag helpers
    const getFlagFn = vm.newFunction('getFlag', (keyHandle) => {
      if (!player) return vm.undefined;
      const val = player.flags[vm.getString(keyHandle)];
      if (typeof val === 'number') return vm.newNumber(val);
      if (typeof val === 'boolean') return val ? vm.true : vm.false;
      if (typeof val === 'string') return vm.newString(val);
      return vm.undefined;
    });
    vm.setProp(ctxHandle, 'getFlag', getFlagFn);
    getFlagFn.dispose();

    const setFlagFn = vm.newFunction('setFlag', (keyHandle, valHandle) => {
      if (!player) return;
      const key = vm.getString(keyHandle);
      const raw = vm.dump(valHandle);
      if (raw === null || raw === undefined) {
        delete player.flags[key];
      } else if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean') {
        player.flags[key] = raw;
      }
    });
    vm.setProp(ctxHandle, 'setFlag', setFlagFn);
    setFlagFn.dispose();

    // 6. Extended World, Door, Affect & Inventory helpers
    const hasItemFn = vm.newFunction('hasItem', (idHandle) => {
      if (!player) return vm.false;
      const tid = Math.floor(vm.getNumber(idHandle));
      const inInv = player.inventory.some((i) => i.templateId === tid);
      const inEq = Object.values(player.equipment).some((i) => i && i.templateId === tid);
      return inInv || inEq ? vm.true : vm.false;
    });
    vm.setProp(ctxHandle, 'hasItem', hasItemFn);
    hasItemFn.dispose();

    const takeItemFn = vm.newFunction('takeItem', (idHandle) => {
      if (!player) return vm.false;
      const tid = Math.floor(vm.getNumber(idHandle));
      const idx = player.inventory.findIndex((i) => i.templateId === tid);
      if (idx === -1) return vm.false;
      player.inventory.splice(idx, 1);
      return vm.true;
    });
    vm.setProp(ctxHandle, 'takeItem', takeItemFn);
    takeItemFn.dispose();

    const teleportFn = vm.newFunction('teleportPlayer', (roomHandle) => {
      if (!player) return;
      const destId = Math.floor(vm.getNumber(roomHandle));
      const destRoom = world.rooms.get(destId);
      if (!destRoom) return;
      movePlayerToRoom(player, destRoom, world, {
        departMsg: `${player.name} vanishes in a swirl of arcane light!`,
        arriveMsg: `${player.name} appears in a flash of arcane light!`,
      });
    });
    vm.setProp(ctxHandle, 'teleportPlayer', teleportFn);
    teleportFn.dispose();

    const unlockExitFn = vm.newFunction('unlockExit', (dirHandle) => {
      const dir = vm.getString(dirHandle).toLowerCase();
      const ex = room.exits[dir];
      if (!ex?.doorFlags) return;
      ex.doorFlags = ex.doorFlags.filter((f) => f !== 'CLOSED' && f !== 'LOCKED');
      room.broadcast(`\r\n{YWith a heavy mechanical click, the ${dir} passage unlocks and swings open!{x`);
    });
    vm.setProp(ctxHandle, 'unlockExit', unlockExitFn);
    unlockExitFn.dispose();

    const applyAffectFn = vm.newFunction('applyAffect', (nameHandle, secondsHandle) => {
      if (!player) return;
      const affName = vm.getString(nameHandle).toUpperCase();
      const durationSeconds = Math.max(5, Math.floor(vm.getNumber(secondsHandle) || 60));
      AffectManager.applyToPlayer(player, {
        label: affName,
        durationSeconds,
        type: 'BLESS',
        isDebuff: false,
      });
      player.session.sendLine(`{CYou feel the surge of ${affName} (${durationSeconds}s)!{x`);
    });
    vm.setProp(ctxHandle, 'applyAffect', applyAffectFn);
    applyAffectFn.dispose();

    const awardExpFn = vm.newFunction('awardExp', (xpHandle) => {
      if (!player) return;
      const xp = Math.max(1, Math.floor(vm.getNumber(xpHandle)));
      player.exp += xp;
      player.session.sendLine(`{YYou gain ${xp} bonus experience!{x`);
    });
    vm.setProp(ctxHandle, 'awardExp', awardExpFn);
    awardExpFn.dispose();

    const announceFn = vm.newFunction('worldAnnounce', (msgHandle) => {
      const msg = vm.getString(msgHandle);
      for (const p of world.players.values()) {
        p.session.sendLine(`\r\n{M[Realm Event] ${msg}{x`);
      }
    });
    vm.setProp(ctxHandle, 'worldAnnounce', announceFn);
    announceFn.dispose();

    vm.setProp(vm.global, 'ctx', ctxHandle);
    ctxHandle.dispose();
  }
}
