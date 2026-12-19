import {ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked, WritableSignal} from '@angular/core';
import {rxResource} from '@angular/core/rxjs-interop';
import {HttpErrorResponse} from '@angular/common/http';
import {Store} from '@ngrx/store';
import {injectQueryParams} from 'ngxtension/inject-query-params';
import {PrimeTemplate} from 'primeng/api';
import {of} from 'rxjs';
import {MatIconModule} from '@angular/material/icon';
import {DatePipe, DecimalPipe} from '@angular/common';
import {RouterLink} from '@angular/router';
import {HeaderMenuService} from '~/shared/services/header-menu.service';
import {ApiOrganizationService} from '~/business-logic/api-services/organization.service';
import {selectIsDeepMode, selectSelectedProject} from '@common/core/reducers/projects.reducer';
import {setBreadcrumbsOptions} from '@common/core/actions/projects.actions';
import {activeLoader, deactivateLoader} from '@common/core/actions/layout.actions';
import {TableComponent} from '@common/shared/ui-components/data/table/table.component';
import {
  TableFilterSortComponent
} from '@common/shared/ui-components/data/table/table-filter-sort/table-filter-sort.component';
import {ColHeaderTypeEnum, ISmCol, TABLE_SORT_ORDER, TableSortOrderEnum} from '@common/shared/ui-components/data/table/table.consts';
import {
  ShowTooltipIfEllipsisDirective
} from '@common/shared/ui-components/indicators/tooltip/show-tooltip-if-ellipsis.directive';
import {TooltipDirective} from '@common/shared/ui-components/indicators/tooltip/tooltip.directive';
import {StorageIndex} from '~/business-logic/model/organization/storageIndex';
import {FileSizePipe, fileSizeConfigStorage} from '@common/shared/pipes/filesize.pipe';
import {
  getEntityRows,
  hasUsage,
  getScopeUsage,
  getSubProjectRows,
  sortRows,
  STORAGE_CATEGORIES,
  StorageRow,
} from '@common/project-storage/storage.utils';

interface SortState {
  field: keyof StorageRow;
  order: TableSortOrderEnum;
}

const sizeCols = (width: string, debugWidth = width): ISmCol[] => [
  ...STORAGE_CATEGORIES.map(({id, label}) => ({
    id,
    header: label.toUpperCase(),
    style: {width: id === 'debug_samples' ? debugWidth : width, minWidth: '130px'}
  })),
  {id: 'total', header: 'TOTAL', style: {width, minWidth: '130px'}},
].map(col => ({...col, headerType: ColHeaderTypeEnum.sortFilter, sortable: true}));

@Component({
  selector: 'sm-storage-page',
  templateUrl: './storage-page.component.html',
  styleUrl: './storage-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatIconModule,
    DatePipe,
    DecimalPipe,
    RouterLink,
    TableComponent,
    PrimeTemplate,
    TableFilterSortComponent,
    FileSizePipe,
    TooltipDirective,
    ShowTooltipIfEllipsisDirective,
  ],
})
export class StoragePageComponent {
  private readonly contextMenuService = inject(HeaderMenuService);
  private readonly store = inject(Store);
  private readonly orgService = inject(ApiOrganizationService);
  private readonly archive = injectQueryParams('archive');

  protected readonly fileSizeConfigStorage = fileSizeConfigStorage;
  protected readonly categories = STORAGE_CATEGORIES;
  protected readonly projectCols: ISmCol[] = [
    {id: 'name', header: 'PROJECT', style: {width: '28%'}, headerType: ColHeaderTypeEnum.sortFilter, sortable: true},
    ...sizeCols('12%'),
  ];
  protected readonly taskCols: ISmCol[] = [
    {id: 'name', header: 'TASK', style: {width: '22%'}, headerType: ColHeaderTypeEnum.sortFilter, sortable: true},
    {id: 'project', header: 'PROJECT', style: {width: '15%'}, headerType: ColHeaderTypeEnum.sortFilter, sortable: true},
    ...sizeCols('10%', '13%'),
  ];

  protected project = this.store.selectSignal(selectSelectedProject);
  protected isDeep = this.store.selectSignal(selectIsDeepMode);
  protected allProjects = computed(() => !this.project() || this.project().id === '*');
  private projectId = computed(() => this.project()?.id);

  protected projectSort = signal<SortState>({field: 'total', order: TABLE_SORT_ORDER.DESC});
  protected taskSort = signal<SortState>({field: 'total', order: TABLE_SORT_ORDER.DESC});

  protected data = rxResource({
    params: () => this.projectId(),
    stream: ({params: projectId}) => projectId ?
      this.orgService.organizationGetStorageStats({
        ...(projectId !== '*' && {project: projectId}),
        top_entities: 10,
      }) :
      of(null),
  });

  // servers without organization.get_storage_stats answer 404
  protected unsupported = computed(() => (this.data.error() as HttpErrorResponse)?.status === 404);
  protected scope = computed(() => this.data.value() && getScopeUsage(this.data.value(), this.projectId()));
  protected noData = computed(() => !hasUsage(this.scope()));
  protected share = computed(() => {
    const workspace = this.data.value()?.total.total_bytes;
    return workspace ? Math.round(this.scope().total_bytes / workspace * 100) : 0;
  });
  protected breakdown = computed(() => this.scope() && this.categories.map(({id, label, color}) => {
    const bytes = id === 'artifacts' ? this.scope().artifacts_bytes : this.scope().events_bytes[id];
    return {
      label,
      bytes,
      percent: this.scope().total_bytes ? bytes / this.scope().total_bytes * 100 : 0,
      color,
    };
  }));
  protected projectRows = computed(() => {
    const sort = this.projectSort();
    return this.data.value() ? sortRows(getSubProjectRows(this.data.value(), this.projectId()), sort.field, sort.order) : [];
  });
  protected taskRows = computed(() => {
    const sort = this.taskSort();
    return this.data.value() ? sortRows(getEntityRows(this.data.value()), sort.field, sort.order) : [];
  });
  protected deletedEvents = computed(() =>
    Object.values<StorageIndex>(this.data.value()?.indices ?? {}).reduce((sum, index) => sum + index.deleted_docs, 0)
  );

  constructor() {
    effect(() => {
      if (this.projectId()) {
        untracked(() => this.contextMenuService.setupProjectHeaderTabs('storage', this.projectId(), this.archive() === 'true'));
      }
    });

    effect(() => {
      this.store.dispatch(
        setBreadcrumbsOptions({
          breadcrumbOptions: {
            showProjects: !!this.project(),
            featureBreadcrumb: {
              name: 'PROJECTS',
              url: 'projects'
            },
            ...(this.isDeep() && this.project()?.id !== '*' && {
              subFeatureBreadcrumb: {
                name: 'All Tasks'
              }
            }),
            projectsOptions: {
              basePath: 'projects',
              filterBaseNameWith: null,
              compareModule: null,
              showSelectedProject: this.project()?.id !== '*',
              ...(this.project() && {
                selectedProjectBreadcrumb: {
                  name: this.project()?.id === '*' ? 'All Tasks' : this.project()?.basename,
                  url: `projects/${this.project()?.id}/projects`
                }
              })
            }
          }
        })
      );
    });

    effect(() => {
      this.store.dispatch(this.data.isLoading() ? activeLoader('project storage') : deactivateLoader('project storage'));
    });
  }

  protected sortOrder(sort: SortState) {
    return {[sort.field]: {index: 0, field: sort.field, order: sort.order}};
  }

  protected sortChanged(state: WritableSignal<SortState>, field: string) {
    const current = state();
    state.set({
      field: field as keyof StorageRow,
      order: current.field === field ? (current.order === TABLE_SORT_ORDER.ASC ? TABLE_SORT_ORDER.DESC : TABLE_SORT_ORDER.ASC) : TABLE_SORT_ORDER.DESC,
    });
  }
}
