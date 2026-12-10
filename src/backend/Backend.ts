import {createHttpApiClient, HttpApi} from "~/backend/HttpApi";
import {run} from "~/utils/ScopeFunctions";
import * as Configs from "~/configs/Config"
import * as Permissions from "~/utils/Permissions"
import {DownloadRequestItem} from "~/interfaces/DownloadRequestItem";
import {DownloadRequestOptions} from "~/interfaces/DownloadRequestOptions";
import Constants from "~/utils/Constants";
import {IAppApi} from "~/backend/IAppApi";
import {NativeMessagingApi} from "~/backend/NativeMessagingApi";
import {NativeMessagingTransport} from "~/backend/nativemessaging/NativeMessagingTransport";
import {CompositeAppApi} from "~/backend/CompositeAppApi";
import {distinctUntilChanged, map} from "rxjs";
import {DeeplinkApi} from "~/backend/DeeplinkApi";
import {DownloadRequestExtraInfo} from "~/interfaces/DownloadRequestExtraInfo";
import {isMobile} from "~/utils/platform/Platform";

const nativeMessagingTransport = new NativeMessagingTransport(Constants.packageName)

let _isNativeMessagingSupported = false

// lazy init
let httpApi: HttpApi | null = null
// lazy init
let nativeMessaging: NativeMessagingApi | null = null
// lazy init
let deepLinkApi: DeeplinkApi | null = null

function getHttpApi() {
    if (httpApi == null) {
        const config = Configs.getLatestConfig()
        httpApi = createHttpApiClient(config.port)
    }
    return httpApi
}

function getDeepLinkApi() {
    if (deepLinkApi == null) {
        deepLinkApi = new DeeplinkApi()
    }
    return deepLinkApi
}

function getOrInitNativeMessagingApi() {
    if (nativeMessaging == null) {
        nativeMessaging = new NativeMessagingApi(nativeMessagingTransport)
    }
    return nativeMessaging
}

async function initializeNativeMessagingIfSupported() {
    const nativeMessagingApi = getOrInitNativeMessagingApi()
    if (isMobile()) {
        console.log("Native messaging is not available on mobile")
        _isNativeMessagingSupported = false
        return
    }
    if (!await Permissions.isNativeMessagingPermissionGranted()) {
        console.log("Native messaging is not granted")
        _isNativeMessagingSupported = false
        return
    }
    _isNativeMessagingSupported = await nativeMessagingApi.test()
    if (isNativeMessagingSupported()) {
        console.log("Native messaging is reachable")
    } else {
        console.log("Native messaging is not reachable!")
    }
}

export async function boot() {
    await initializeNativeMessagingIfSupported()

    Permissions.observeIsNativeMessagingPermissionGranted()
        .subscribe((granted) => {
            initializeNativeMessagingIfSupported()
        })

    Configs.getOnChanged()
        .pipe(map((config) => config.port))
        .pipe(distinctUntilChanged())
        .subscribe((port) => {
            run(async () => {
                httpApi = createHttpApiClient(port)
            })
        })
}

export function isNativeMessagingSupported(): boolean {
    return _isNativeMessagingSupported
}


function getApi(): IAppApi {
    const config = Configs.getLatestConfig();
    if (config.useDeeplink) {
        return getDeepLinkApi()
    }
    const nativeMessagingApi = getOrInitNativeMessagingApi();
    if (nativeMessagingApi.isConnected()) {
        return nativeMessagingApi
    }
    const httpApi = getHttpApi();

    const priority: IAppApi[] = []
    // first try http which does not require initiating native messaging
    priority.push(httpApi)
    // otherwise try native messaging which can also open the app
    priority.push(nativeMessagingApi)
    if (config.useDeeplinkAsFallback) {
        priority.push(getDeepLinkApi())
    }

    let reportErrorFrom: IAppApi
    if (isNativeMessagingSupported()) {
        // we are interested on native messaging api error in case its supported
        reportErrorFrom = nativeMessagingApi
    } else {
        reportErrorFrom = httpApi
    }

    return new CompositeAppApi(
        priority,
        reportErrorFrom,
    )
}


export async function addDownload(
    downloadRequestItems: DownloadRequestItem[],
    downloadRequestOptions: DownloadRequestOptions,
    downloadRequestExtraInfo: DownloadRequestExtraInfo,
) {
    const api = getApi();
    return await api.addDownload({
        downloadRequest: {
            requestId: crypto.randomUUID(),
            items: downloadRequestItems,
            options: downloadRequestOptions,
        },
        extraInfo: downloadRequestExtraInfo,
    })
}

export async function isAppReachable() {
    const api = getApi();
    try {
        return await api.ping()
    } catch (e) {
        return false
    }
}

export async function httpPing(port: number | null = null) {
    let api: HttpApi
    if (port !== null) {
        api = createHttpApiClient(port)
    } else {
        api = getHttpApi()
    }
    try {
        await api.ping()
        return true
    } catch (e) {
        return false
    }
}

export async function nativeMessagingPing() {
    let api = getOrInitNativeMessagingApi()
    try {
        await api.ping()
        return true
    } catch (e) {
        return false
    }
}


