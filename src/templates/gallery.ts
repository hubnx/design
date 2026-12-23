import type { Job } from '../jobs.ts'

/** What each job's gallery opens with: six templates that look unlike one another. The first stands for its job on the start page. */
export const OPENS_WITH: Record<Job['slug'], readonly string[]> = {
  'instagram-post': ['sale-announcement', 'flash-sale-countdown', 'class-schedule', 'community-poll', 'event-date', 'new-product'],
  'youtube-thumbnail': ['challenge', 'money-tips', 'versus', 'product-comparison', 'gaming', 'fitness-transformation'],
  flyer: ['summer-camp', 'farm-stand', 'car-wash', 'band-gig', 'grand-opening', 'lost-pet'],
  poster: ['theatre-play', 'job-fair', 'museum-exhibit', 'charity-run', 'concert', 'farmers-market'],
  banner: ['website-hero', 'sale-banner', 'x-header', 'event-banner', 'twitch-banner', 'email-header'],
  invitation: ['housewarming', 'quinceanera', 'wedding', 'first-birthday', 'kids-party', 'class-reunion'],
  logo: ['barbershop', 'dental-clinic', 'software-startup', 'restaurant', 'esports-team', 'travel-agency'],
  slide: ['big-number', 'section', 'problem-and-solution', 'title', 'before-and-after', 'three-points'],
}

/** The first templates of all, each with a better one of its kind now. Not listed, but their links still open. */
export const UNLISTED = ['flyer/bake-sale-flyer', 'youtube-thumbnail/video-thumbnail']
