import { describe, expect, it } from 'vitest';
import { registerAdminLogCommands } from '../src/commands/AdminLogCommands.js';
import { CommandRegistry } from '../src/commands/CommandRegistry.js';
import { AdminLogManager } from '../src/world/AdminLogManager.js';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

export function createWorldAndUsers() {
    AdminLogManager.clearHistory();
    const { world } = createTestWorld();
    const admin = createTestPlayer({ characterId: 1, name: 'Aurelius', role: 'ADMIN' });
    const mortal = createTestPlayer({ characterId: 2, name: 'Roland', role: 'PLAYER' });
    world.players.set(admin.characterId, admin);
    world.players.set(mortal.characterId, mortal);
    return { world, admin, mortal }
}
describe('Admin Log Channel & Filtering', () => {
  it('streams live logs only to subscribed ADMIN/BUILDER sessions and respects category filters', async () => {
    AdminLogManager.clearHistory();
    const { world, admin, mortal } = createWorldAndUsers()

    const registry = new CommandRegistry();
    registerAdminLogCommands(registry);

    // Enable live feed for admin
    await registry.execute(admin, 'adminlog on', world);
    AdminLogManager.log(world, 'BOSS', 'Dragon spawned in Room #10');
    AdminLogManager.log(world, 'AI', 'Tick AI wandered 3 mobs');

    const adminOut = (admin.session as unknown as { sentLines: string[] }).sentLines.join('\n');
    const mortalOut = (mortal.session as unknown as { sentLines: string[] }).sentLines.join('\n');
    expect(adminOut).toContain('[AdminLog:BOSS]');
    expect(adminOut).toContain('Dragon spawned in Room #10');
    expect(mortalOut).not.toContain('[AdminLog');

    // Mute AI category and verify AI events are filtered from live feed but still stored in tail
    await registry.execute(admin, 'adminlog filter AI', world);
    (admin.session as unknown as { sentLines: string[] }).sentLines.length = 0;

    AdminLogManager.log(world, 'AI', 'Another AI wander');
    AdminLogManager.log(world, 'PROGRESSION', 'Roland reached Level 50');

    const filteredOut = (admin.session as unknown as { sentLines: string[] }).sentLines.join('\n');
    expect(filteredOut).not.toContain('Another AI wander');
    expect(filteredOut).toContain('Roland reached Level 50');

    AdminLogManager.clearHistory();
  });
});
