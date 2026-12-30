import phone from '../../phone.config.ts'
import { pageHead } from './seo.ts'

type Stores = { google: string, apple?: string }

/** The app's page in each store. An address goes in here the day that page opens, not before: nobody is sent to a page that isn't there. */
const STORES: Stores = {
  google: 'https://play.google.com/store/apps/details?id=com.hubnx.design',
  // apple: 'https://apps.apple.com/app/id6850945730',
}

const store = (phones: string, address: string, button: string, needs: string) => `<h2>${phones}</h2>
      <p><a class="store-button" href="${address}">${button}</a></p>
      <p>${needs}</p>`

/** The page that hands out the phone app. The app itself carries no such page (vite.phone.config.ts). */
export function appContent(html: string, { google, apple }: Stores = STORES) {
  const phones = apple ? 'iPhone and Android' : 'Android'
  const device = apple ? 'phone or tablet' : 'Android phone or tablet'
  return html
    .replace('<!--app-head-->', () => pageHead('/app/', `Free poster maker app for ${phones} · hubnx Design`,
      `Make posters, flyers, posts, invitations and logos on your ${device}, without internet. `
      + 'More than 200 templates, no account, no ads, no watermark.'))
    .replace('<!--app-stores-->', () => [
      `<p class="on-computer">On a computer? Open <strong>design.hubnx.com/app/</strong> on your ${device}.</p>`,
      apple && store('iPhone and iPad', apple, 'Download on the App Store', `For iOS or iPadOS ${parseInt(phone.oldest.ios)} and later.`),
      store('Android', google, 'Get it on Google Play', 'For Android 8 and later.'),
      !apple && '<p>There is no app for iPhone and iPad yet. On those, <a href="/">design in the browser</a>.</p>',
    ].filter(Boolean).join('\n      '))
}

/** What leads there from the start page and every job's page, after the tool. phone-pages.ts takes it out of the app. */
export const appLine = ({ apple }: Stores = STORES) =>
  `<p class="app-line">On ${apple ? 'a' : 'an Android'} phone or tablet? <a href="/app/">Get the app</a>: it works without internet.</p>`
