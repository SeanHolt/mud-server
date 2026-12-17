import type { LivePlayer } from '../world/Entities.js';
import type { World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';

function getIgnored(player: LivePlayer): string[] {
  const raw = player.flags['ignored'];
  return Array.isArray(raw) ? (raw as string[]) : [];
}

function getMutedChannels(player: LivePlayer): string[] {
  const raw = player.flags['mutedChannels'];
  return Array.isArray(raw) ? (raw as string[]) : [];
}

function isIgnoring(receiver: LivePlayer, senderName: string): boolean {
  return getIgnored(receiver).includes(senderName.toLowerCase());
}

function broadcastChannel(
  sender: LivePlayer,
  channelKey: 'OOC' | 'GOSSIP',
  tagColor: string,
  label: string,
  message: string,
  world: World,
): void {
  if (!message) {
    sender.session.sendLine(`Say what on ${label}?`);
    return;
  }

  const muted = getMutedChannels(sender);
  if (muted.includes(channelKey)) {
    sender.session.sendLine(
      `{YYou have ${label} muted. Type 'channels ${channelKey.toLowerCase()}' to re-enable it.{x`,
    );
    return;
  }

  for (const recipient of world.players.values()) {
    if (getMutedChannels(recipient).includes(channelKey)) continue;
    if (isIgnoring(recipient, sender.name)) continue;

    if (recipient.characterId === sender.characterId) {
      recipient.session.sendLine(`${tagColor}[${label}] You: ${message}{x`);
    } else {
      recipient.session.sendLine(`\r\n${tagColor}[${label}] ${sender.name}: ${message}{x`);
    }
  }
}

export function registerSocialCommands(registry: CommandRegistry): void {
  registry.register(
    'tell',
    (player, args, world) => {
      const spaceIdx = args.indexOf(' ');
      if (spaceIdx === -1) {
        player.session.sendLine('Tell whom what? (Usage: tell <player> <message>)');
        return;
      }

      const targetName = args.slice(0, spaceIdx).trim().toLowerCase();
      const message = args.slice(spaceIdx + 1).trim();
      if (!message) return player.session.sendLine('Tell them what?');

      const target = Array.from(world.players.values()).find((p) =>
        p.name.toLowerCase().startsWith(targetName),
      );
      if (!target) {
        player.session.sendLine("They aren't online.");
        return;
      }
      if (target.characterId === player.characterId) {
        player.session.sendLine('Talking to yourself again?');
        return;
      }
      if (isIgnoring(target, player.name)) {
        player.session.sendLine(`${target.name} is ignoring you.`);
        return;
      }

      player.flags['lastTellTarget'] = target.name;
      target.flags['lastTellTarget'] = player.name;

      player.session.sendLine(`{MYou tell ${target.name}, '${message}'{x`);
      target.session.sendLine(`\r\n{M${player.name} tells you, '${message}'{x`);
    },
    ['t', 'whisper'],
    { category: 'Social' },
  );

  registry.register(
    'reply',
    (player, args, world) => {
      if (!args) return player.session.sendLine('Reply what?');
      const lastTarget = player.flags['lastTellTarget'];
      if (typeof lastTarget !== 'string' || !lastTarget) {
        player.session.sendLine('You have nobody to reply to.');
        return;
      }

      const target = Array.from(world.players.values()).find(
        (p) => p.name.toLowerCase() === lastTarget.toLowerCase(),
      );
      if (!target) {
        player.session.sendLine(`${lastTarget} is no longer online.`);
        return;
      }
      if (isIgnoring(target, player.name)) {
        player.session.sendLine(`${target.name} is ignoring you.`);
        return;
      }

      target.flags['lastTellTarget'] = player.name;
      player.session.sendLine(`{MYou reply to ${target.name}, '${args}'{x`);
      target.session.sendLine(`\r\n{M${player.name} tells you, '${args}'{x`);
    },
    ['r'],
    { category: 'Social' },
  );

  registry.register(
    'ooc',
    (player, args, world) => {
      broadcastChannel(player, 'OOC', '{C', 'OOC', args, world);
    },
    ['.'],
    { category: 'Social' },
  );

  registry.register(
    'gossip',
    (player, args, world) => {
      broadcastChannel(player, 'GOSSIP', '{Y', 'Gossip', args, world);
    },
    ['chat'],
    { category: 'Social' },
  );

  registry.register(
    'channels',
    (player, args) => {
      const valid = ['OOC', 'GOSSIP'];
      const muted = getMutedChannels(player);
      const choice = args.trim().toUpperCase();

      if (!choice) {
        player.session.sendLine('\r\n{Y=== Communication Channels ==={x');
        for (const ch of valid) {
          const status = muted.includes(ch) ? '{RMUTED{x' : '{GON{x';
          player.session.sendLine(`  ${ch.padEnd(10)} : [${status}]`);
        }
        player.session.sendLine('Use: channels <ooc|gossip> to toggle.');
        return;
      }

      if (!valid.includes(choice)) {
        player.session.sendLine('Valid channels: ooc, gossip');
        return;
      }

      const nextMuted = muted.includes(choice) ? muted.filter((c) => c !== choice) : [...muted, choice];
      player.flags['mutedChannels'] = nextMuted;
      player.session.sendLine(
        nextMuted.includes(choice) ? `{YChannel ${choice} muted.{x` : `{GChannel ${choice} enabled.{x`,
      );
    },
    ['chan'],
    { category: 'Social' },
  );

  registry.register(
    'ignore',
    (player, args) => {
      const current = getIgnored(player);
      const target = args.trim().toLowerCase();

      if (!target) {
        player.session.sendLine('\r\n{Y=== Ignored Players ==={x');
        player.session.sendLine(current.length > 0 ? `  ${current.join(', ')}` : '  None.');
        return;
      }

      if (target === player.name.toLowerCase()) {
        player.session.sendLine("You can't ignore yourself.");
        return;
      }

      const next = current.includes(target) ? current.filter((n) => n !== target) : [...current, target];
      player.flags['ignored'] = next;

      player.session.sendLine(
        next.includes(target)
          ? `{YYou are now ignoring ${target}.{x`
          : `{GYou are no longer ignoring ${target}.{x`,
      );
    },
    [],
    { category: 'Social' },
  );

  const SOCIALS: Record<
    string,
    {
      selfNoTarget: string;
      roomNoTarget: string;
      selfTarget: string;
      victimTarget: string;
      roomTarget: string;
    }
  > = {
    nod: {
      selfNoTarget: 'You nod solemnly.',
      roomNoTarget: '$n nods solemnly.',
      selfTarget: 'You nod in agreement with $N.',
      victimTarget: '$n nods in agreement with you.',
      roomTarget: '$n nods in agreement with $N.',
    },
    bow: {
      selfNoTarget: 'You bow deeply.',
      roomNoTarget: '$n bows deeply.',
      selfTarget: 'You bow gracefully before $N.',
      victimTarget: '$n bows gracefully before you.',
      roomTarget: '$n bows gracefully before $N.',
    },
    laugh: {
      selfNoTarget: 'You throw your head back and laugh heartily!',
      roomNoTarget: '$n throws $s head back and laughs heartily!',
      selfTarget: 'You laugh hysterically at $N!',
      victimTarget: '$n laughs hysterically at you!',
      roomTarget: '$n laughs hysterically at $N!',
    },
    shrug: {
      selfNoTarget: 'You shrug helplessly.',
      roomNoTarget: '$n shrugs helplessly.',
      selfTarget: 'You shrug at $N.',
      victimTarget: '$n shrugs at you.',
      roomTarget: '$n shrugs at $N.',
    },
    cheer: {
      selfNoTarget: 'You cheer enthusiastically!',
      roomNoTarget: '$n cheers enthusiastically!',
      selfTarget: 'You cheer wildly for $N!',
      victimTarget: '$n cheers wildly for you!',
      roomTarget: '$n cheers wildly for $N!',
    },
    wave: {
      selfNoTarget: 'You wave happily.',
      roomNoTarget: '$n waves happily.',
      selfTarget: 'You wave warmly to $N.',
      victimTarget: '$n waves warmly to you.',
      roomTarget: '$n waves warmly to $N.',
    },
    salute: {
      selfNoTarget: 'You snap to attention and salute smartly.',
      roomNoTarget: '$n snaps to attention and salutes smartly.',
      selfTarget: 'You give $N a crisp military salute.',
      victimTarget: '$n gives you a crisp military salute.',
      roomTarget: '$n gives $N a crisp military salute.',
    },
    sigh: {
      selfNoTarget: 'You let out a long, weary sigh.',
      roomNoTarget: '$n lets out a long, weary sigh.',
      selfTarget: 'You sigh heavily at $N.',
      victimTarget: '$n sighs heavily at you.',
      roomTarget: '$n sighs heavily at $N.',
    },
    poke: {
      selfNoTarget: 'You poke yourself in the ribs. Ouch!',
      roomNoTarget: '$n pokes $mself in the ribs.',
      selfTarget: 'You poke $N playfully in the ribs.',
      victimTarget: '$n pokes you playfully in the ribs.',
      roomTarget: '$n pokes $N playfully in the ribs.',
    },
    dance: {
      selfNoTarget: 'You break into a lively jig!',
      roomNoTarget: '$n breaks into a lively jig!',
      selfTarget: 'You sweep $N into an energetic dance!',
      victimTarget: '$n sweeps you into an energetic dance!',
      roomTarget: '$n sweeps $N into an energetic dance!',
    },
  };

  const formatSocial = (tpl: string, actorName: string, targetName = ''): string =>
    tpl
      .replace(/\$n/g, actorName)
      .replace(/\$N/g, targetName)
      .replace(/\$s/g, 'their')
      .replace(/\$mself/g, 'themselves');

  for (const [verb, def] of Object.entries(SOCIALS)) {
    registry.register(
      verb,
      (player, args, world) => {
        const room = world.rooms.get(player.roomId);
        if (!room) return;

        if (!args) {
          player.session.sendLine(`{w${formatSocial(def.selfNoTarget, player.name)}{x`);
          room.broadcast(`{w${formatSocial(def.roomNoTarget, player.name)}{x`, player.characterId);
          return;
        }

        const kw = args.trim().toLowerCase();
        const targetPlayer = Array.from(room.players.values()).find((p) =>
          p.name.toLowerCase().startsWith(kw),
        );
        const targetMob = !targetPlayer
          ? Array.from(room.mobs.values()).find((m) =>
              m.keywords
                .toLowerCase()
                .split(/\s+/)
                .some((k) => k.startsWith(kw)),
            )
          : undefined;

        const targetName = targetPlayer?.name ?? targetMob?.shortDesc;
        if (!targetName) {
          player.session.sendLine("They aren't here.");
          return;
        }

        player.session.sendLine(`{w${formatSocial(def.selfTarget, player.name, targetName)}{x`);
        if (targetPlayer && targetPlayer.characterId !== player.characterId) {
          targetPlayer.session.sendLine(`{w${formatSocial(def.victimTarget, player.name, targetName)}{x`);
        }
        for (const other of room.players.values()) {
          if (other.characterId !== player.characterId && other.characterId !== targetPlayer?.characterId) {
            other.session.sendLine(`{w${formatSocial(def.roomTarget, player.name, targetName)}{x`);
          }
        }
      },
      [],
      { category: 'Social' },
    );
  }

  registry.register(
    'socials',
    (player) => {
      player.session.sendLine('\r\n{Y=== Available Social Emotes ==={x');
      player.session.sendLine(`  {W${Object.keys(SOCIALS).sort().join(', ')}{x`);
      player.session.sendLine('Usage: <social> [target]  (or use `emote <custom action>`)');
    },
    [],
    { category: 'Social' },
  );
}
