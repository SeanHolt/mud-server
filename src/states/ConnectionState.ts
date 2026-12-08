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
  ) {}

  public setState(session: ClientSession, state: ConnectionState): void {
    this.states.set(session.id, state);
    void state.enter(session);
  }

  public handleInput(session: ClientSession, input: string): void {
    const state = this.states.get(session.id);
    if (state) {
      void state.handleInput(session, input);
    }
  }

  public removeSession(session: ClientSession): void {
    this.states.delete(session.id);
  }
  public isPlaying(session: ClientSession): boolean {
    return this.states.get(session.id) instanceof PlayingState;
  }
}
