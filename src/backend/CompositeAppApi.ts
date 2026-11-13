import {IAppApi} from "~/backend/IAppApi";
import {AddDownloadRequest} from "~/interfaces/AddDownloadRequest";
import _ from "lodash";
import {AddDownloadRequestWithExtraInfo} from "~/interfaces/AddDownloadRequestWithExtraInfo";

export class CompositeAppApi implements IAppApi {
    constructor(
        private readonly allApis: IAppApi[],
        private exposeLogFrom: IAppApi,
    ) {
        if (allApis.length === 0) {
            throw new Error("at least one API is required")
        }
    }

    private shouldUseThisForLog(appApi: IAppApi) {
        return _.isEqual(appApi, this.exposeLogFrom)
    }

    private async action<R>(
        block: (api: IAppApi) => Promise<R>
    ): Promise<R> {
        let error: unknown = null

        for (const api of this.allApis) {
            try {
                return await block(api)
            } catch (e) {
                if (this.shouldUseThisForLog(api)) {
                    error = e
                }
            }
        }

        throw error
    }

    addDownload(request: AddDownloadRequestWithExtraInfo): Promise<boolean> {
        return this.action(api => api.addDownload(request))
    }

    ping(): Promise<boolean> {
        return this.action(api => api.ping())
    }
}
