import { scryptSync, randomBytes, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { accounts } from "../db/schema.js";
import { ClientSession } from "../network/ClientSession.js";
import { ConnectionState, SessionRouter } from "./ConnectionState.js";
import { CharacterSelectState } from "./CharacterStates.js";

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(":");
  const keyBuffer = Buffer.from(key, "hex");
  const derivedKey = scryptSync(password, salt, 64);
  return timingSafeEqual(keyBuffer, derivedKey);
}

export class LoginUsernameState implements ConnectionState {
  constructor(private router: SessionRouter) {}

  public enter(session: ClientSession): void {
    session.sendLine("\r\n{Y=== Welcome to the Realm ==={x");
    session.send("Enter your account username: ");
  }

  public async handleInput(
    session: ClientSession,
    input: string,
  ): Promise<void> {
    const username = input.trim().toLowerCase();
    if (!username) {
      session.send("Enter your account username: ");
      return;
    }

    if (!/^[a-z0-9_]{3,20}$/.test(username)) {
      session.sendLine("{RUsername must be 3-20 alphanumeric characters.{x");
      session.send("Enter your account username: ");
      return;
    }

    const [existing] = await db
      .select()
      .from(accounts)
      .where(eq(accounts.username, username));
    if (existing) {
      this.router.setState(
        session,
        new LoginPasswordState(this.router, existing),
      );
    } else {
      this.router.setState(
        session,
        new RegisterPasswordState(this.router, username),
      );
    }
  }
}

class LoginPasswordState implements ConnectionState {
  constructor(
    private router: SessionRouter,
    private account: typeof accounts.$inferSelect,
  ) {}

  public enter(session: ClientSession): void {
    session.setEcho(false);
    session.send(`Welcome back, {C${this.account.username}{x. Password: `);
  }

  public handleInput(session: ClientSession, input: string): void {
    session.setEcho(true);
    session.sendLine();

    if (!verifyPassword(input, this.account.passwordHash)) {
      session.sendLine("{RInvalid password.{x");
      this.router.setState(session, new LoginUsernameState(this.router));
      return;
    }
    if (this.account.isBanned) {
      session.sendLine("{RThis account has been banned from the realm.{x");
      session.disconnect();
      return;
    }
    session.accountId = this.account.id;
    this.router.setState(
      session,
      new CharacterSelectState(this.router, this.account),
    );
  }
}

class RegisterPasswordState implements ConnectionState {
  constructor(
    private router: SessionRouter,
    private username: string,
  ) {}

  public enter(session: ClientSession): void {
    session.setEcho(false);
    session.send(
      `Creating new account {G${this.username}{x. Choose a password (min 6 chars): `,
    );
  }

  public async handleInput(
    session: ClientSession,
    input: string,
  ): Promise<void> {
    session.setEcho(true);
    session.sendLine();

    if (input.length < 6) {
      session.sendLine("{RPassword must be at least 6 characters.{x");
      session.setEcho(false);
      session.send("Choose a password: ");
      return;
    }

    const [created] = await db
      .insert(accounts)
      .values({
        username: this.username,
        passwordHash: hashPassword(input),
      })
      .returning();

    session.accountId = created.id;
    session.sendLine("{GAccount created!{x");
    this.router.setState(
      session,
      new CharacterSelectState(this.router, created),
    );
  }
}
