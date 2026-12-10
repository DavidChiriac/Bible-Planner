import {
  PlanGeneratorService,
  getVerseCount,
  getVersePortionWeight,
  getChapterPortionCount,
  partitionChaptersByVerseCount,
  CustomPlanConfig,
} from './plan-generator.service';

jest.mock('@angular/fire/auth', () => ({}));
jest.mock('@angular/fire/database', () => ({}));
jest.mock('@angular/fire/app', () => ({}));
jest.mock('firebase/database', () => ({}));
jest.mock('rxfire/database', () => ({}));

describe('PlanGeneratorService', () => {
  let service: PlanGeneratorService;

  beforeEach(() => {
    service = new PlanGeneratorService();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('getVerseCount', () => {
    it('returns verse count for known chapter', () => {
      expect(getVerseCount('Geneza 1')).toBe(31);
    });

    it('returns 0 for unknown chapter', () => {
      expect(getVerseCount('Unknown 999')).toBe(0);
    });
  });

  describe('getVersePortionWeight', () => {
    it('counts long chapters as multiple portions and short chapters fractionally', () => {
      expect(getVersePortionWeight(40, 39)).toBe(1);
      expect(getVersePortionWeight(72, 39)).toBe(2);
      expect(getVersePortionWeight(117, 39)).toBe(3);
      expect(getVersePortionWeight(5, 39)).toBeCloseTo(5 / 39);
    });

    describe('getChapterPortionCount', () => {
      it('rounds to the nearest portion without inflating days slightly above the target', () => {
        expect(getChapterPortionCount(39, 39)).toBe(1);
        expect(getChapterPortionCount(40, 39)).toBe(1);
        expect(getChapterPortionCount(72, 39)).toBe(2);
        expect(getChapterPortionCount(117, 39)).toBe(3);
        expect(getChapterPortionCount(176, 39)).toBe(5);
      });
    });

    it('returns zero for no verses and one for invalid rates with verses', () => {
      expect(getVersePortionWeight(0, 39)).toBe(0);
      expect(getVersePortionWeight(72, 0)).toBe(1);
    });
  });

  describe('partitionChaptersByVerseCount', () => {
    it('balances adjacent Psalms instead of putting 71 verses before a 5-verse day', () => {
      const days = partitionChaptersByVerseCount(
        ['Psalmii 68', 'Psalmii 69', 'Psalmii 70'],
        2
      );

      expect(days).toEqual([
        ['Psalmii 68'],
        ['Psalmii 69', 'Psalmii 70'],
      ]);
      expect(days.map(day => day.reduce((sum, chapter) => sum + getVerseCount(chapter), 0)))
        .toEqual([35, 41]);
    });
  });

  describe('generate', () => {
    it('returns empty array for empty books', () => {
      const config: CustomPlanConfig = { books: [], days: 30 };
      expect(service.generate(config)).toEqual([]);
    });

    it('returns empty array for zero days', () => {
      const config: CustomPlanConfig = { books: ['Geneza'], days: 0 };
      expect(service.generate(config)).toEqual([]);
    });

    it('generates plan for a single book', () => {
      const config: CustomPlanConfig = { books: ['Geneza'], days: 50 };
      const plan = service.generate(config);

      expect(plan.length).toBeGreaterThan(0);
      expect(plan[0]).toHaveProperty('week');
      expect(plan[0]).toHaveProperty('label');
      expect(plan[0]).toHaveProperty('days');
    });

    it('groups days into weeks of 7', () => {
      const config: CustomPlanConfig = { books: ['Geneza'], days: 14 };
      const plan = service.generate(config);

      expect(plan[0].days.length).toBeLessThanOrEqual(7);
      if (plan.length > 1) {
        expect(plan[1].days.length).toBeLessThanOrEqual(7);
      }
    });

    it('each day has chapters and label', () => {
      const config: CustomPlanConfig = { books: ['Geneza'], days: 10 };
      const plan = service.generate(config);

      for (const week of plan) {
        for (const day of week.days) {
          expect(day.chapters.length).toBeGreaterThan(0);
          expect(typeof day.label).toBe('string');
          expect(day.label.length).toBeGreaterThan(0);
        }
      }
    });

    it('all chapters are covered', () => {
      const config: CustomPlanConfig = { books: ['Geneza'], days: 50 };
      const plan = service.generate(config);

      const allChapters = plan.flatMap(w => w.days.flatMap(d => d.chapters));
      // Geneza has 50 chapters
      expect(allChapters.length).toBe(50);
      expect(allChapters[0]).toBe('Geneza 1');
      expect(allChapters[allChapters.length - 1]).toBe('Geneza 50');
    });

    it('supports multiple books', () => {
      const config: CustomPlanConfig = { books: ['Geneza', 'Exodul'], days: 40 };
      const plan = service.generate(config);

      const allChapters = plan.flatMap(w => w.days.flatMap(d => d.chapters));
      expect(allChapters).toContain('Geneza 1');
      expect(allChapters).toContain('Exodul 1');
    });

    it('supports places multiplier', () => {
      const config: CustomPlanConfig = { books: ['Geneza'], days: 25, places: 2 };
      const plan = service.generate(config);

      const allChapters = plan.flatMap(w => w.days.flatMap(d => d.chapters));
      expect(allChapters.length).toBe(50);
    });

    it('balances Psalms 68–70 instead of pairing 71 verses with a 5-verse day', () => {
      const days = service.generate({ books: ['Psalmii'], days: 60 })
        .flatMap(week => week.days);

      expect(days.find(day => day.chapters.includes('Psalmii 68'))?.chapters)
        .toEqual(['Psalmii 68']);
      expect(days.find(day => day.chapters.includes('Psalmii 69'))?.chapters)
        .toEqual(['Psalmii 69', 'Psalmii 70']);
    });

    it.each([false, true])(
      'does not assign Psalms excess days by rounding every short Psalm up separately (groupByBook=%s)',
      groupByBook => {
        const groups = service.generate({
          books: ['Geneza', 'Psalmii'],
          days: 60,
          groupByBook,
        });
        const days = groups.flatMap(group => group.days);
        const psalmDays = days.filter(day => day.chapters.some(chapter => chapter.startsWith('Psalmii ')));

        expect(psalmDays).toHaveLength(37);
        expect(days).toHaveLength(60);
      }
    );

    it('allocates more days to books whose long chapters count as multiple portions', () => {
      const plan = service.generate({
        books: ['2 Samuel', 'Neemia'],
        days: 20,
        groupByBook: true,
      });

      expect(plan.map(group => [group.book, group.days.length])).toEqual([
        ['2 Samuel', 13],
        ['Neemia', 7],
      ]);
    });

    it.each([false, true])(
      'keeps the configured schedule length and verse pace balanced (groupByBook=%s)',
      groupByBook => {
        const days = service.generate({
          books: ['Geneza', 'Psalmii'],
          days: 30,
          places: 3,
          groupByBook,
        }).flatMap(group => group.days);
        const totalVerses = days.reduce(
          (sum, day) => sum + day.chapters.reduce((daySum, chapter) => daySum + getVerseCount(chapter), 0),
          0
        );
        const elapsedSlots = Math.round(days.length * 0.17);
        const elapsedVerses = days.slice(0, elapsedSlots).reduce(
          (sum, day) => sum + day.chapters.reduce((daySum, chapter) => daySum + getVerseCount(chapter), 0),
          0
        );

        expect(days).toHaveLength(90);
        expect(Math.abs(elapsedVerses / totalVerses - elapsedSlots / days.length)).toBeLessThan(0.02);
      }
    );

    it('cumulates consecutive short books in grouped plans', () => {
      const plan = service.generate({
        books: ['2 Ioan', '3 Ioan', 'Iuda'],
        days: 1,
        places: 2,
        groupByBook: true,
      });

      const allDays = plan.flatMap(group => group.days);
      expect(allDays).toHaveLength(2);
      expect(allDays.flatMap(day => day.chapters)).toEqual(['2 Ioan 1', '3 Ioan 1', 'Iuda 1']);
      expect(allDays[0].label).toBe('2 Ioan 1, 3 Ioan 1');
      expect(plan[0].label).toBe('2 Ioan - Iuda');
    });

    it('groups new plans by book and keeps all of a book’s reading days together', () => {
      const plan = service.generate({
        books: ['Geneza', 'Exodul'],
        days: 20,
        groupByBook: true,
      });

      expect(plan.map(group => group.book)).toEqual(['Geneza', 'Exodul']);
      expect(plan[0].days.length).toBeGreaterThan(7);
      expect(plan.reduce((total, group) => total + group.days.length, 0)).toBe(20);
      for (const group of plan) {
        expect(group.days.every(day =>
          day.chapters.every(chapter => chapter.startsWith(`${group.book} `))
        )).toBe(true);
      }
    });

    it('cumulates consecutive short books even when there are few configured days', () => {
      const plan = service.generate({
        books: ['Geneza', 'Rut', 'Matei'],
        days: 1,
        groupByBook: true,
      });

      expect(plan).toHaveLength(1);
      expect(plan[0].days).toHaveLength(1);
      expect(plan.flatMap(group => group.days.flatMap(day => day.chapters))).toHaveLength(82);
    });

    it('supports excludeCategories', () => {
      const config: CustomPlanConfig = {
        books: ['Geneza'],
        days: 50,
        excludeCategories: ['genealogies'],
      };
      const plan = service.generate(config);

      const allChapters = plan.flatMap(w => w.days.flatMap(d => d.chapters));
      // Geneza 5, 10, 36, 46 should be excluded
      expect(allChapters).not.toContain('Geneza 5');
      expect(allChapters).not.toContain('Geneza 10');
      expect(allChapters).not.toContain('Geneza 36');
      expect(allChapters).not.toContain('Geneza 46');
    });

    it('week numbers are sequential', () => {
      const config: CustomPlanConfig = { books: ['Geneza'], days: 30 };
      const plan = service.generate(config);

      for (let i = 0; i < plan.length; i++) {
        expect(plan[i].week).toBe(i + 1);
      }
    });
  });
});
