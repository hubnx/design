const key = 'hubnx-design:download-day'

export function finished(): void {
  if (!import.meta.env.PROD || import.meta.env.PHONE || navigator.webdriver) return
  if (navigator.doNotTrack === '1' || ('globalPrivacyControl' in navigator && navigator.globalPrivacyControl === true)) return

  // A blocked store or a failed request must never affect a save or prompt a retry.
  void count().catch(() => {})
}

async function count() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  const today = `${now.getFullYear()}-${month}-${day}`

  function mark() {
    if (localStorage.getItem(key) === today) return false
    localStorage.setItem(key, today)
    return true
  }

  // Two tabs can finish together. Only the read and write need the lock.
  const first = navigator.locks ? await navigator.locks.request(key, async () => mark()) : mark()
  if (first) await fetch('/count/download.txt', {
    method: 'HEAD', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true,
  })
}
