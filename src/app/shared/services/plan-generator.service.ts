import { Injectable } from '@angular/core';
import { BIBLE_BOOKS } from './firebase.service';
import { IPlan } from '../models/plan.model';
import BibleWithVerses from '../../../assets/jsons/biblia_ro_capitole_cu_versete_complete.json';

export const OT_END_INDEX = 39; // indices 0–38 are OT

export interface CustomPlanConfig {
  books: string[];
  days: number;
  places?: number;
  groupByBook?: boolean;
  startDate?: string;
  targetDate?: string;
  excludeCategories?: string[];
}

export type ExclusionCategory = 'genealogies' | 'law' | 'land' | 'tabernacle' | 'prophecies' | 'serviceAndArmy';

export const EXCLUSION_CATEGORIES: Record<ExclusionCategory, Set<string>> = {
  genealogies: new Set([
    'Geneza 5', 'Geneza 10', 'Geneza 36', 'Geneza 46',
    'Numeri 1', 'Numeri 2', 'Numeri 3', 'Numeri 4', 'Numeri 7', 'Numeri 26', 'Numeri 33',
    '1 Cronici 1', '1 Cronici 2', '1 Cronici 3', '1 Cronici 4', '1 Cronici 5',
    '1 Cronici 6', '1 Cronici 7', '1 Cronici 8', '1 Cronici 9',
    'Ezra 2', 'Ezra 8', 'Neemia 7', 'Neemia 11', 'Neemia 12',
  ]),
  law: new Set([
    'Leviticul 1', 'Leviticul 2', 'Leviticul 3', 'Leviticul 4', 'Leviticul 5',
    'Leviticul 6', 'Leviticul 7', 'Leviticul 11', 'Leviticul 12', 'Leviticul 13',
    'Leviticul 14', 'Leviticul 15', 'Leviticul 21', 'Leviticul 22',
    'Numeri 5', 'Numeri 6', 'Numeri 15', 'Numeri 18', 'Numeri 19',
    'Numeri 28', 'Numeri 29', 'Numeri 30',
  ]),
  land: new Set([
    'Iosua 12', 'Iosua 13', 'Iosua 14', 'Iosua 15', 'Iosua 16',
    'Iosua 17', 'Iosua 18', 'Iosua 19', 'Iosua 20', 'Iosua 21',
  ]),
  tabernacle: new Set([
    'Exodul 25', 'Exodul 26', 'Exodul 27', 'Exodul 28', 'Exodul 29', 'Exodul 30', 'Exodul 31',
    'Exodul 35', 'Exodul 36', 'Exodul 37', 'Exodul 38', 'Exodul 39', 'Exodul 40',
    '1 Împărați 6', '1 Împărați 7',
    '2 Cronici 3', '2 Cronici 4',
    'Ezechiel 40', 'Ezechiel 41', 'Ezechiel 42', 'Ezechiel 43', 'Ezechiel 44',
    'Ezechiel 45', 'Ezechiel 46', 'Ezechiel 47', 'Ezechiel 48',
  ]),
  prophecies: new Set([
    'Isaia 13', 'Isaia 14', 'Isaia 15', 'Isaia 16', 'Isaia 17', 'Isaia 18',
    'Isaia 19', 'Isaia 20', 'Isaia 21', 'Isaia 22', 'Isaia 23',
    'Ieremia 46', 'Ieremia 47', 'Ieremia 48', 'Ieremia 49', 'Ieremia 50', 'Ieremia 51',
    'Ezechiel 25', 'Ezechiel 26', 'Ezechiel 27', 'Ezechiel 28',
    'Ezechiel 29', 'Ezechiel 30', 'Ezechiel 31', 'Ezechiel 32',
  ]),
  serviceAndArmy: new Set([
    '1 Cronici 23', '1 Cronici 24', '1 Cronici 25', '1 Cronici 26', '1 Cronici 27',
    'Numeri 31',
    '2 Cronici 31',
  ]),
};

/** Verse count lookup: "Geneza 1" → 31 */
const VERSE_MAP: Record<string, number> = {};
for (const book of BibleWithVerses) {
  for (const ch of book.chapters) {
    VERSE_MAP[ch.chapter] = ch.verses;
  }
}

export function getVerseCount(chapterLabel: string): number {
  return VERSE_MAP[chapterLabel] ?? 0;
}

export function getVersePortionWeight(verseCount: number, versesPerPortion: number): number {
  if (verseCount <= 0) return 0;
  if (versesPerPortion <= 0) return 1;
  const portions = verseCount / versesPerPortion;
  return portions >= 1 ? Math.max(1, Math.round(portions)) : portions;
}

export function getChapterPortionCount(verseCount: number, versesPerPortion: number): number {
  if (verseCount <= 0 || versesPerPortion <= 0) return 1;
  return Math.max(1, Math.round(verseCount / versesPerPortion));
}

export function partitionChaptersByVerseCount(chapters: string[], days: number): string[][] {
  if (chapters.length === 0) return [];

  const dayCount = Math.min(Math.floor(days), chapters.length);
  if (dayCount <= 1) return [[...chapters]];

  const prefixVerses = new Array<number>(chapters.length + 1);
  prefixVerses[0] = 0;
  for (let i = 0; i < chapters.length; i++) {
    prefixVerses[i + 1] = prefixVerses[i] + getVerseCount(chapters[i]);
  }

  const targetVerses = prefixVerses[chapters.length] / dayCount;
  const costs = Array.from({ length: dayCount + 1 }, () =>
    new Array<number>(chapters.length + 1).fill(Infinity)
  );
  const previousEnds = Array.from({ length: dayCount + 1 }, () =>
    new Array<number>(chapters.length + 1).fill(-1)
  );
  costs[0][0] = 0;

  for (let daysUsed = 1; daysUsed <= dayCount; daysUsed++) {
    const minEnd = daysUsed;
    const maxEnd = chapters.length - (dayCount - daysUsed);
    for (let end = minEnd; end <= maxEnd; end++) {
      for (let start = daysUsed - 1; start < end; start++) {
        const previousCost = costs[daysUsed - 1][start];
        if (!Number.isFinite(previousCost)) continue;

        const verses = prefixVerses[end] - prefixVerses[start];
        const difference = verses - targetVerses;
        const cost = previousCost + difference * difference;
        if (cost < costs[daysUsed][end]) {
          costs[daysUsed][end] = cost;
          previousEnds[daysUsed][end] = start;
        }
      }
    }
  }

  const partitions: string[][] = [];
  let end = chapters.length;
  for (let daysUsed = dayCount; daysUsed > 0; daysUsed--) {
    const start = previousEnds[daysUsed][end];
    partitions.push(chapters.slice(start, end));
    end = start;
  }

  return partitions.reverse();
}

@Injectable({ providedIn: 'root' })
export class PlanGeneratorService {

  /** Generate an IPlan[] from a user-defined config */
  generate(config: CustomPlanConfig): IPlan[] {
    const selectedBooks = this.gatherBooks(config.books, config.excludeCategories);
    const totalDays = config.days * (config.places ?? 1);
    if (selectedBooks.length === 0 || totalDays <= 0) return [];

    if (config.groupByBook) {
      return this.groupByBook(selectedBooks, totalDays);
    }

    const days = this.distributeByBookProportion(selectedBooks, totalDays);
    return this.groupIntoWeeks(days);
  }

  /** Gather selected books with their chapters in canonical order */
  private gatherBooks(selectedTitles: string[], excludeCategories?: string[]): { title: string; chapters: string[] }[] {
    const set = new Set(selectedTitles);
    const excluded = this.buildExcludedSet(excludeCategories);
    return BIBLE_BOOKS
      .filter(b => set.has(b.title))
      .map(b => ({ title: b.title, chapters: b.chapters.filter(ch => !excluded.has(ch)) }))
      .filter(b => b.chapters.length > 0);
  }

  private buildExcludedSet(categories?: string[]): Set<string> {
    if (!categories || categories.length === 0) return new Set();
    const excluded = new Set<string>();
    for (const cat of categories) {
      const chapters = EXCLUSION_CATEGORIES[cat as ExclusionCategory];
      if (chapters) {
        for (const ch of chapters) excluded.add(ch);
      }
    }
    return excluded;
  }

  /** Allocate days proportionally by portion weight, then distribute chapters evenly.
   *  Consecutive small books are merged into groups that share days. */
  private distributeByBookProportion(
    books: { title: string; chapters: string[] }[],
    totalDays: number
  ): { chapters: string[]; label: string }[] {
    const totalVerses = books.reduce(
      (sum, b) => sum + b.chapters.reduce((s, ch) => s + getVerseCount(ch), 0), 0
    );
    const avgDailyVerses = totalVerses / totalDays;

    // Merge consecutive small books into groups
    const groups = this.mergeSmallBooks(books, avgDailyVerses);

    if (groups.length > totalDays) {
      return this.distributeBookChapters(books.flatMap(book => book.chapters), totalDays);
    }

    const groupPortions = groups.map(group =>
      group.reduce((sum, chapter) =>
        sum + getVersePortionWeight(getVerseCount(chapter), avgDailyVerses), 0
      )
    );
    const totalGroupPortions = groupPortions.reduce((sum, portions) => sum + portions, 0);
    const daysPerGroup = this.allocateDays(groupPortions, totalGroupPortions, totalDays);

    // Distribute each group's chapters across its allocated days
    const allDays: { chapters: string[]; label: string }[] = [];
    for (let g = 0; g < groups.length; g++) {
      const groupDays = this.distributeBookChapters(groups[g], daysPerGroup[g]);
      allDays.push(...groupDays);
    }

    return allDays;
  }

  /** Merge consecutive small books (verse total < avgDailyVerses) into combined groups.
   *  Large books remain as their own group. */
  private mergeSmallBooks(
    books: { title: string; chapters: string[] }[],
    avgDailyVerses: number
  ): string[][] {
    const groups: string[][] = [];
    let currentGroup: string[] = [];
    let currentGroupVerses = 0;

    for (const book of books) {
      const bookVersesTotal = book.chapters.reduce((s, ch) => s + getVerseCount(ch), 0);

      if (bookVersesTotal >= avgDailyVerses) {
        // Flush any accumulated small-book group (merge into previous if too small)
        this.flushTrailingGroup(groups, currentGroup, currentGroupVerses, avgDailyVerses);
        currentGroup = [];
        currentGroupVerses = 0;
        // Large book gets its own group
        groups.push([...book.chapters]);
      } else {
        // Small book — accumulate
        currentGroup.push(...book.chapters);
        currentGroupVerses += bookVersesTotal;
        if (currentGroupVerses >= avgDailyVerses) {
          groups.push(currentGroup);
          currentGroup = [];
          currentGroupVerses = 0;
        }
      }
    }

    this.flushTrailingGroup(groups, currentGroup, currentGroupVerses, avgDailyVerses);
    return groups;
  }

  private flushGroup(groups: string[][], group: string[]): void {
    if (group.length > 0) groups.push(group);
  }

  private flushTrailingGroup(
    groups: string[][], group: string[], groupVerses: number, avgDailyVerses: number
  ): void {
    if (group.length === 0) return;
    if (groups.length > 0 && groupVerses < avgDailyVerses * 0.5) {
      const lastGroupVerses = groups.at(-1)!.reduce((s, ch) => s + getVerseCount(ch), 0);
      if (lastGroupVerses < avgDailyVerses * 2) {
        groups.at(-1)!.push(...group);
        return;
      }
    }
    groups.push(group);
  }

  /** Largest-remainder allocation with at least one day for each group. */
  private allocateDays(groupWeights: number[], totalWeight: number, totalDays: number): number[] {
    const remainingDays = totalDays - groupWeights.length;
    const exact = groupWeights.map(weight => (weight / totalWeight) * remainingDays);
    const allocated = exact.map(v => 1 + Math.floor(v));
    let remaining = totalDays - allocated.reduce((a, b) => a + b, 0);

    const remainders = exact.map((v, i) => ({ i, r: v - Math.floor(v) }));
    remainders.sort((a, b) => b.r - a.r);

    for (const { i } of remainders) {
      if (remaining <= 0) break;
      allocated[i]++;
      remaining--;
    }

    return allocated;
  }

  /** Distribute contiguous chapters across days to minimize verse-count imbalance. */
  private distributeBookChapters(
    chapters: string[],
    bookDays: number
  ): { chapters: string[]; label: string }[] {
    return partitionChaptersByVerseCount(chapters, bookDays)
      .map(dayChapters => ({ chapters: dayChapters, label: this.buildDayLabel(dayChapters) }));
  }

  /** Group days into weeks of 7 */
  private groupIntoWeeks(
    days: { chapters: string[]; label: string }[]
  ): IPlan[] {
    const weeks: IPlan[] = [];

    for (let i = 0; i < days.length; i += 7) {
      const weekDays = days.slice(i, i + 7);
      const weekNum = Math.floor(i / 7) + 1;

      const firstCh = weekDays[0].chapters[0];
      const lastCh = weekDays.at(-1)?.chapters.at(-1);

      weeks.push({
        week: weekNum,
        label: firstCh === lastCh ? firstCh : `${firstCh} – ${lastCh}`,
        days: weekDays,
      });
    }

    return weeks;
  }

  private groupByBook(
    books: { title: string; chapters: string[] }[],
    totalDays: number
  ): IPlan[] {
    const totalVerses = books.reduce(
      (sum, book) => sum + book.chapters.reduce((s, chapter) => s + getVerseCount(chapter), 0),
      0
    );
    const avgDailyVerses = totalVerses / totalDays;
    const groups = this.mergeConsecutiveSmallBooks(books, avgDailyVerses);
    const groupPortions = groups.map(group =>
      group.reduce((sum, chapter) =>
        sum + getVersePortionWeight(getVerseCount(chapter), avgDailyVerses), 0
      )
    );
    const daysPerGroup = this.allocateDays(
      groupPortions,
      groupPortions.reduce((sum, portions) => sum + portions, 0),
      totalDays
    );

    return groups.map((group, index) => {
      const bookNames = [...new Set(group.map(chapter => this.parseChapter(chapter).book))];
      return {
        week: index + 1,
        ...(bookNames.length === 1 ? { book: bookNames[0] } : {}),
        label: bookNames.length === 1
          ? this.buildDayLabel(group)
          : `${bookNames[0]} - ${bookNames.at(-1)}`,
        days: this.distributeBookChapters(group, daysPerGroup[index]),
      };
    });
  }

  private mergeConsecutiveSmallBooks(
    books: { title: string; chapters: string[] }[],
    avgDailyVerses: number
  ): string[][] {
    const groups: string[][] = [];
    let smallBookGroup: string[] = [];

    const flushSmallBooks = () => {
      if (smallBookGroup.length > 0) {
        groups.push(smallBookGroup);
        smallBookGroup = [];
      }
    };

    for (const book of books) {
      const bookVerses = book.chapters.reduce(
        (sum, chapter) => sum + getVerseCount(chapter),
        0
      );

      if (bookVerses < avgDailyVerses) {
        smallBookGroup.push(...book.chapters);
      } else {
        flushSmallBooks();
        groups.push([...book.chapters]);
      }
    }

    flushSmallBooks();
    return groups;
  }

  private allocateBookDays(bookVerses: number[], totalDays: number): number[] {
    if (bookVerses.length === 0) return [];

    const weights = bookVerses.map(verses => Math.max(verses, 1));
    const allocations = Array(weights.length).fill(0) as number[];
    let remainingBooks = weights.map((_, index) => index);
    let remainingDays = Math.max(totalDays, weights.length);

    while (remainingBooks.length > 0) {
      const remainingWeight = remainingBooks.reduce((sum, index) => sum + weights[index], 0);
      const belowMinimum = remainingBooks.filter(index =>
        remainingDays * weights[index] / remainingWeight < 1
      );
      if (belowMinimum.length === 0) break;

      for (const index of belowMinimum) allocations[index] = 1;
      remainingDays -= belowMinimum.length;
      remainingBooks = remainingBooks.filter(index => !belowMinimum.includes(index));
    }

    if (remainingBooks.length === 0) return allocations;

    const remainingWeight = remainingBooks.reduce((sum, index) => sum + weights[index], 0);
    const shares = remainingBooks.map(index => ({
      index,
      exact: remainingDays * weights[index] / remainingWeight,
    }));

    for (const share of shares) {
      allocations[share.index] = Math.floor(share.exact);
    }

    let extraDays = remainingDays - shares.reduce((sum, share) => sum + Math.floor(share.exact), 0);
    shares.sort((a, b) => (b.exact % 1) - (a.exact % 1));
    for (const share of shares) {
      if (extraDays <= 0) break;
      allocations[share.index]++;
      extraDays--;
    }

    return allocations;
  }

  /** Build a human-readable label for a day's chapters */
  private buildDayLabel(chapters: string[]): string {
    if (chapters.length === 0) return '';
    if (chapters.length === 1) return chapters[0];

    // Group consecutive chapters by book
    const groups: { book: string; start: number; end: number }[] = [];
    for (const ch of chapters) {
      const { book, num } = this.parseChapter(ch);
      const last = groups.at(-1);
      if (last?.book === book && num === last.end + 1) {
        last.end = num;
      } else {
        groups.push({ book, start: num, end: num });
      }
    }

    return groups
      .map(g =>
        g.start === g.end
          ? `${g.book} ${g.start}`
          : `${g.book} ${g.start}-${g.end}`
      )
      .join(', ');
  }

  private parseChapter(label: string): { book: string; num: number } {
    const lastSpace = label.lastIndexOf(' ');
    return {
      book: label.slice(0, lastSpace),
      num: Number(label.slice(lastSpace + 1)),
    };
  }
}
