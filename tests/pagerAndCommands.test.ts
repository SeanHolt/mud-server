import { describe, expect, it } from "vitest";
import { ClientSession } from "../src/network/ClientSession.js";
import { createTestPlayer, createTestWorld } from "./helpers/testFixtures.js";
import { CommandRegistry } from '../src/commands/CommandRegistry.js';

describe("Output Pagination (ClientSession.sendPaged)", () => {
  it("paginates long lists based on terminalHeight and advances or quits on input", () => {
    const written: string[] = [];
    const session = new ClientSession("pager-test", "WEBSOCKET", {
      write: (data: string) => written.push(data),
      close: () => {},
    });
    session.terminalHeight = 13; // pageSize = Math.max(10, 13 - 3) = 10 lines

    const lines = Array.from({ length: 25 }, (_, i) => `Line ${i + 1}`);
    session.sendPaged(lines);

    expect(session.hasPendingPage()).toBe(true);
    expect(written.some((w) => w.includes("15 line(s) remaining"))).toBe(true);

    // Advance one page
    expect(session.handlePagerInput("")).toBe(true);
    expect(session.hasPendingPage()).toBe(true);
    expect(written.some((w) => w.includes("5 line(s) remaining"))).toBe(true);

    // Quit early
    expect(session.handlePagerInput("q")).toBe(true);
    expect(session.hasPendingPage()).toBe(false);
    expect(written.some((w) => w.includes("5 line(s) skipped"))).toBe(true);
  });
  it("resolves rich help from CommandHelpCatalog and class spells like fireball", async () => {
    const { world } = createTestWorld();
    const registry = new CommandRegistry();
    const player = createTestPlayer();

    await registry.execute(player, "help soulforge", world);
    const out = (
      player.session as unknown as { sentLines: string[] }
    ).sentLines.join("\n");
    expect(out).toContain("Help: SOULFORGE");
    expect(out).toContain("Living Relic");

    await registry.execute(player, "help fireball", world);
    const spellOut = (
      player.session as unknown as { sentLines: string[] }
    ).sentLines.join("\n");
    expect(spellOut).toContain("Ability Help: FIREBALL");
    expect(spellOut).toContain("MAGE");
  });
});
