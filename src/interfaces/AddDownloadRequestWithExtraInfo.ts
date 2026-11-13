import {AddDownloadRequest} from "~/interfaces/AddDownloadRequest";
import {DownloadRequestExtraInfo} from "~/interfaces/DownloadRequestExtraInfo";

export interface AddDownloadRequestWithExtraInfo {
    downloadRequest: AddDownloadRequest,
    extraInfo: DownloadRequestExtraInfo,
}
