import browser from "webextension-polyfill";
import type {AddDownloadRequest} from "~/interfaces/AddDownloadRequest";
import {IAppApi} from "~/backend/IAppApi";
import {NetworkError} from "~/backend/BackendError";
import {run} from "~/utils/ScopeFunctions";
import {AddDownloadRequestWithExtraInfo} from "~/interfaces/AddDownloadRequestWithExtraInfo";

function createAddDownloadDeeplink(request: AddDownloadRequest): string {
    const json = JSON.stringify(request);
    const encodedData = encodeURIComponent(json)
    return `abdm://add?data=${encodedData}`
}

async function dispatchAddDownloadDeeplink(request: AddDownloadRequestWithExtraInfo): Promise<void> {
    try {
        const newUrl = createAddDownloadDeeplink(request.downloadRequest)
        const tabId = request.extraInfo.tabId
        if (typeof tabId === "number" && tabId >= 0) {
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
                return false
            }
        })
    }

    ping(): Promise<boolean> {
        return Promise.resolve(true);
    }

}
