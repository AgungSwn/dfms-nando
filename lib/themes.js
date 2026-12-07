// 5 pilihan tema. Warna sebenarnya ada di app/globals.css ([data-theme="..."]).
export const THEMES = [
  {
    key: 'signature',
    label: 'Kediri Signature',
    desc: 'Sidebar krem tua dengan hitam pekat, setia pada logo. Kesan premium dan tenang.',
    swatches: ['#DCCAAB', '#1A1917', '#9C7A4B', '#FFFFFF'],
  },
  {
    key: 'emerald',
    label: 'Emerald Estate',
    desc: 'Hijau zamrud dalam dengan aksen emas. Kesan properti mapan dan asri.',
    swatches: ['#0E3B2E', '#0F7A5A', '#D4AF37', '#F2F6F3'],
  },
  {
    key: 'navy',
    label: 'Midnight Navy',
    desc: 'Biru malam dengan aksen amber. Kesan korporat, tegas, dan terpercaya.',
    swatches: ['#0B1B33', '#1F4FD8', '#F59E0B', '#F3F5F9'],
  },
  {
    key: 'terracotta',
    label: 'Terracotta Modern',
    desc: 'Cokelat espresso dan terakota. Hangat, membumi, khas hunian tropis.',
    swatches: ['#33241D', '#C2501F', '#E8B48A', '#FAF6F1'],
  },
  {
    key: 'graphite',
    label: 'Graphite Dark',
    desc: 'Mode gelap penuh dengan aksen teal. Modern, nyaman di mata saat malam.',
    swatches: ['#0B0D11', '#171A21', '#2DD4BF', '#E6E8EC'],
  },
];

export const DEFAULT_THEME = 'signature';

export function isTheme(key) {
  return THEMES.some((t) => t.key === key);
}
