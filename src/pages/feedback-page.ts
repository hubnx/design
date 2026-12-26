import { FeedbackForm, renderFeedbackForm } from '@hubnx/web-parts/feedback-form'
import { Feedback } from './feedback.ts'

const holder = document.getElementById('feedback')!
const thanks = document.getElementById('feedback-thanks')!
holder.innerHTML = renderFeedbackForm('feedback')
new FeedbackForm(holder, {
  app: Feedback,
  about: () => Feedback.name,
  picture: async () => undefined,
  busy(sending) {
    // Leave the live status readable while the report is on its way.
    for (const field of holder.querySelectorAll<HTMLElement>('textarea, input, .segmented')) field.inert = sending
    if (!sending) holder.querySelector<HTMLButtonElement>('button[type="submit"]')!.focus()
  },
  sent() {
    holder.hidden = true
    thanks.hidden = false
    thanks.focus()
  },
})
