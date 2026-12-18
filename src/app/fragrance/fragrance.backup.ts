import { Fragrance, FragranceData, createFragrance, toFragranceData } from './fragrance.model';
import { ComparisonHistory, filterHistory } from './fragrance.comparisons';

const BACKUP_APP: string = 'fragrance-collection';
const BACKUP_VERSION: number = 3;

export type CollectionImport =
  | { items: Fragrance[]; comparisons: ComparisonHistory }
  | { items: FragranceData[]; comparisons?: undefined };

export type BackupReadResult = ({ ok: true } & CollectionImport) | { ok: false; error: string };

export function createBackup(
  items: readonly Fragrance[],
  comparisons: ComparisonHistory,
  now: Date = new Date(),
): string {
  return JSON.stringify(
    {
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      exportedAt: now.toISOString(),
      items,
      comparisons,
    },
    null,
    2,
  );
}

/** `fragrances-YYYY-MM-DD.json`, using the local date. */
export function backupFileName(now: Date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `fragrances-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

export function readBackup(text: string): BackupReadResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' };
  }

  const record: Record<string, unknown> = isRecord(value) ? value : {};
  const rawItems: unknown = Array.isArray(value) ? value : record['items'];
  if (!Array.isArray(rawItems)) {
    return { ok: false, error: 'This file is not a fragrance backup.' };
  }

  const version: unknown = record['version'];
  if (typeof version === 'number' && version > BACKUP_VERSION) {
    return { ok: false, error: 'This backup was made by a newer version of the app.' };
  }

  if (version === BACKUP_VERSION) {
    return readCollection(rawItems, record['comparisons']);
  }
  if (version !== undefined && version !== 1 && version !== 2) {
    return { ok: false, error: 'Invalid backup version.' };
  }

  const items: FragranceData[] = rawItems.map(toFragranceData).filter((item) => item !== null);
  if (items.length === 0) {
    return { ok: false, error: 'No fragrances found in this file.' };
  }

  return { ok: true, items };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function readCollection(rawItems: unknown[], history: unknown): BackupReadResult {
  const ids: Set<string> = new Set();
  const items: Fragrance[] = [];
  for (const raw of rawItems) {
    const item: Record<string, unknown> = isRecord(raw) ? raw : {};
    const id: unknown = item['id'];
    const data: FragranceData | null =
      typeof item['name'] === 'string' ? toFragranceData(item) : null;
    if (
      !data ||
      typeof id !== 'string' ||
      !id.trim() ||
      ids.has(id) ||
      item['status'] !== data.status ||
      item['grandmaStatus'] !== data.grandmaStatus ||
      item['line'] !== data.line
    ) {
      return { ok: false, error: 'This backup contains invalid fragrances or duplicate IDs.' };
    }
    ids.add(id);
    items.push(createFragrance(data, id));
  }

  const times: unknown = isRecord(history) ? history['lastCompared'] : null;
  const pairs: unknown = isRecord(history) ? history['pairs'] : null;
  if (!items.length) {
    return { ok: false, error: 'No fragrances found in this file.' };
  }
  if (isRecord(times) && Array.isArray(pairs)) {
    const comparisons: ComparisonHistory = filterHistory(ids, times, pairs);
    if (
      comparisons.pairs.length === pairs.length &&
      Object.keys(comparisons.lastCompared).length === Object.keys(times).length
    ) {
      return { ok: true, items, comparisons };
    }
  }
  return {
    ok: false,
    error: 'Invalid Refine history. Check the comparison data and fragrance IDs.',
  };
}

// В старых файлах нет ID. Совпадение имени надёжно только без дублей в обоих списках.
export function matchLegacyItems(
  items: readonly FragranceData[],
  current: readonly Fragrance[],
): Fragrance[] {
  const ids: Map<string, string | undefined> = new Map();
  for (const { id, name } of current) {
    ids.set(name, ids.has(name) ? undefined : id);
  }
  const names: Set<string> = new Set();
  for (const { name } of items) {
    if (names.has(name)) {
      ids.delete(name);
    }
    names.add(name);
  }
  return items.map((item) => createFragrance(item, ids.get(item.name)));
}
