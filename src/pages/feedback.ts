import type { FeedbackApp } from '@hubnx/web-parts/feedback-report'

export const Feedback: FeedbackApp = { key: 'design', name: 'hubnx Design', support: 'design@hubnx.com' }

// The shared dialog lives outside the editor and start page, which both listen on window.
export const feedbackOpen = () => Boolean(globalThis.document?.querySelector?.('.feedback-popup[open]'))
