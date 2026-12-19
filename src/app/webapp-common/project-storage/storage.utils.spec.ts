import {OrganizationGetStorageStatsResponse} from '~/business-logic/model/organization/organizationGetStorageStatsResponse';
import {StorageUsage} from '~/business-logic/model/organization/storageUsage';
import {addTaskStorage, getEntityRows, getScopeUsage, getSubProjectRows, hasUsage, sortRows, usageToRow} from './storage.utils';

const usage = (scalars: number, artifacts = 0, count = 1): StorageUsage => ({
  events_count: {scalars: count, plots: 0, logs: 0, debug_samples: 0},
  events_bytes: {scalars, plots: 0, logs: 0, debug_samples: 0},
  metrics_bytes: scalars,
  artifacts_count: artifacts ? 1 : 0,
  artifacts_bytes: artifacts,
  total_bytes: scalars + artifacts,
});
const empty = usage(0, 0, 0);

const res: OrganizationGetStorageStatsResponse = {
  total: usage(60, 30),
  unassigned: usage(5),
  orphaned: empty,
  projects: [
    {id: 'a', name: 'a', own: usage(10), total: usage(40, 30)},
    {id: 'a1', name: 'a/one', parent: 'a', own: usage(20, 30), total: usage(20, 30)},
    {id: 'a2', name: 'a/two', parent: 'a', own: usage(10), total: usage(10)},
    {id: 'b', name: 'b', own: empty, total: empty},
  ],
  entities: [{id: 't1', name: 'task 1', type: 'task', project: 'a1', usage: usage(20, 30)}],
};

describe('storage utils', () => {
  it('tells whether there is anything to show', () => {
    expect(hasUsage(empty)).toBeFalse();
    expect(hasUsage(usage(0, 0, 3))).toBeTrue();
    expect(hasUsage(undefined)).toBeFalse();
  });

  it('uses the workspace total for all projects and the rolled up total for a project', () => {
    expect(getScopeUsage(res, '*').total_bytes).toBe(90);
    expect(getScopeUsage(res, 'a').total_bytes).toBe(70);
  });

  it('lists top level projects, unassigned usage and skips empty rows for all projects', () => {
    expect(getSubProjectRows(res, '*').map(r => [r.name, r.total])).toEqual([['a', 70], ['No project', 5]]);
  });

  it('lists direct sub-projects and the project own usage', () => {
    expect(getSubProjectRows(res, 'a').map(r => [r.name, r.total])).toEqual([
      ['one', 50], ['two', 10], ['Tasks in this project', 10]
    ]);
  });

  it('keeps a row for a project that only has events without bytes', () => {
    expect(usageToRow('x', 'x', usage(0, 0, 3)).events).toBe(3);
  });

  it('adds the project name to entities and sorts rows', () => {
    const rows = getEntityRows(res);
    expect(rows[0].project).toBe('a/one');
    const sorted = sortRows(getSubProjectRows(res, 'a'), 'total', 1);
    expect(sorted.map(r => r.total)).toEqual([10, 10, 50]);
    expect(sortRows(getSubProjectRows(res, 'a'), 'name', -1)[0].name).toBe('two');
  });

  it('adds sizes to the known ones and marks requested tasks without data', () => {
    const known = new Map([['t0', usage(5)]]);
    const next = addTaskStorage(known, {...res, entities: res.entities, missing_ids: ['t2']});
    expect([...next.keys()]).toEqual(['t0', 't2', 't1']);
    expect(next.get('t1').total_bytes).toBe(50);
    expect(next.get('t2')).toBeNull();
    expect(next.get('t0').total_bytes).toBe(5);
    expect(known.size).toBe(1);
  });

  it('treats requested ids that the response does not mention as having no data', () => {
    const next = addTaskStorage(new Map(), {...res, entities: res.entities.slice(0, 1), missing_ids: undefined}, ['t1', 'ghost']);
    expect(next.get('ghost')).toBeNull();
    expect(next.get('t1').total_bytes).toBe(res.entities[0].usage.total_bytes);
  });
});
