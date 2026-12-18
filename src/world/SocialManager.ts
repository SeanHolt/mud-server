import { db } from '../db/index.js';
import { type SocialRecord, socials } from '../db/schema.js';
import type { LivePlayer } from './Entities.js';
import type { Room } from './Room.js';
import type { World } from './World.js';

export type DefaultSocialSeed = Omit<SocialRecord, 'id'>;

export const DEFAULT_SOCIALS: DefaultSocialSeed[] = [
  {
    verb: 'bow',
    charNoArg: 'You bow deeply with courtly grace.',
    othersNoArg: '$n bows deeply with courtly grace.',
    charFound: 'You bow deeply before $N.',
    othersFound: '$n bows deeply before $N.',
    victFound: '$n bows deeply before you.',
    charAuto: 'You awkwardly try to bow to yourself.',
    othersAuto: '$n awkwardly tries to bow to themselves.',
  },
  {
    verb: 'cheer',
    charNoArg: 'You pump your fist and cheer enthusiastically!',
    othersNoArg: '$n pumps their fist and cheers enthusiastically!',
    charFound: 'You cheer wildly for $N!',
    othersFound: '$n cheers wildly for $N!',
    victFound: '$n cheers wildly for you!',
    charAuto: 'You cheer loudly for your own brilliance!',
    othersAuto: '$n cheers loudly for themselves!',
  },
  {
    verb: 'salute',
    charNoArg: 'You snap to attention and render a crisp salute.',
    othersNoArg: '$n snaps to attention and renders a crisp salute.',
    charFound: 'You snap to attention and salute $N.',
    othersFound: '$n snaps to attention and salutes $N.',
    victFound: '$n snaps to attention and salutes you.',
    charAuto: 'You salute your own reflection.',
    othersAuto: '$n salutes their own reflection.',
  },
  {
    verb: 'highfive',
    charNoArg: 'You raise your hand high, waiting for a high-five!',
    othersNoArg: '$n raises a hand high, waiting for a high-five!',
    charFound: 'You slap a resounding high-five with $N!',
    othersFound: '$n slaps a resounding high-five with $N!',
    victFound: '$n slaps a resounding high-five with you!',
    charAuto: 'You clap your own hands together in a self-high-five.',
    othersAuto: '$n claps their own hands together in a self-high-five.',
  },
  {
    verb: 'wave',
    charNoArg: 'You wave warmly.',
    othersNoArg: '$n waves warmly.',
    charFound: 'You wave warmly at $N.',
    othersFound: '$n waves warmly at $N.',
    victFound: '$n waves warmly at you.',
    charAuto: 'You wave happily at yourself.',
    othersAuto: '$n waves happily at themselves.',
  },
  {
    verb: 'nod',
    charNoArg: 'You nod solemnly.',
    othersNoArg: '$n nods solemnly.',
    charFound: 'You nod in agreement with $N.',
    othersFound: '$n nods in agreement with $N.',
    victFound: '$n nods in agreement with you.',
    charAuto: 'You nod sagely to yourself.',
    othersAuto: '$n nods sagely to themselves.',
  },
  {
    verb: 'shrug',
    charNoArg: 'You shrug helplessly.',
    othersNoArg: '$n shrugs helplessly.',
    charFound: 'You shrug at $N.',
    othersFound: '$n shrugs at $N.',
    victFound: '$n shrugs at you.',
    charAuto: 'You shrug at your own predicament.',
    othersAuto: '$n shrugs at their own predicament.',
  },
  {
    verb: 'laugh',
    charNoArg: 'You throw your head back and laugh heartily!',
    othersNoArg: '$n throws their head back and laughs heartily!',
    charFound: 'You laugh heartily with $N!',
    othersFound: '$n laughs heartily with $N!',
    victFound: '$n laughs heartily with you!',
    charAuto: 'You laugh at your own joke.',
    othersAuto: '$n laughs at their own joke.',
  },
  {
    verb: 'applaud',
    charNoArg: 'You clap your hands in appreciation.',
    othersNoArg: '$n claps their hands in appreciation.',
    charFound: 'You applaud $N enthusiastically!',
    othersFound: '$n applauds $N enthusiastically!',
    victFound: '$n applauds you enthusiastically!',
    charAuto: 'You give yourself a round of applause.',
    othersAuto: '$n gives themselves a round of applause.',
  },
  {
    verb: 'dance',
    charNoArg: 'You break into a lively jig!',
    othersNoArg: '$n breaks into a lively jig!',
    charFound: 'You sweep $N into a spirited dance!',
    othersFound: '$n sweeps $N into a spirited dance!',
    victFound: '$n sweeps you into a spirited dance!',
    charAuto: 'You twirl around in a solo dance.',
    othersAuto: '$n twirls around in a solo dance.',
  },
];
function expandSocialTokens(template: string, actorName: string, targetName = ''): string {
  return template.replace(/\$n/g, actorName).replace(/\$N/g, targetName);
}

export class SocialManager {
  public static async importDefaultSocials(world: World): Promise<number> {
    let inserted = 0;
    for (const item of DEFAULT_SOCIALS) {
      if (world.socials.has(item.verb)) continue;
      const [created] = await db.insert(socials).values(item).onConflictDoNothing().returning();
      if (created) {
        world.socials.set(created.verb.toLowerCase(), created);
        inserted++;
      }
    }
    return inserted;
  }

  public static tryExecuteSocial(player: LivePlayer, verb: string, args: string, world: World): boolean {
    const social = world.socials.get(verb.toLowerCase());
    if (!social) return false;

    const room: Room | undefined = world.rooms.get(player.roomId);
    if (!room) return true;

    const targetArg = args.trim().toLowerCase();
    if (!targetArg) {
      player.session.sendLine(`{c${expandSocialTokens(social.charNoArg, player.name)}{x`);
      room.broadcast(`{c${expandSocialTokens(social.othersNoArg, player.name)}{x`, player.characterId);
      return true;
    }

    if (targetArg === 'self' || targetArg === player.name.toLowerCase()) {
      player.session.sendLine(`{c${expandSocialTokens(social.charAuto, player.name, player.name)}{x`);
      room.broadcast(
        `{c${expandSocialTokens(social.othersAuto, player.name, player.name)}{x`,
        player.characterId,
      );
      return true;
    }

    const targetPlayer = Array.from(room.players.values()).find((p) =>
      p.name.toLowerCase().startsWith(targetArg),
    );
    if (targetPlayer) {
      player.session.sendLine(`{c${expandSocialTokens(social.charFound, player.name, targetPlayer.name)}{x`);
      targetPlayer.session.sendLine(
        `{c${expandSocialTokens(social.victFound, player.name, targetPlayer.name)}{x`,
      );
      for (const observer of room.players.values()) {
        if (observer.characterId === player.characterId || observer.characterId === targetPlayer.characterId)
          continue;
        observer.session.sendLine(
          `{c${expandSocialTokens(social.othersFound, player.name, targetPlayer.name)}{x`,
        );
      }
      return true;
    }

    const targetMob = Array.from(room.mobs.values()).find((m) =>
      m.keywords
        .toLowerCase()
        .split(/\s+/)
        .some((k) => k.startsWith(targetArg)),
    );
    if (targetMob) {
      const mobName = targetMob.shortDesc.replace(/\{[a-zA-Z]/g, '');
      player.session.sendLine(`{c${expandSocialTokens(social.charFound, player.name, mobName)}{x`);
      room.broadcast(
        `{c${expandSocialTokens(social.othersFound, player.name, mobName)}{x`,
        player.characterId,
      );
      return true;
    }

    player.session.sendLine("They aren't here.");
    return true;
  }
}
