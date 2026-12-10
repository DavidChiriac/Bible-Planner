import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';

import { BookChapters } from './book-chapters';
import { FirebaseService } from '../../../shared/services/firebase.service';
import { I18nService } from '../../../shared/services/i18n.service';
import { Utils } from '../../../shared/services/utils.service';
import { slugify } from '../../../shared/utils/slugify';

jest.mock('@angular/fire/auth', () => ({}));
jest.mock('@angular/fire/database', () => ({}));
jest.mock('@angular/fire/app', () => ({}));

describe('BookChapters read count', () => {
  let component: BookChapters;
  const chapterPortionCount = jest.fn((chapter: string) => chapter === 'Matei 26' ? 2 : 1);
  const utils = {
    readSet: signal(new Set(['Matei 26'])),
    planChaptersOrdered: () => ['Matei 26'],
    chapterPortionCount,
  };

  beforeEach(() => {
    chapterPortionCount.mockClear();
    utils.readSet.set(new Set(['Matei 26']));
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { params: of({ id: slugify('Matei') }) } },
        { provide: Router, useValue: {} },
        { provide: FirebaseService, useValue: {} },
        { provide: I18nService, useValue: {} },
        { provide: Utils, useValue: utils },
      ],
    });
    component = TestBed.runInInjectionContext(() => new BookChapters());
  });

  it('counts a read long chapter as its verse-based portion equivalent', () => {
    expect(component.readCount()).toBe(2);
  });
});
