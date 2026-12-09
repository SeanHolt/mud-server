import { ClientSession } from "../network/ClientSession.js";
import { World } from "../world/World.js";
import { LivePlayer } from "../world/Entities.js";
import { PlayingState } from "./CharacterStates.js";

export interface ConnectionState {
  enter(session: ClientSession): void | Promise<void>;
  handleInput(session: ClientSession, input: string): void | Promise<void>;
}

export class SessionRouter {
  private states: Map<string, ConnectionState> = new Map();

  constructor(
    public readonly world: World,
    public readonly onEnterWorld: (player: LivePlayer) => void,
  ) { }

  public setState(session: ClientSession, newState: ConnectionState): void {
    this.states.set(session.id, newState);
    session.isQuietMode = false;
    newState.enter(session);
    session.isQuietMode = Boolean(session.characterId) && newState.constructor.name !== 'PlayingState';
  }

  public async handleInput(session: ClientSession, input: string): Promise<void> {
    const state = this.states.get(session.id);
    if (!state) return;
    const wasQuiet = session.isQuietMode;
    session.isQuietMode = false;
    await state.handleInput(session, input);
    const current = this.states.get(session.id);
    session.isQuietMode = Boolean(session.characterId) && current?.constructor.name !== 'PlayingState' && (wasQuiet || current !== state);
  }
  public removeSession(session: ClientSession): void {
    this.states.delete(session.id);
  }
  public isPlaying(session: ClientSession): boolean {
    const state = this.states.get(session.id);
    return state?.constructor.name === 'PlayingState';
  }
}
