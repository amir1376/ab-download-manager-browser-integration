import {DownloadRequestItem} from "~/interfaces/DownloadRequestItem";
import {DownloadRequestOptions} from "~/interfaces/DownloadRequestOptions";

export interface AddDownloadRequest {
    // identical across every transport attempt of one logical request so the app can ignore repeats
    requestId: string,
    items: DownloadRequestItem[],
    options: DownloadRequestOptions,
}