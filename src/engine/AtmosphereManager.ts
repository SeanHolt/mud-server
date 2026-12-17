import type { LivePlayer } from '../world/Entities.js';
import { ItemStats } from '../world/ItemStats.js';
import type { Room } from '../world/Room.js';
import type { World } from '../world/World.js';
import { FeatureFlags } from './FeatureFlags.js';

export type WeatherCondition = 'CLEAR' | 'OVERCAST' | 'RAIN' | 'STORM' | 'FOG';

export class AtmosphereManager {
  public static hour = 8; // Start at 8:00 AM
  public static weather: WeatherCondition = 'CLEAR';

  public static isNight(): boolean {
    return this.hour < 6 || this.hour >= 20;
  }

  public static getTimePeriod(): string {
    if (this.hour >= 5 && this.hour < 7) return 'Dawn';
    if (this.hour >= 7 && this.hour < 12) return 'Morning';
    if (this.hour >= 12 && this.hour < 17) return 'Afternoon';
    if (this.hour >= 17 && this.hour < 20) return 'Dusk';
    return 'Night';
  }

  public static getWeatherDescription(): string {
    switch (this.weather) {
      case 'CLEAR':
        return this.isNight()
          ? 'Countless stars glitter across a crisp, cloudless night sky.'
          : 'A warm sun shines brightly across a clear blue sky.';
      case 'OVERCAST':
        return 'Thick gray clouds drift lazily overhead, muting the light.';
      case 'RAIN':
        return 'A steady, rhythmic rain patters down from dark clouds.';
      case 'STORM':
        return 'Jagged bolts of lightning split the sky as thunder booms overhead!';
      case 'FOG':
        return 'A thick, silver mist clings low to the ground, shrouding the distance.';
    }
  }

  public static canSeeInRoom(player: LivePlayer, room: Room): boolean {
    if (player.role === 'BUILDER' || player.role === 'ADMIN') return true;
    if (player.equipment['LIGHT']) return true;
    if (ItemStats.hasAffect(player, 'INFRAVISION')) return true;

    // Explicit DARK rooms always require a light source or infravision
    if (room.flags.includes('DARK')) return false;

    // Safe rooms, Inns, Banks, and Forges are always lit
    if (
      room.flags.includes('SAFE') ||
      room.flags.includes('INN') ||
      room.flags.includes('BANK') ||
      room.flags.includes('FORGE') ||
      room.flags.includes('ALCHEMY')
    ) {
      return true;
    }

    return true;
  }

  public static advanceHour(world: World, sendPrompt: (p: LivePlayer) => void): void {
    if (!FeatureFlags.isEnabled('WEATHER_CLOCK')) return;

    this.hour = (this.hour + 1) % 24;

    let timeMsg: string | null = null;
    if (this.hour === 6)
      timeMsg = '{YThe sun rises over the eastern horizon, bathing the realm in golden dawn.{x';
    else if (this.hour === 12) timeMsg = '{YThe sun reaches its zenith high overhead.{x';
    else if (this.hour === 19)
      timeMsg = '{yThe sun sinks below the western hills, painting the sky crimson.{x';
    else if (this.hour === 21) timeMsg = '{bDeep night falls across the realm as stars emerge overhead.{x';

    // 35% chance each in-game hour to shift weather
    let weatherMsg: string | null = null;
    if (Math.random() < 0.35) {
      const transitions: Record<WeatherCondition, WeatherCondition[]> = {
        CLEAR: ['CLEAR', 'OVERCAST', 'FOG'],
        OVERCAST: ['CLEAR', 'RAIN', 'FOG'],
        RAIN: ['OVERCAST', 'STORM', 'CLEAR'],
        STORM: ['RAIN', 'OVERCAST'],
        FOG: ['CLEAR', 'OVERCAST'],
      };
      const choices = transitions[this.weather];
      const next = choices[Math.floor(Math.random() * choices.length)];
      if (next !== this.weather) {
        this.weather = next;
        weatherMsg = `{C[Weather] ${this.getWeatherDescription()}{x`;
      }
    }

    if (!timeMsg && !weatherMsg) return;

    for (const player of world.players.values()) {
      const room = world.rooms.get(player.roomId);
      if (!room || room.flags.includes('INDOORS')) continue;
      if (player.session.isQuietMode) continue;

      if (timeMsg) player.session.sendLine(`\r\n${timeMsg}`);
      if (weatherMsg) player.session.sendLine(`\r\n${weatherMsg}`);
      sendPrompt(player);
    }
  }
}
