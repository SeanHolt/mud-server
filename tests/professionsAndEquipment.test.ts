import { describe, expect, it } from "vitest";
import { createTestPlayer, createTestWorld } from "./helpers/testFixtures.js";
import {
  awardProfessionExp,
  getProfessionExpForNextLevel,
  GUILD_RECIPES,
  isRecipeKnownByPlayer,
} from "../src/world/ProfessionCatalog.js";
import { getEquippedSetCounts } from "../src/world/EquipmentSets.js";
import { ItemStats } from "../src/world/ItemStats.js";
import { getPlayerRace } from "../src/world/Races.js";
import { CommandRegistry } from "../src/commands/CommandRegistry.js";

describe("Crafting Guilds, Equipment Sets & Races", () => {
  it("levels up a player profession and unlocks AUTO recipes at required ranks", () => {
    const smith = createTestPlayer({
      profession: { profession: "BLACKSMITHING", level: 1, exp: 0 },
    });

    expect(isRecipeKnownByPlayer(smith, GUILD_RECIPES["bs_hone_edge"])).toBe(
      true,
    );
    expect(isRecipeKnownByPlayer(smith, GUILD_RECIPES["bs_wyrm_plating"])).toBe(
      false,
    );

    const needed = getProfessionExpForNextLevel(1);
    awardProfessionExp(smith, needed + 10);
    expect(smith.profession?.level).toBe(2);
    expect(smith.profession?.exp).toBe(10);

    // Vendor & Boss-drop recipes require both rank and learned recipeKey
    smith.profession!.level = 50;
    expect(isRecipeKnownByPlayer(smith, GUILD_RECIPES["bs_void_forging"])).toBe(
      false,
    );
    smith.knownRecipes.add("bs_void_forging");
    expect(isRecipeKnownByPlayer(smith, GUILD_RECIPES["bs_void_forging"])).toBe(
      true,
    );
  });

  it("tracks equipped Equipment Set counts and aggregates item bonuses and wearAffects", () => {
    const player = createTestPlayer({
      equipment: {
        BODY: {
          templateId: 19,
          keywords: "dragonscale plate",
          shortDesc: "Dragonscale Breastplate",
          longDesc: "Armor.",
          itemType: "ARMOR",
          wearSlot: "BODY",
          setName: "DragonPower",
          properties: { ac: 10 },
        },
        HANDS: {
          templateId: 20,
          keywords: "wyrm gauntlets",
          shortDesc: "Wyrm Gauntlets",
          longDesc: "Gauntlets.",
          itemType: "ARMOR",
          wearSlot: "HANDS",
          setName: "DragonPower",
          properties: { ac: 4, wearAffects: ["HASTE"] },
        },
      },
    });

    const counts = getEquippedSetCounts(player);
    expect(counts.get("dragonpower")?.count).toBe(2);

    const bonuses = ItemStats.getBonuses(player);
    expect(bonuses.ac).toBeGreaterThanOrEqual(14);
    expect(bonuses.activeAffects.has("HASTE")).toBe(true);
  });

  it("exposes racial stat modifiers and innate passives", () => {
    const dwarf = createTestPlayer({
      flags: { race: "DWARF" },
    });
    const elf = createTestPlayer({
      flags: { race: "ELF" },
    });

    const dwarfRace = getPlayerRace(dwarf);
    const elfRace = getPlayerRace(elf);

    expect(dwarfRace.name).toBe("Dwarf");
    expect(dwarfRace.statMods.con).toBe(2);
    expect(elfRace.name).toBe("Elf");
    expect(elfRace.statMods.int).toBe(2);
    expect(elfRace.innateAffects).toContain("INFRAVISION");
  });
  it("displays all 16 equipment slots in canonical order with <empty> for unequipped slots", async () => {
    const { world } = createTestWorld();
    const registry = new CommandRegistry();
    const player = createTestPlayer({
      equipment: {
        WIELD: {
          templateId: 10,
          keywords: "longsword",
          shortDesc: "a steel longsword",
          longDesc: "A sword.",
          itemType: "WEAPON",
          wearSlot: "WIELD",
          properties: { damageDice: "2d6+2" },
        },
      },
    });

    await registry.execute(player, "eq", world);
    const lines = (
      player.session as unknown as { sentLines: string[] }
    ).sentLines.join("\n");
    expect(lines).toContain("<used as light>");
    expect(lines).toContain("<empty>");
    expect(lines).toContain("<wielded>");
    expect(lines).toContain("a steel longsword");
    expect(lines.indexOf("<used as light>")).toBeLessThan(
      lines.indexOf("<wielded>"),
    );
  });
});
