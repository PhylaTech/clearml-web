import {DestroyRef, effect, inject, Signal, signal, untracked} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {chunk} from 'lodash-es';
import {finalize} from 'rxjs/operators';
import {ApiOrganizationService} from '~/business-logic/api-services/organization.service';
import {addTaskStorage, TaskStorage} from './storage.utils';

const MAX_IDS = 1000;

/**
 * Loads the storage size of the given tasks, only the ones that were not loaded before, and keeps them until ids
 * becomes null. Pass null while the sizes are not needed so that nothing is requested.
 */
export function injectTaskStorage(ids: Signal<string[] | null>) {
  const orgApi = inject(ApiOrganizationService);
  const destroyRef = inject(DestroyRef);
  const sizes = signal<TaskStorage>(new Map());
  const failed = signal(false);
  const pending = new Set<string>();

  effect(() => {
    const wanted = ids();
    untracked(() => {
      if (!wanted) {
        sizes.set(new Map());
        failed.set(false);
        return;
      }
      const missing = wanted.filter(id => !sizes().has(id) && !pending.has(id));
      chunk(missing, MAX_IDS).forEach(batch => {
        batch.forEach(id => pending.add(id));
        orgApi.organizationGetStorageStats({ids: batch})
          .pipe(
            takeUntilDestroyed(destroyRef),
            finalize(() => batch.forEach(id => pending.delete(id)))
          )
          .subscribe({
            next: res => sizes.update(known => addTaskStorage(known, res, batch)),
            error: () => failed.set(true),
          });
      });
    });
  });

  return {sizes: sizes.asReadonly(), failed: failed.asReadonly()};
}
