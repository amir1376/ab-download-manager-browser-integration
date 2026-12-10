import browser from "webextension-polyfill";
import type {AddDownloadRequest} from "~/interfaces/AddDownloadRequest";

const KEY_PREFIX = "deeplink:"

// The request is kept out of the page URL because it may contain cookies and headers.
export async function saveDeeplinkRequest(request: AddDownloadRequest): Promise<string> {
    const key = `${KEY_PREFIX}${crypto.randomUUID()}`
    await browser.storage.session.set({[key]: request})
    return key
}

export async function removeDeeplinkRequest(key: string): Promise<void> {
    await browser.storage.session.remove(key)
}

// Moves the request into this tab's sessionStorage so reloading the page keeps working.
export async function takeDeeplinkRequest(key: string | null): Promise<AddDownloadRequest | null> {
    if (!key || !key.startsWith(KEY_PREFIX)) {
        return null
    }
    const cached = sessionStorage.getItem(key)
    if (cached) {
        return JSON.parse(cached) as AddDownloadRequest
    }
    const stored = (await browser.storage.session.get(key))[key] as AddDownloadRequest | undefined
    if (!stored || !Array.isArray(stored.items) || stored.items.length === 0) {
        return null
    }
    sessionStorage.setItem(key, JSON.stringify(stored))
    await removeDeeplinkRequest(key)
    return stored
}
