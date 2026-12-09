import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { scripts } from '../db/schema.js';
import { ClientSession } from '../network/ClientSession.js';
import { ConnectionState, SessionRouter } from './ConnectionState.js';
import { PlayingState } from './CharacterStates.js';
import { LivePlayer } from '../world/Entities.js';
import { ScriptRecord } from '../world/World.js';

const VALID_TRIGGERS = ['ON_ENTER', 'ON_SAY', 'ON_FIGHT_TICK', 'ON_DEATH', 'ON_USE'] as const;
const VALID_TARGETS = ['ROOM', 'MOB', 'ITEM'] as const;

export class ScriptEditState implements ConnectionState {
  private editingCode = false;
  private codeBuffer: string[] = [];

  constructor(
    private router: SessionRouter,
    private player: LivePlayer,
    private script: ScriptRecord
  ) {}

  public enter(session: ClientSession): void {
    session.sendLine(`\r\n{Y=== OLC Script Editor [Script #${this.script.id}] ==={x`);
    session.sendLine(`  Name:      ${this.script.name} | Active: ${this.script.isActive ? '{GYES{x' : '{RNO{x'}`);
    session.sendLine(`  Trigger:   ${this.script.trigger} | Condition: ${this.script.condition ?? 'none'}`);
    session.sendLine(`  Target:    ${this.script.targetType} #${this.script.targetTemplateId}`);
    session.sendLine(`  {C--- JS Code (ctx API) ---{x`);
    for (const line of this.script.code.split('\n')) {
      session.sendLine(`    {W${line}{x`);
    }
    session.sendLine(`{CCommands: name <txt> | trigger <ON_ENTER|ON_SAY|ON_FIGHT_TICK|ON_DEATH|ON_USE> | target <ROOM|MOB|ITEM> <id>{x`);
    session.sendLine(`{C         cond <keyword|none> | toggle | code (enter multi-line JS, end with @) | done{x`);
    session.send('[sedit]> ');
  }

  public async handleInput(session: ClientSession, input: string): Promise<void> {
    if (this.editingCode) {
      if (input.trim() === '@') {
        this.editingCode = false;
        this.script.code = this.codeBuffer.join('\n');
        this.codeBuffer = [];
        await this.persistAndRefresh();
        session.sendLine('{GSaved script code.{x');
        this.enter(session);
        return;
      }
      this.codeBuffer.push(input);
      session.send('code> ');
      return;
    }

    const [cmd, ...rest] = input.trim().split(/\s+/);
    const arg = rest.join(' ');

    if (!cmd || cmd === 'show') return this.enter(session);
    if (cmd === 'done') return this.router.setState(session, new PlayingState(this.player));

    if (cmd === 'code') {
      this.editingCode = true;
      this.codeBuffer = [];
      session.sendLine('{YEnter JavaScript code using ctx.* helpers. Type @ on a new line to save:{x');
      session.send('code> ');
      return;
    }

    if (cmd === 'name' && arg) {
      this.script.name = arg;
    } else if (cmd === 'trigger' && arg) {
      const upper = arg.toUpperCase() as (typeof VALID_TRIGGERS)[number];
      if (!VALID_TRIGGERS.includes(upper)) {
        session.sendLine(`{RValid triggers: ${VALID_TRIGGERS.join(', ')}{x`);
        session.send('[sedit]> ');
        return;
      }
      this.script.trigger = upper;
    } else if (cmd === 'target' && rest.length >= 2) {
      const tType = rest[0].toUpperCase() as (typeof VALID_TARGETS)[number];
      const tId = Number.parseInt(rest[1], 10);
      if (!VALID_TARGETS.includes(tType) || Number.isNaN(tId)) {
        session.sendLine('{RUsage: target <ROOM|MOB|ITEM> <templateId>{x');
        session.send('[sedit]> ');
        return;
      }
      this.script.targetType = tType;
      this.script.targetTemplateId = tId;
    } else if (cmd === 'cond' && arg) {
      this.script.condition = arg.toLowerCase() === 'none' ? null : arg;
    } else if (cmd === 'toggle') {
      this.script.isActive = !this.script.isActive;
    } else {
      session.sendLine('{RUnknown sedit command.{x');
      session.send('[sedit]> ');
      return;
    }

    await this.persistAndRefresh();
    session.sendLine('{GSaved script.{x');
    this.enter(session);
  }

  private async persistAndRefresh(): Promise<void> {
    await db.update(scripts).set(this.script).where(eq(scripts.id, this.script.id));
    const idx = this.router.world.activeScripts.findIndex((s) => s.id === this.script.id);
    if (this.script.isActive) {
      if (idx >= 0) this.router.world.activeScripts[idx] = this.script;
      else this.router.world.activeScripts.push(this.script);
    } else if (idx >= 0) {
      this.router.world.activeScripts.splice(idx, 1);
    }
  }
}
