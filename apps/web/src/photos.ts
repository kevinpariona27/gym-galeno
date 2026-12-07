// Provisional stock photos. Sources and the rule to replace them are in docs/style-guide.md.
import coach from './assets/photos/coach.webp';
import deadlift from './assets/photos/deadlift.webp';
import pulldown from './assets/photos/pulldown.webp';
import ropes from './assets/photos/ropes.webp';
import row from './assets/photos/row.webp';
import squatNarrow from './assets/photos/squat-narrow.webp';
import squatWide from './assets/photos/squat-wide.webp';

export const heroPhoto = { wide: squatWide, narrow: squatNarrow };
export const coachPhoto = { src: coach, alt: 'Un entrenador revisa la rutina con una socia' };
export const gymPhotos = [
  { src: deadlift, alt: 'Una mujer levanta una barra mientras el entrenador la mira' },
  { src: pulldown, alt: 'Una mujer trabaja la espalda en una máquina de polea' },
  { src: ropes, alt: 'Un hombre entrena con cuerdas junto a una ventana grande' },
  { src: row, alt: 'Una mujer hace remo con una mancuerna, apoyada en un banco' }
];
