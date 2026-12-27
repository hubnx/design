import type { Job } from '../jobs.ts'

/** What each job's gallery opens with: six templates that look unlike one another. The first stands for its job on the start page. */
export const OPENS_WITH: Record<Job['slug'], readonly string[]> = {
  'instagram-post': ['new-product', 'sale-announcement', 'menu-special', 'class-schedule', 'community-poll', 'event-date'],
  'youtube-thumbnail': ['reaction', 'versus', 'challenge', 'travel-guide', 'money-tips', 'gaming'],
  flyer: ['pet-adoption-day', 'summer-camp', 'bake-sale', 'car-wash', 'band-gig', 'open-house'],
  poster: ['charity-run', 'museum-exhibit', 'farmers-market', 'job-fair', 'concert', 'theatre-play'],
  banner: ['event-banner', 'sale-banner', 'website-hero', 'facebook-cover', 'twitch-banner', 'x-header'],
  invitation: ['wedding', 'pool-party', 'quinceanera', 'first-birthday', 'housewarming', 'kids-party'],
  logo: ['barbershop', 'dental-clinic', 'software-startup', 'restaurant', 'esports-team', 'travel-agency'],
  slide: ['picture-grid', 'big-number', 'title', 'problem-and-solution', 'case-study', 'three-points'],
}

/** The first templates of all, each with a better one of its kind now. Not listed, but their links still open. */
export const UNLISTED = ['flyer/bake-sale-flyer', 'youtube-thumbnail/video-thumbnail']
