import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { CONTINUE_READING_LOCATION_KEY, PLAN_SCROLL_STATE_KEY, Utils } from '../../shared/services/utils.service';
import { BIBLE_BOOKS, FirebaseService, PlanHistoryEntry } from '../../shared/services/firebase.service';
import { OT_END_INDEX } from '../../shared/services/plan-generator.service';
import { AccordionModule } from 'primeng/accordion';
import { CheckboxModule } from 'primeng/checkbox';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { NgClass } from '@angular/common';
import { TagModule } from 'primeng/tag';
import { Router, RouterLink } from '@angular/router';
import { TooltipModule } from 'primeng/tooltip';
import { I18nService } from '../../shared/services/i18n.service';
import { DialogModule } from 'primeng/dialog';
import { take } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReadChapterEntry } from '../../shared/components/read-chapter-entry/read-chapter-entry';

@Component({
  selector: 'app-plans',
  imports: [
    ReactiveFormsModule,
    FormsModule,
    AccordionModule,
    CheckboxModule,
    ButtonModule,
    NgClass,
    TagModule,
    RouterLink,
    TooltipModule,
    DialogModule,
    ReadChapterEntry,
  ],
  templateUrl: './plans.html',
  styleUrl: './plans.scss',
})
export class Plans {
  utils = inject(Utils);
  i18n = inject(I18nService);
  private readonly firebase = inject(FirebaseService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private planScrollRestored = false;

  private localDateStr(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  constructor() {
    effect(() => {
      if (!this.utils.loading() && !this.utils.customPlanConfig()) {
        untracked(() => this.router.navigate(['/plan-builder'], { replaceUrl: true }));
      }
    });

    // Expand favourite weeks on init (once only)
    effect(() => {
      if (this.utils.loading()) return;
      if (this.openWeeksInitialized) return;
      const bookmarked = this.bookmarkedWeeksForPlan();
      untracked(() => {
        const saved = this.restoreSavedPlanScrollState(false);
        const groupedByBook = this.utils.customPlanConfig()?.groupByBook === true;
        this.openWeeks.set(saved && !groupedByBook ? saved.openWeeks : groupedByBook ? [] : bookmarked);
        this.openWeeksInitialized = true;
        if (saved) {
          this.openWeeks.update(openWeeks =>
            openWeeks.includes(saved.targetWeek)
              ? openWeeks
              : [...openWeeks, saved.targetWeek]
          );
          this.restorePlanScroll(saved.targetWeek, saved.targetDay);
        }
      });
    }, { allowSignalWrites: true });

    // Keep history in sync for duplicate-save detection
    this.firebase.getPlanHistory$().pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(entries => {
      this.history.set(entries);
    });
  }

  targetDate = computed(() => {
    const td = this.utils.customPlanConfig()?.targetDate;
    return td ? new Date(td) : null;
  });

  pastDue = computed(() => {
    const target = this.targetDate();
    if (!target) return false;
    return new Date() > target && !this.utils.hasCompletedPlan();
  });

  restartConfirmVisible = signal(false);
  completeConfirmVisible = signal(false);
  savingCompletion = signal(false);
  readonly ignoredChapters = signal<string[]>([]);

  isAlreadySaved = computed(() => {
    const startDate = this.utils.activeStartDate();
    if (!startDate) return false;
    const key = this.localDateStr(startDate);
    return this.history().some(e => e.startDate === key);
  });

  // Plan history
  historyVisible = signal(false);
  historyLoading = signal(false);
  history = signal<PlanHistoryEntry[]>([]);
  expandedHistoryId = signal<string | null>(null);

  showHistory() {
    this.historyLoading.set(true);
    this.historyVisible.set(true);
    this.expandedHistoryId.set(null);
    this.firebase.getPlanHistory$().pipe(take(1)).subscribe(entries => {
      this.history.set(entries);
      this.historyLoading.set(false);
    });
  }

  toggleHistoryBooks(id: string) {
    this.expandedHistoryId.update(current => current === id ? null : id);
  }

  historyBookSummary(books: string[]) {
    const selected = new Set(books);
    const testaments = [
      { label: 'planBuilder.oldTestament', books: BIBLE_BOOKS.slice(0, OT_END_INDEX) },
      { label: 'planBuilder.newTestament', books: BIBLE_BOOKS.slice(OT_END_INDEX) },
    ];
    const missing = BIBLE_BOOKS.filter(book => !selected.has(book.title));
    const hasCompleteTestament = testaments.some(testament =>
      testament.books.every(book => selected.has(book.title))
    );
    if (missing.length === 0 || (!hasCompleteTestament && missing.length < 10)) {
      return [{
        label: 'home.entireBible',
        complete: missing.length === 0,
        except: missing.length > 0,
        books: missing.map(book => book.title),
      }];
    }
    return testaments.map(testament => {
      const included = testament.books.filter(book => selected.has(book.title));
      const excluded = testament.books.filter(book => !selected.has(book.title));
      const except = hasCompleteTestament && excluded.length > 0 && excluded.length < 10;
      return {
        label: testament.label,
        complete: excluded.length === 0,
        except,
        books: excluded.length === 0 ? [] : (except ? excluded : included).map(book => book.title),
      };
    }).filter(testament => testament.complete || testament.books.length > 0);
  }

  daysToComplete(entry: PlanHistoryEntry): number {
    const start = new Date(entry.startDate);
    const end = new Date(entry.endDate);
    return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  }

  weeks = computed(() => this.utils.customPlan());

  completedReadingPortions = computed(() => {
    let portions = 0;

    for (const day of this.weeks().flatMap(plan => plan.days)) {
      if (day.chapters.every((chapter: string) => this.utils.readSet().has(chapter))) {
        portions += this.utils.readingPortionCount(day.chapters);
      }
    }

    return portions;
  });

  totalReadingPortions = computed(() =>
    this.weeks().flatMap(week => week.days)
      .reduce((total, day) => total + this.utils.readingPortionCount(day.chapters), 0)
  );

  currentStatus = computed(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const start = this.utils.activeStartDate() ?? new Date();
    const startNorm = new Date(start);
    startNorm.setHours(0, 0, 0, 0);

    const diffInMs = today.getTime() - startNorm.getTime();
    const elapsedDays =
      Math.round(diffInMs / (1000 * 60 * 60 * 24)) + 1;

    const places = this.utils.customPlanConfig()?.places ?? 1;
    const totalSlots = this.totalReadingPortions();
    const rawDiff = Math.round(this.completedReadingPortions() - elapsedDays * places);
    const clampedDiff = Math.max(-totalSlots, Math.min(totalSlots, rawDiff));

    const absDiff = Math.abs(clampedDiff);
    const fullDays = Math.floor(absDiff / places);
    const remainder = absDiff % places;

    let sign: 1 | -1 | 0;
    if (clampedDiff > 0) sign = 1;
    else if (clampedDiff < 0) sign = -1;
    else sign = 0;

    return {
      sign,
      days: fullDays,
      numerator: remainder,
      denominator: places,
    };
  });

  statusLabel = computed(() => {
    const s = this.currentStatus();
    if (s.sign === 0) return '';
    let label = `${s.days}`;
    if (s.numerator > 0) {
      label += ` + (${s.numerator}/${s.denominator})`;
    }
    return label;
  });

  openWeeks = signal<number[]>([]);
  private readonly lastNavigatedWeek = signal(0);
  private openWeeksInitialized = false;

  onWeeksChange(event: unknown) {
    const nextOpenWeeks = event as number[];
    const previousOpenWeeks = this.openWeeks();
    const newlyOpenedWeek = nextOpenWeeks.find(
      week => !previousOpenWeeks.includes(week)
    );

    this.openWeeks.set(nextOpenWeeks);

    if (newlyOpenedWeek !== undefined) {
      this.centerFirstUnreadDay(newlyOpenedWeek);
    }
  }

  private centerFirstUnreadDay(weekNumber: number): void {
    const week = this.weeks().find(item => item.week === weekNumber);
    if (!week) return;

    let lastReadDayIndex = -1;
    const firstUnreadDayIndex = week.days.findIndex((day, index) => {
      const isRead = day.chapters.every(chapter =>
        this.utils.isChapterRead(chapter)
      );
      if (isRead) lastReadDayIndex = index;
      return !isRead;
    });

    let targetDayIndex = week.days.findIndex((day, index) =>
      index > lastReadDayIndex
      && !day.chapters.every(chapter => this.utils.isChapterRead(chapter))
    );
    if (targetDayIndex < 0) targetDayIndex = firstUnreadDayIndex;
    if (targetDayIndex < 0) return;

    let attempts = 0;
    const centerAfterExpansion = () => {
      requestAnimationFrame(() => {
        const dayElement = document.getElementById(`day-${weekNumber}-${targetDayIndex}`);
        if (!dayElement) {
          if (attempts++ < 20) {
            setTimeout(centerAfterExpansion, 50);
          }
          return;
        }

        dayElement.scrollIntoView({ block: 'center', behavior: 'smooth' });

        setTimeout(() => {
          dayElement.scrollIntoView({ block: 'center', behavior: 'auto' });
        }, 350);
      });
    };

    centerAfterExpansion();
  }

  bookmarkedWeeksForPlan = computed(() => {
    return [...this.utils.favouriteWeeks()].sort((a, b) => a - b);
  });

  addWeekToOpen(week: number) {
    if (!this.openWeeks().includes(week)) {
      this.openWeeks.update((weeks) => [...weeks, week]);
    }
  }

  goToDay(dayIndex: number , tab: {week: number}) {
    this.savePlanScrollState(tab.week, dayIndex);
    this.router.navigate(['/day'], { queryParams: { day: dayIndex, week: tab.week } });
  }

  private afterRender(fn: () => void) {
    requestAnimationFrame(() => requestAnimationFrame(fn));
  }

  hasTargetWeek = computed(() => {
    if (this.bookmarkedWeeksForPlan().length > 0) return true;
    return this.weeks().some((w) => this.utils.countDaysReadInAWeek(w) < w.days.length);
  });

  goToNextTargetWeek(): void {
    const savedLocation = this.getContinueReadingLocation();
    if (savedLocation) {
      this.openWeeks.update(weeks =>
        weeks.includes(savedLocation.targetWeek) ? weeks : [...weeks, savedLocation.targetWeek]
      );
      this.scrollToDay(savedLocation.targetWeek, savedLocation.targetDay);
      return;
    }

    const bookmarked = this.bookmarkedWeeksForPlan();

    if (bookmarked.length) {
      const last = this.lastNavigatedWeek();
      const nextWeek = bookmarked.find((w) => w > last) ?? bookmarked[0];
      this.scrollToWeek(nextWeek);
      return;
    }

    const allWeeks = this.weeks();

    const firstStarted = allWeeks.find((w) => {
      const read = this.utils.countDaysReadInAWeek(w);
      return read > 0 && read < w.days.length;
    });

    if (firstStarted) {
      this.scrollToWeek(firstStarted.week);
      return;
    }

    const firstUnstarted = allWeeks.find(
      (w) => this.utils.countDaysReadInAWeek(w) === 0
    );

    if (firstUnstarted) {
      this.scrollToWeek(firstUnstarted.week);
    }
  }

  private scrollToWeek(weekNumber: number): void {
    this.lastNavigatedWeek.set(weekNumber);

    this.afterRender(() => {
      const el = document.getElementById(`week-${weekNumber}`);
      if (!el) return;

      const y = el.getBoundingClientRect().top + window.scrollY - 60;
      window.scrollTo({ top: y, behavior: 'smooth' });
    });
  }

  scrollToTop(): void {
    this.lastNavigatedWeek.set(0);

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  }

  private scrollToDay(targetWeek: number, targetDay: number): void {
    if (typeof window === 'undefined') return;

    let attempts = 0;
    const centerTarget = () => {
      requestAnimationFrame(() => {
        const dayElement = document.getElementById(`day-${targetWeek}-${targetDay}`);
        if (!dayElement || dayElement.getBoundingClientRect().height === 0) {
          if (attempts++ < 60) setTimeout(centerTarget, 50);
          return;
        }

        const rect = dayElement.getBoundingClientRect();
        const targetTop = window.scrollY + rect.top - (window.innerHeight - rect.height) / 2;
        window.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      });
    };

    this.afterRender(centerTarget);
  }

  private getContinueReadingLocation(): { targetWeek: number; targetDay: number } | null {
    if (typeof sessionStorage === 'undefined') return null;

    const chapter = sessionStorage.getItem(CONTINUE_READING_LOCATION_KEY);
    if (!chapter) return null;

    const location = this.findChapterLocation(chapter);
    if (!location) sessionStorage.removeItem(CONTINUE_READING_LOCATION_KEY);
    return location;
  }

  private saveContinueReadingLocation(chapter: string): void {
    if (typeof sessionStorage === 'undefined' || !this.findChapterLocation(chapter)) return;
    sessionStorage.setItem(CONTINUE_READING_LOCATION_KEY, chapter);
  }

  private savePlanScrollState(targetWeek?: number, targetDay?: number): void {
    if (typeof window === 'undefined' || typeof sessionStorage === 'undefined') return;
    const target = targetWeek !== undefined && targetDay !== undefined
      ? { targetWeek, targetDay }
      : this.findFirstPlanLocation();
    sessionStorage.setItem(PLAN_SCROLL_STATE_KEY, JSON.stringify({
      openWeeks: this.openWeeks(),
      ...target,
    }));
  }

  private findFirstPlanLocation(): { targetWeek: number; targetDay: number } {
    for (const week of this.weeks()) {
      if (week.days.length > 0) {
        return { targetWeek: week.week, targetDay: 0 };
      }
    }
    return { targetWeek: 0, targetDay: 0 };
  }

  private findChapterLocation(chapter: string): { targetWeek: number; targetDay: number } | null {
    for (const week of this.weeks()) {
      const dayIndex = week.days.findIndex(day => day.chapters.includes(chapter));
      if (dayIndex >= 0) return { targetWeek: week.week, targetDay: dayIndex };
    }
    return null;
  }

  private restoreSavedPlanScrollState(updateOpenWeeks: boolean): {
    openWeeks: number[];
    targetWeek: number;
    targetDay: number;
  } | null {
    if (typeof sessionStorage === 'undefined') return null;
    try {
      const saved = sessionStorage.getItem(PLAN_SCROLL_STATE_KEY);
      if (!saved) return null;
      const state = JSON.parse(saved) as {
        openWeeks: number[];
        targetWeek: number;
        targetDay: number;
      };
      if (!Array.isArray(state.openWeeks)
        || typeof state.targetWeek !== 'number'
        || typeof state.targetDay !== 'number') return null;
      if (updateOpenWeeks) this.openWeeks.set(state.openWeeks);
      return state;
    } catch {
      return null;
    }
  }

  private restorePlanScroll(targetWeek: number, targetDay: number): void {
    if (this.planScrollRestored || typeof window === 'undefined') return;
    this.planScrollRestored = true;

    let attempts = 0;
    const centerTarget = () => {
      requestAnimationFrame(() => {
        const dayElement = document.getElementById(`day-${targetWeek}-${targetDay}`);
        if (!dayElement || dayElement.getBoundingClientRect().height === 0) {
          if (attempts++ < 60) setTimeout(centerTarget, 50);
          else sessionStorage.removeItem(PLAN_SCROLL_STATE_KEY);
          return;
        }

        const center = () => {
          const rect = dayElement.getBoundingClientRect();
          const targetTop = window.scrollY + rect.top - (window.innerHeight - rect.height) / 2;
          window.scrollTo({ top: Math.max(0, targetTop), behavior: 'auto' });
        };

        center();
        setTimeout(center, 250);
        setTimeout(() => {
          center();
          sessionStorage.removeItem(PLAN_SCROLL_STATE_KEY);
        }, 700);
      });
    };

    centerTarget();
  }

  async removeBookmark(tab: { week: number }) {
    this.utils.favouriteWeeks.update(weeks => weeks.filter(w => w !== tab.week));
    await this.firebase.deleteFavouriteWeek(tab.week);
  }

  async addBookmark(tab: { week: number }) {
    if (!this.utils.favouriteWeeks().includes(tab.week)) {
      this.utils.favouriteWeeks.update(weeks => [...weeks, tab.week]);
    }
    await this.firebase.addFavouriteWeek(tab.week);
  }

  async toggleDay(event: Event, chapters: string[]) {
    event.stopPropagation();
    await this.utils.setEntireDayRead(chapters);
  }

  toggleChapter(event: Event, chapter: string) {
    event.stopPropagation();
    this.utils.toggleChapterRead(chapter);
  }

  readChapter(chapter: string) {
    const location = this.findChapterLocation(chapter);
    this.saveContinueReadingLocation(chapter);
    this.savePlanScrollState(location?.targetWeek, location?.targetDay);
    this.router.navigate(['/reader'], { queryParams: { chapter, source: 'plan' } });
  }

  readFirstUnread(chapters: string[], dayIndex: number, tab: {week: number}) {
    this.savePlanScrollState(tab.week, dayIndex);
    const first = chapters.find(ch => !this.utils.isChapterRead(ch)) ?? chapters[0];
    this.readChapter(first);
  }

  goToChapterNotes(chapter: string) {
    const location = this.findChapterLocation(chapter);
    this.savePlanScrollState(location?.targetWeek, location?.targetDay);
    this.router.navigate(['/day'], { queryParams: { chapter } });
  }


  async confirmComplete() {
    this.completeConfirmVisible.set(false);

    if (this.isAlreadySaved()) {
      return;
    }

    this.savingCompletion.set(true);

    const allChapters = this.weeks().flatMap(w => w.days.flatMap(d => d.chapters));
    const totalChapters = allChapters.reduce(
      (total, chapter) => total + this.utils.chapterPortionCount(chapter),
      0
    );
    const chaptersRead = allChapters.reduce(
      (total, chapter) => total + (this.utils.isChapterRead(chapter) ? this.utils.chapterPortionCount(chapter) : 0),
      0
    );
    const startDate = this.utils.activeStartDate();

    if (totalChapters > 0) {
      const config = this.utils.customPlanConfig();
      await this.firebase.savePlanHistory({
        planName: 'Personalizat',
        startDate: startDate ? this.localDateStr(startDate) : '',
        endDate: this.localDateStr(new Date()),
        chaptersRead,
        totalChapters,
        completionPercentage: Math.round(chaptersRead / totalChapters * 100),
        books: config?.books ?? [],
        days: config?.days,
        places: config?.places,
        ...(config?.excludeCategories?.length ? { excludeCategories: config.excludeCategories } : {}),
      }).catch(() => {});
    }

    this.savingCompletion.set(false);
  }

  async confirmRestart() {
    this.restartConfirmVisible.set(false);

    this.firebase.resetProgress()
      .then(async () => {
        this.utils.readSet.set(new Set());
        this.utils.favouriteWeeks.set([]);
        this.utils.startDate.set(null);
        this.utils.months.set(null);
        this.utils.customPlanConfig.set(null);
        await this.firebase.deleteCustomPlanConfig();
        this.router.navigate(['/plan-builder']);
      })
      .catch(err => alert('Error: ' + err.message));
  }
}