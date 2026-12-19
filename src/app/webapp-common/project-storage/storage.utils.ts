import {OrganizationGetStorageStatsResponse} from '~/business-logic/model/organization/organizationGetStorageStatsResponse';
import {StorageUsage} from '~/business-logic/model/organization/storageUsage';
import {StorageUsageByType} from '~/business-logic/model/organization/storageUsageByType';

export type StorageCategory = keyof StorageUsageByType | 'artifacts';

export const STORAGE_CATEGORIES: {id: StorageCategory; label: string; color: string}[] = [
  {id: 'scalars', label: 'Scalars', color: 'var(--color-primary)'},
  {id: 'plots', label: 'Plots', color: '#ff8a15'},
  {id: 'logs', label: 'Logs', color: '#a4a1fb'},
  {id: 'debug_samples', label: 'Debug samples', color: 'var(--color-running)'},
  {id: 'artifacts', label: 'Artifacts', color: '#d6409f'},
];

export interface StorageRow extends Record<StorageCategory, number> {
  id: string;
  name: string;
  project?: string;
  projectId?: string;
  type?: 'task' | 'model';
  shortId: string;
  total: number;
  events: number;
}

export const usageToRow = (
  id: string,
  name: string,
  usage: StorageUsage,
  extra: Partial<StorageRow> = {}
): StorageRow => ({
  id,
  name,
  shortId: id.slice(0, 8),
  ...extra,
  scalars: usage.events_bytes.scalars,
  plots: usage.events_bytes.plots,
  logs: usage.events_bytes.logs,
  debug_samples: usage.events_bytes.debug_samples,
  artifacts: usage.artifacts_bytes,
  total: usage.total_bytes,
  events: Object.values(usage.events_count).reduce((sum, count) => sum + count, 0),
});

const basename = (name: string) => name.split('/').at(-1);

/**
 * The usage the page is about: the selected project with its sub-projects, or the whole workspace for all projects.
 */
export const getScopeUsage = (res: OrganizationGetStorageStatsResponse, projectId: string): StorageUsage =>
  projectId && projectId !== '*' ? res.projects.find(p => p.id === projectId)?.total : res.total;

/**
 * One row per direct sub-project, plus a row for what sits directly in the project (or, for all projects,
 * what is in no project or belongs to deleted tasks). Rows without any usage are left out.
 */
export const getSubProjectRows = (res: OrganizationGetStorageStatsResponse, projectId: string): StorageRow[] => {
  const root = !projectId || projectId === '*';
  const rows = res.projects
    .filter(p => root ? !p.parent : p.parent === projectId)
    .map(p => usageToRow(p.id, basename(p.name), p.total));
  const ownUsage = res.projects.find(p => p.id === projectId)?.own;
  const own = root ?
    [
      usageToRow('unassigned', 'No project', res.unassigned),
      usageToRow('orphaned', 'Deleted tasks', res.orphaned)
    ] :
    ownUsage ? [usageToRow('own', 'Tasks in this project', ownUsage)] : [];
  return [...rows, ...own].filter(row => row.total > 0 || row.events > 0);
};

export const getEntityRows = (res: OrganizationGetStorageStatsResponse): StorageRow[] => {
  const names = new Map(res.projects.map(p => [p.id, p.name]));
  return res.entities.map(e => usageToRow(e.id, e.name, e.usage, {
    project: names.get(e.project) ?? '',
    projectId: e.project,
    type: e.type,
  }));
};

export const sortRows = (rows: StorageRow[], field: keyof StorageRow, order: 1 | -1): StorageRow[] =>
  [...rows].sort((a, b) => {
    const [x, y] = [a[field], b[field]];
    return order * (typeof x === 'string' ? x.localeCompare(y as string) : (x as number) - (y as number));
  });

export const hasUsage = (usage: StorageUsage): boolean =>
  !!usage && (usage.total_bytes > 0 || Object.values(usage.events_count).some(count => count > 0));

/** Sizes by task id. A null size means nothing is stored for the task. */
export type TaskStorage = ReadonlyMap<string, StorageUsage | null>;

/** Requested ids that the response neither returns nor lists as missing count as having no data, not as pending. */
export const addTaskStorage = (known: TaskStorage, res: OrganizationGetStorageStatsResponse, requested: string[] = []): TaskStorage =>
  new Map([
    ...known,
    ...requested.map((id): [string, null] => [id, null]),
    ...(res.missing_ids ?? []).map((id): [string, null] => [id, null]),
    ...res.entities.map((e): [string, StorageUsage] => [e.id, e.usage]),
  ]);
