import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { Utils } from './utils.service';
import { FirebaseService } from './firebase.service';
import { HapticsService } from './haptics.service';
import { WidgetService } from './widget.service';
import { BibleTextService } from './bible-text.service';
import { PlanGeneratorService } from './plan-generator.service';

jest.mock('@angular/fire/auth', () => ({}));
jest.mock('@angular/fire/database', () => ({}));
jest.mock('@angular/fire/app', () => ({}));
jest.mock('firebase/database', () => ({}));
jest.mock('rxfire/database', () => ({}));

describe('Utils chapter completion', () => {
  let service: Utils;
  const firebase = {
    addChapters: jest.fn().mockResolvedValue('added'),
    deleteChapters: jest.fn().mockResolvedValue('deleted'),
    saveWidgetData: jest.fn(),
  };
  const haptics = { light: jest.fn(), medium: jest.fn(), success: jest.fn() };
  const widget = { updateWidget: jest.fn() };
  const planGenerator = { generate: jest.fn().mockReturnValue([]) };

  beforeEach(() => {
    jest.clearAllMocks();
    planGenerator.generate.mockReturnValue([]);
    TestBed.configureTestingModule({
      providers: [
        { provide: PLATFORM_ID, useValue: 'server' },
        { provide: FirebaseService, useValue: firebase },
        { provide: HapticsService, useValue: haptics },
        { provide: WidgetService, useValue: widget },
        { provide: BibleTextService, useValue: {} },
        { provide: PlanGeneratorService, useValue: planGenerator },
        { provide: BreakpointObserver, useValue: {} },
      ],
    });
    service = TestBed.inject(Utils);
  });

  it('rejects individual, day and bulk completion without a plan', async () => {
    expect(() => service.toggleChapterRead('Geneza 1')).toThrow('Configure a reading plan');
    expect(() => service.markAllAsRead(['Geneza 1'])).toThrow('Configure a reading plan');
    await expect(service.setEntireDayRead(['Geneza 1'])).rejects.toThrow('Configure a reading plan');
    expect(firebase.addChapters).not.toHaveBeenCalled();
    expect(firebase.deleteChapters).not.toHaveBeenCalled();
    expect(service.readSet().size).toBe(0);
    expect(haptics.light).not.toHaveBeenCalled();
  });

  it('preserves individual, day and bulk completion with a plan', async () => {
    service.customPlanConfig.set({ books: ['Geneza'], days: 30 });
    service.toggleChapterRead('Geneza 1');
    await service.setEntireDayRead(['Geneza 2']);
    service.markAllAsRead(['Geneza 3']);
    expect(service.readSet()).toEqual(new Set(['Geneza 1', 'Geneza 2', 'Geneza 3']));
    expect(firebase.addChapters).toHaveBeenCalledTimes(3);
    service.toggleChapterRead('Geneza 1');
    expect(service.isChapterRead('Geneza 1')).toBe(false);
  });

  it('counts completed long chapters as multiple portions at the active daily rate', () => {
    planGenerator.generate.mockReturnValue([{
      week: 1,
      label: '2 Samuel 3',
      days: [{ chapters: ['2 Samuel 3'], label: '2 Samuel 3' }],
    }]);
    service.customPlanConfig.set({ books: ['2 Samuel'], days: 1 });

    expect(service.versesPerDay()).toBe(39);
    expect(service.chapterPortionCount('Matei 26')).toBe(2);
    expect(service.chapterPortionCount('Psalmii 119')).toBe(5);
    expect(service.readingPortionCount(['Psalmii 119'])).toBe(5);
    expect(service.readingPortionCount(['Psalmii 68', 'Psalmii 69'])).toBe(2);
  });

  it('clears the active plan on reset so completion cannot continue after logout', () => {
    service.customPlanConfig.set({ books: ['Geneza'], days: 30 });
    service.reset();
    expect(service.planChaptersOrdered()).toEqual([]);
    expect(() => service.toggleChapterRead('Geneza 1')).toThrow('Configure a reading plan');
  });

  it('counts completed long-chapter portions in the widget status', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 10, 18, 12));

    planGenerator.generate.mockReturnValue([{
      week: 1,
      label: 'Week 1',
      days: [
        { label: 'Psalmii 119', chapters: ['Psalmii 119'] },
        { label: 'Psalmii 1', chapters: ['Psalmii 1'] },
      ],
    }]);
    service.customPlanConfig.set({
      books: ['Psalmii'],
      days: 1,
      places: 3,
      startDate: '2026-11-18',
    });
    jest.spyOn(service, 'readingPortionCount').mockReturnValue(5);
    service.readSet.set(new Set(['Psalmii 119']));

    try {
      service['updateWidget']();

      expect(firebase.saveWidgetData).toHaveBeenLastCalledWith(expect.objectContaining({
        step: '▲ 0 + (2/3) zile înainte',
        stepType: 'ahead',
      }));
      expect(widget.updateWidget).toHaveBeenLastCalledWith(
        expect.any(Number),
        expect.any(String),
        '▲ 0 + (2/3) zile înainte',
        'ahead',
        expect.any(String),
      );
    } finally {
      jest.useRealTimers();
    }
  });
});
