import browser from "webextension-polyfill";
import {IAppApi} from "~/backend/IAppApi";
import {NetworkError} from "~/backend/BackendError";
import {run} from "~/utils/ScopeFunctions";
import {AddDownloadRequestWithExtraInfo} from "~/interfaces/AddDownloadRequestWithExtraInfo";
import {getLatestConfig} from "~/configs/Config";
import {createAddDownloadDeeplink} from "~/backend/DeeplinkUrl";
import {removeDeeplinkRequest, saveDeeplinkRequest} from "~/backend/DeeplinkRequestStore";

async function dispatchAddDownloadDeeplink(request: AddDownloadRequestWithExtraInfo): Promise<void> {
    try {
        const tabId = request.extraInfo.tabId
        const hasTabId = typeof tabId === "number" && tabId >= 0
        if (getLatestConfig().useDeeplinkChoicePage) {
            const key = await saveDeeplinkRequest(request.downloadRequest)
            try {
                const pageUrl = new URL(browser.runtime.getURL("src/entrypoint/DeeplinkPage/index.html"))
                pageUrl.searchParams.set("key", key)
                let windowId: number | undefined
                if (hasTabId) {
                    pageUrl.searchParams.set("returnTabId", String(tabId))
                    try {
                        windowId = (await browser.tabs.get(tabId)).windowId
                    } catch (error) {
                    }
                }
                await browser.tabs.create({
                    url: pageUrl.href,
                    windowId: windowId,
                })
            } catch (error) {
                await removeDeeplinkRequest(key)
                throw error
            }
            return
        }
        const newUrl = createAddDownloadDeeplink(request.downloadRequest)
        if (hasTabId) {
            await browser.tabs.update(tabId, {
                url: newUrl,
            })
        } else {
            await browser.tabs.create({
                url: newUrl,
            })
        }
    } catch {
        // Browser errors can include the URL and its encoded request headers.
        throw new NetworkError("Could not sent deeplink to the AB Download Manager")
    }
}

export class DeeplinkApi implements IAppApi {
    addDownload(request: AddDownloadRequestWithExtraInfo): Promise<boolean> {
        return run(async () => {
            try {
                await dispatchAddDownloadDeeplink(request)
                return true
            } catch (e) {
                console.warn("Could not open the AB Download Manager deeplink")
                return false
            }
        })
    }

    ping(): Promise<boolean> {
        return Promise.resolve(true);
    }

}
