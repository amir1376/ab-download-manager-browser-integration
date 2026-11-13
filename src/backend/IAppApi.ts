import {AddDownloadRequest} from "~/interfaces/AddDownloadRequest";
import {AddDownloadRequestWithExtraInfo} from "~/interfaces/AddDownloadRequestWithExtraInfo";

export interface IAppApi {
    addDownload(
        request: AddDownloadRequestWithExtraInfo
    ): Promise<boolean>

    ping(): Promise<boolean>
}
