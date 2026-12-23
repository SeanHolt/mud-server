import 'dotenv/config';
import { CommandRegistry } from './commands/CommandRegistry.js';
import { registerOlcCommands } from './commands/OlcCommands.js';
import { FeatureFlags } from './engine/FeatureFlags.js';
import { GameEngine } from './engine/GameEngine.js';
import type { ClientSession } from './network/ClientSession.js';
import { TelnetServer } from './network/TelnetServer.js';
import { WebClientServer } from './network/WebClientServer.js';
import { WebSocketServer } from './network/WebSocketServer.js';
import { LoginUsernameState } from './states/AuthStates.js';
import { SessionRouter } from './states/ConnectionState.js';
import { AdminLogManager } from './world/AdminLogManager.js';
import { RiftManager } from './world/RiftGenerator.js';
import { World } from './world/World.js';

async function bootstrap() {
  await FeatureFlags.load();
  const world = new World();
  await world.loadFromDatabase();

  const commands = new CommandRegistry();
  const engine = new GameEngine(world, commands);

  const router = new SessionRouter(world, (player) => {
    engine.addPlayerToWorld(player);
  });
  commands.setRouter(router);

  registerOlcCommands(commands, router);
  const handleNewSession = (session: ClientSession) => {
    router.setState(session, new LoginUsernameState(router));

    session.on('input', (line: string) => {
      if (!router.isPlaying(session)) {
        session.commandQueue.length = 0;
        router.handleInput(session, line);
      }
    });

    session.on('disconnect', async () => {
      if (session.characterId) {
        const player = world.players.get(session.characterId);
        if (player) {
          const activeRift = RiftManager.getRunForPlayer(player.characterId);
          if (activeRift) {
            await RiftManager.endRun(activeRift, world, `${player.name} disconnected from the Rift.`);
          }
          const room = world.rooms.get(player.roomId);
          AdminLogManager.log(
            world,
            'SECURITY',
            `Player LOGOUT: ${player.name} (Lvl ${player.level} ${player.characterClass}) disconnected from Room #${player.roomId} (${room?.title ?? 'Unknown'}).`,
          );
          room?.players.delete(player.characterId);
          room?.broadcast(`${player.name} loses their link to the realm.`, player.characterId);
          world.players.delete(player.characterId);
        }
      }
      router.removeSession(session);
    });
  };

  const telnetPort = Number(process.env.TELNET_PORT ?? 4000);
  const wsPort = Number(process.env.WS_PORT ?? 8080);

  new TelnetServer(handleNewSession).listen(telnetPort);
  new WebSocketServer(handleNewSession).listen(wsPort);
  const webPort = Number(process.env.WEB_PORT ?? 3000);
  new WebClientServer(wsPort, world).listen(webPort);
  engine.start(250);
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
