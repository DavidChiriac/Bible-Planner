import { ElementRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { BibleTextService } from '../../shared/services/bible-text.service';
import { FirebaseService } from '../../shared/services/firebase.service';
import { I18nService } from '../../shared/services/i18n.service';
import {
  CONTINUE_READING_LOCATION_KEY,
  PLAN_SCROLL_STATE_KEY,
  Utils,
} from '../../shared/services/utils.service';
import { NotesService } from '../notes/notes.service';
import { Reader } from './reader';

jest.mock('@angular/fire/auth', () => ({}));
jest.mock('@angular/fire/database', () => ({}));
jest.mock('@angular/fire/app', () => ({}));

describe('Reader reference navigation', () => {
  beforeAll(() => {
    Object.defineProperty(globalThis, 'scrollTo', {
      value: jest.fn(),
      writable: true,
    });
  });

  const queryParams = new BehaviorSubject<Record<string, string>>({ chapter: 'Geneza 1' });
  const router = { navigate: jest.fn() };
  const utils = {
    selectedTranslation: signal('local-cornilescu'),
    loading: signal(false),
    isMobile: signal(false),
    isChapterRead: jest.fn(() => false),
    toggleChapterRead: jest.fn(),
    planChaptersOrdered: signal<string[]>([]),
    customPlan: () => [{
      week: 1,
      days: [
        { chapters: ['Geneza 1'] },
        { chapters: ['Geneza 2'] },
      ],
    }],
  };
  const bibleText = {
    selectedTranslation: signal('local-cornilescu'),
    setTranslation: jest.fn(),
    getChapter: jest.fn().mockResolvedValue({
      label: 'Geneza 1',
      chapterNumber: 1,
      verses: [{ verse: 1, text: 'Test', comment: null }],
    }),
  };

  let reader: Reader;

  beforeEach(async () => {
    jest.clearAllMocks();
    sessionStorage.clear();
    queryParams.next({ chapter: 'Geneza 1' });
    utils.planChaptersOrdered.set(['Geneza 1', 'Geneza 2']);
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { queryParams } },
        { provide: Router, useValue: router },
        { provide: ElementRef, useValue: new ElementRef(document.createElement('div')) },
        { provide: BibleTextService, useValue: bibleText },
        { provide: FirebaseService, useValue: { setSelectedTranslation: jest.fn().mockResolvedValue(undefined) } },
        { provide: NotesService, useValue: { saveNote: jest.fn().mockResolvedValue(undefined) } },
        { provide: I18nService, useValue: { t: (key: string) => key } },
        { provide: Utils, useValue: utils },
      ],
    });
    reader = TestBed.runInInjectionContext(() => new Reader());
  });

  it('clears verse selection before opening a reference chapter', () => {
    reader.selectedVerses.set(new Set([1, 3]));
    reader.refPopup.set({
      label: 'Exodul 2',
      verseNr: 1,
      verseText: 'Reference text',
      loading: false,
    });

    reader.goToRef();

    expect(reader.selectedVerses()).toEqual(new Set());
    expect(router.navigate).toHaveBeenCalledWith(['/reader'], {
      queryParams: {
        chapter: 'Exodul 2',
        verse: '1',
        refStack: '["Geneza 1"]',
      },
      replaceUrl: true,
    });
  });

  it('clears verse selection when going back through reference navigation', () => {
    reader.selectedVerses.set(new Set([2]));
    reader.refStack.set(['Geneza 1', 'Exodul 2']);

    reader.goBackRef();

    expect(reader.selectedVerses()).toEqual(new Set());
    expect(router.navigate).toHaveBeenCalledWith(['/reader'], {
      queryParams: {
        chapter: 'Exodul 2',
        refStack: '["Geneza 1"]',
      },
      replaceUrl: true,
    });
  });

  it('clears verse selection when returning to the original chapter', () => {
    reader.selectedVerses.set(new Set([3]));
    reader.refStack.set(['Geneza 1', 'Exodul 2']);

    reader.goToOriginalRef();

    expect(reader.selectedVerses()).toEqual(new Set());
  });

  it('updates the continue-reading location when navigating within the plan', () => {
    sessionStorage.setItem(CONTINUE_READING_LOCATION_KEY, 'Geneza 1');
    sessionStorage.setItem(PLAN_SCROLL_STATE_KEY, JSON.stringify({
      openWeeks: [1],
      targetWeek: 1,
      targetDay: 0,
    }));

    queryParams.next({ chapter: 'Geneza 2', source: 'plan' });

    expect(sessionStorage.getItem(CONTINUE_READING_LOCATION_KEY)).toBe('Geneza 2');
    expect(JSON.parse(sessionStorage.getItem(PLAN_SCROLL_STATE_KEY)!)).toEqual({
      openWeeks: [1],
      targetWeek: 1,
      targetDay: 1,
    });
  });

  it('does not replace the plan location with a chapter opened from a reference', () => {
    sessionStorage.setItem(CONTINUE_READING_LOCATION_KEY, 'Geneza 1');

    queryParams.next({ chapter: 'Exodul 2', source: 'plan' });

    expect(sessionStorage.getItem(CONTINUE_READING_LOCATION_KEY)).toBe('Geneza 1');
  });

  it('does not select a verse when its reference toggle is clicked', () => {
    const verse = document.createElement('span');
    verse.className = 'verse';
    verse.dataset['verse'] = '4';
    const toggle = document.createElement('button');
    toggle.className = 'ref-toggle';
    verse.append(toggle);

    reader.onVersesClick({ target: toggle } as unknown as MouseEvent);

    expect(reader.selectedVerses()).toEqual(new Set());
  });
});
