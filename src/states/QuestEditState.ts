import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { quests } from '../db/schema.js';
import { ClientSession } from '../network/ClientSession.js';
import { ConnectionState, SessionRouter } from './ConnectionState.js';
import { PlayingState } from './CharacterStates.js';
import { LivePlayer } from '../world/Entities.js';
import { QuestRecord } from '../world/World.js';

export class QuestEditState implements ConnectionState {
  constructor(private router: SessionRouter, private player: LivePlayer, private quest: QuestRecord) {}

  public enter(session: ClientSession): void {
    session.sendLine(`\r\n{Y=== OLC Quest Editor [Quest #${this.quest.id}] ==={x`);
    session.sendLine(`  Name:   ${this.quest.name} | GiverMobID: ${this.quest.giverMobId ?? 'none'} | MinLvl: ${this.quest.minLevel}`);
    session.sendLine(`  Type:   ${this.quest.questType} | TargetID: ${this.quest.targetId} | Count: ${this.quest.targetCount}`);
    session.sendLine(`  Reward: ${this.quest.expReward} XP, ${this.quest.goldReward} Gold, ItemID: ${this.quest.itemRewardId ?? 'none'}`);
    session.sendLine(`  Intro:  ${this.quest.introText}`);
    session.sendLine(`  Prog:   ${this.quest.progressText}`);
    session.sendLine(`  Done:   ${this.quest.completeText}`);
    session.sendLine(`{CCommands: name | giver <mobId> | level <n> | type <KILL_MOB|COLLECT_ITEM|VISIT_ROOM> | target <id> | count <n>{x`);
    session.sendLine(`{C         exp <n> | gold <n> | rewarditem <itemId|none> | intro <txt> | prog <txt> | complete <txt> | done{x`);
    session.send('[qedit]> ');
  }

  public async handleInput(session: ClientSession, input: string): Promise<void> {
    const [cmd, ...rest] = input.trim().split(/\s+/);
    const arg = rest.join(' ');

    if (!cmd || cmd === 'show') return this.enter(session);
    if (cmd === 'done') return this.router.setState(session, new PlayingState(this.player));

    if (cmd === 'name' && arg) this.quest.name = arg;
    else if (cmd === 'giver' && arg) this.quest.giverMobId = Number.parseInt(arg, 10);
    else if (cmd === 'level' && arg) this.quest.minLevel = Math.max(1, Number.parseInt(arg, 10));
    else if (cmd === 'type' && arg) this.quest.questType = arg.toUpperCase() as QuestRecord['questType'];
    else if (cmd === 'target' && arg) this.quest.targetId = Number.parseInt(arg, 10);
    else if (cmd === 'count' && arg) this.quest.targetCount = Math.max(1, Number.parseInt(arg, 10));
    else if (cmd === 'exp' && arg) this.quest.expReward = Math.max(0, Number.parseInt(arg, 10));
    else if (cmd === 'gold' && arg) this.quest.goldReward = Math.max(0, Number.parseInt(arg, 10));
    else if (cmd === 'rewarditem' && arg) {
      this.quest.itemRewardId = arg.toLowerCase() === 'none' ? null : Number.parseInt(arg, 10);
    } else if (cmd === 'intro' && arg) this.quest.introText = arg;
    else if (cmd === 'prog' && arg) this.quest.progressText = arg;
    else if (cmd === 'complete' && arg) this.quest.completeText = arg;
    else {
      session.sendLine('{RUnknown qedit command.{x');
      session.send('[qedit]> ');
      return;
    }

    await db.update(quests).set(this.quest).where(eq(quests.id, this.quest.id));
    this.router.world.quests.set(this.quest.id, this.quest);
    session.sendLine('{GSaved quest.{x');
    this.enter(session);
  }
}
