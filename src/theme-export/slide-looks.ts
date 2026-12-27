// Design's own templates and themes are free for personal or commercial use, with no credit
// asked (Design decision 12-21, matching the terms page). The fonts stay OFL-1.1.
export const THEME_LICENCE = 'CC0-1.0'

export type SlideLook = {
  template: string
  slug: string
  name: string
  fonts: {
    heading: { family: string; weight: number }
    body: { family: string }
  }
  scheme: {
    background: string
    surface: string
    text: string
    muted: string
    accent: string
    'on-accent': string
  }
}

export const slideLooks: readonly SlideLook[] = [
  {
    template: 'slide-title', slug: 'evergreen', name: 'Evergreen',
    fonts: { heading: { family: 'Playfair Display', weight: 600 }, body: { family: 'DM Sans' } },
    scheme: {
      background: '#102f2b', surface: '#102f2b', text: '#fffae8',
      muted: '#ebd597', accent: '#ebd597', 'on-accent': '#102f2b',
    },
  },
  {
    template: 'slide-section', slug: 'tangerine', name: 'Tangerine',
    fonts: { heading: { family: 'Space Grotesk', weight: 700 }, body: { family: 'Titillium Web' } },
    scheme: {
      background: '#ff703d', surface: '#fff4d9', text: '#241b19',
      muted: '#371e16', accent: '#241b19', 'on-accent': '#fff4d9',
    },
  },
  {
    template: 'slide-big-number', slug: 'midnight-lime', name: 'Midnight Lime',
    fonts: { heading: { family: 'Bebas Neue', weight: 400 }, body: { family: 'Montserrat' } },
    scheme: {
      background: '#101b36', surface: '#435479', text: '#fafcff',
      muted: '#cddaf4', accent: '#c5fa65', 'on-accent': '#101b36',
    },
  },
  {
    template: 'slide-comparison', slug: 'cloud-blue', name: 'Cloud Blue',
    fonts: { heading: { family: 'Montserrat', weight: 800 }, body: { family: 'Inter' } },
    scheme: {
      background: '#f1f5f9', surface: '#ffffff', text: '#0f172a',
      muted: '#475569', accent: '#1e3a8a', 'on-accent': '#ffffff',
    },
  },
  {
    template: 'slide-picture-and-caption', slug: 'amber-gallery', name: 'Amber Gallery',
    fonts: { heading: { family: 'Poppins', weight: 700 }, body: { family: 'Lora' } },
    scheme: {
      background: '#181615', surface: '#24201e', text: '#faf7f2',
      muted: '#d6ccc2', accent: '#f59e0b', 'on-accent': '#181615',
    },
  },
  {
    template: 'slide-quote', slug: 'plum', name: 'Plum',
    fonts: { heading: { family: 'Lora', weight: 500 }, body: { family: 'Lora' } },
    scheme: {
      background: '#521d36', surface: '#521d36', text: '#fff4e4',
      muted: '#ffc8b7', accent: '#ffc8b7', 'on-accent': '#521d36',
    },
  },
  {
    template: 'slide-team', slug: 'linen', name: 'Linen',
    fonts: { heading: { family: 'Playfair Display', weight: 700 }, body: { family: 'DM Sans' } },
    scheme: {
      background: '#faf6f0', surface: '#ffffff', text: '#1c1917',
      muted: '#44403c', accent: '#9a3412', 'on-accent': '#ffffff',
    },
  },
  {
    template: 'slide-thank-you', slug: 'violet-night', name: 'Violet Night',
    fonts: { heading: { family: 'Bebas Neue', weight: 400 }, body: { family: 'DM Sans' } },
    scheme: {
      background: '#23112b', surface: '#361b42', text: '#fff7ed',
      muted: '#f3e8ff', accent: '#fdba74', 'on-accent': '#23112b',
    },
  },
  {
    template: 'slide-three-points', slug: 'lilac', name: 'Lilac',
    fonts: { heading: { family: 'Poppins', weight: 700 }, body: { family: 'Inter' } },
    scheme: {
      background: '#faf7ef', surface: '#dcd5ff', text: '#282343',
      muted: '#534292', accent: '#933a28', 'on-accent': '#faf7ef',
    },
  },
  {
    template: 'slide-timeline', slug: 'harbor-night', name: 'Harbor Night',
    fonts: { heading: { family: 'Space Grotesk', weight: 700 }, body: { family: 'Titillium Web' } },
    scheme: {
      background: '#0f172a', surface: '#1e293b', text: '#f8fafc',
      muted: '#cbd5e1', accent: '#5eead4', 'on-accent': '#0f172a',
    },
  },
]
