import type { LiveItem } from './Entities.js';

export interface StackedItemEntry {
  representative: LiveItem;
  count: number;
  displayText: string;
  floorText: string;
}

function getItemStackSignature(item: LiveItem): string {
  // Never stack containers that hold items or gold
  if (item.itemType === 'CONTAINER' || (item.contents && item.contents.length > 0) || (item.gold ?? 0) > 0) {
    return `unique_${Math.random()}`;
  }

  // Sort property keys for deterministic comparison
  const propKeys = Object.keys(item.properties).sort();
  const normalizedProps: Record<string, unknown> = {};
  for (const k of propKeys) {
    normalizedProps[k] = item.properties[k];
  }

  return `${item.templateId}|${item.itemType}|${item.wearSlot ?? ''}|${item.setName ?? ''}|${item.shortDesc}|${JSON.stringify(normalizedProps)}`;
}

export function groupItemsForDisplay(items: LiveItem[]): StackedItemEntry[] {
  const map = new Map<string, StackedItemEntry>();

  for (const item of items) {
    const sig = getItemStackSignature(item);
    const existing = map.get(sig);
    if (existing) {
      existing.count += 1;
      existing.displayText = `{C(${existing.count}){x ${existing.representative.shortDesc}`;
      existing.floorText = `{C(${existing.count}){x ${existing.representative.longDesc}`;
    } else {
      map.set(sig, {
        representative: item,
        count: 1,
        displayText: item.shortDesc,
        floorText: item.longDesc,
      });
    }
  }

  return Array.from(map.values());
}
