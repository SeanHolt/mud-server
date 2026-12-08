import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { recipes } from '../db/schema.js';
import { ClientSession } from '../network/ClientSession.js';
import { ConnectionState, SessionRouter } from './ConnectionState.js';
import { PlayingState } from './CharacterStates.js';
import { LivePlayer } from '../world/Entities.js';
import { RecipeRecord } from '../world/World.js';

export class CraftEditState implements ConnectionState {
  constructor(private router: SessionRouter, private player: LivePlayer, private recipe: RecipeRecord) {}

  public enter(session: ClientSession): void {
    session.sendLine(`\r\n{Y=== OLC Crafting Recipe Editor [Recipe #${this.recipe.id}] ==={x`);
    session.sendLine(`  Name:        ${this.recipe.name} | MinLvl: ${this.recipe.minLevel}`);
    session.sendLine(`  StationFlag: ${this.recipe.stationFlag ?? 'NONE'}`);
    session.sendLine(`  Result:      ${this.recipe.resultCount}x Item #${this.recipe.resultItemId}`);
    session.sendLine(`  Ingredients: ${JSON.stringify(this.recipe.ingredients)}`);
    session.sendLine(`{CCommands: name <txt> | level <n> | station <FORGE|ALCHEMY|none> | result <itemId> [count] | ing add <itemId> <count> | ing clear | done{x`);
    session.send('[cedit]> ');
  }

  public async handleInput(session: ClientSession, input: string): Promise<void> {
    const [cmd, ...rest] = input.trim().split(/\s+/);
    const arg = rest.join(' ');

    if (!cmd || cmd === 'show') return this.enter(session);
    if (cmd === 'done') return this.router.setState(session, new PlayingState(this.player));

    if (cmd === 'name' && arg) this.recipe.name = arg;
    else if (cmd === 'level' && arg) this.recipe.minLevel = Math.max(1, Number.parseInt(arg, 10));
    else if (cmd === 'station' && arg) {
      this.recipe.stationFlag = arg.toLowerCase() === 'none' ? null : arg.toUpperCase();
    } else if (cmd === 'result' && rest[0]) {
      this.recipe.resultItemId = Number.parseInt(rest[0], 10);
      if (rest[1]) this.recipe.resultCount = Math.max(1, Number.parseInt(rest[1], 10));
    } else if (cmd === 'ing' && rest[0] === 'clear') {
      this.recipe.ingredients = [];
    } else if (cmd === 'ing' && rest[0] === 'add' && rest.length >= 3) {
      const itemTemplateId = Number.parseInt(rest[1], 10);
      const count = Math.max(1, Number.parseInt(rest[2], 10));
      if (!Number.isNaN(itemTemplateId)) {
        this.recipe.ingredients = [...this.recipe.ingredients, { itemTemplateId, count }];
      }
    } else {
      session.sendLine('{RUnknown cedit command.{x');
      session.send('[cedit]> ');
      return;
    }

    await db.update(recipes).set(this.recipe).where(eq(recipes.id, this.recipe.id));
    this.router.world.recipes.set(this.recipe.id, this.recipe);
    session.sendLine('{GSaved recipe.{x');
    this.enter(session);
  }
}
