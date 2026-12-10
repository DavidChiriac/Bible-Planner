import { Component, computed, inject, input } from '@angular/core';
import { Utils } from '../../services/utils.service';
import { NgClass } from '@angular/common';
import { ProgressBarModule } from 'primeng/progressbar';

@Component({
  selector: 'app-book-card',
  imports: [NgClass, ProgressBarModule],
  templateUrl: './book-card.html',
  styleUrl: './book-card.scss',
})
export class BookCard {
  book = input<{ title: string; chapters: string[] }>();
  isCompleted = computed(() => {
    return this.book()?.chapters.every((chapter) => {
      return this.utils.readSet().has(chapter);
    }
    );
  });

  progress = computed(() => {
    const readSet = this.utils.readSet();
    const chapters = this.book()?.chapters ?? [];
    const total = chapters.reduce(
      (sum, chapter) => sum + this.utils.chapterPortionCount(chapter),
      0
    );
    if (total === 0) return 0;

    const read = chapters.reduce(
      (sum, chapter) => sum + (readSet.has(chapter) ? this.utils.chapterPortionCount(chapter) : 0),
      0
    );
    return (read / total) * 100;
  });

  utils = inject(Utils);
}
