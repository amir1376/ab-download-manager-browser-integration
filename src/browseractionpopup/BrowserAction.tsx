import React, {ReactNode, useEffect, useState} from "react";
import "~/assets/css/styles.css"
import {BaseViewModel, useViewModel} from "~/base/BaseViewModel";
import {action, makeObservable, observable} from "mobx";
import {observer} from "mobx-react-lite"
import {run} from "~/utils/ScopeFunctions";
import * as Configs from "~/configs/Config";
import browser from "webextension-polyfill";
import {AppIcon, NextIcon, SettingsIcon} from "~/components/ReactIcons";
import {sendMessage} from "webext-bridge/popup";
import {DefinedCommands} from "~/message/Commands";
import {defineExtensionEntry} from "~/utils/DefineExtensionEntry";
import {createRoot} from "react-dom/client";
import BrowserActionEntryType from "~/utils/EntryPointTypes/BrowserAction/BrowserActionEntryType";
import {isMobile} from "~/utils/platform/Platform";
import {Disposable} from "~/utils/disposable";
import {convertRxSubscriptionToDisposable} from "~/utils/DisposableUtils";
import * as Permissions from "~/utils/Permissions";

function getHttpHostname(url: string | undefined): string | null {
    if (!url) {
        return null
    }
    try {
        const parsed = new URL(url)
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return null
        }
        return parsed.hostname || null
    } catch (e) {
        return null
    }
}

function getHostnameFromPattern(pattern: string): string | null {
    const trimmed = pattern.trim()
    if (!trimmed || trimmed.includes("*")) {
        return null
    }
    try {
        const hasProtocol = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)
        const parsed = new URL(hasProtocol ? trimmed : `http://${trimmed}`)
        return parsed.hostname.toLowerCase() || null
    } catch (e) {
        return null
    }
}

class BrowserActionViewModel extends BaseViewModel {
    private readonly keys: string[]

    constructor(initialStates: Configs.Config) {
        super();
        makeObservable(this)
        this.keys = Object.keys(initialStates)
        this.keys
            .forEach((k) => {
                // @ts-ignore
                this[k] = initialStates[k]
            })
    }

    private disposable = new Disposable()

    protected setUp() {
        const configChangeSubscription = Configs.getOnChanged().subscribe((config) => {
            this.autoCaptureLinks = config.autoCaptureLinks
            this.popupEnabled = config.popupEnabled
            this.silentAddDownload = config.silentAddDownload
            this.blacklistedUrls = config.blacklistedUrls
        })
        this.disposable.add(convertRxSubscriptionToDisposable(configChangeSubscription))
        run(async () => {
            const activeTabs = await browser.tabs.query({active: true, currentWindow: true})
            this.setCurrentHost(getHttpHostname(activeTabs[0]?.url))
        })
        run(async () => {
            const isAppReachable = await sendMessage(
                DefinedCommands.IS_APP_REACHABLE,
                undefined,
                "background",
            )
            this.setCanReachable(isAppReachable)
        })
    }

    protected cleanUp() {
        this.disposable.dispose()
    }

    @observable
    popupEnabled!: boolean
    @observable
    autoCaptureLinks!: boolean
    @observable
    silentAddDownload!: boolean
    @observable
    blacklistedUrls!: string[]
    @observable
    currentHost: string | null = null

    @observable
    canReachable: boolean | null = null

    @action
    setCanReachable(value: boolean) {
        this.canReachable = value
    }

    @action
    setCurrentHost(value: string | null) {
        this.currentHost = value
    }

    get isCurrentSiteIgnored(): boolean {
        const host = this.currentHost
        if (host === null) {
            return false
        }
        return this.blacklistedUrls.some(url => getHostnameFromPattern(url) === host)
    }

    setIgnoreCurrentSite(ignore: boolean) {
        const host = this.currentHost
        if (!host) {
            return
        }
        const currentUrls = this.blacklistedUrls
        if (ignore) {
            if (currentUrls.some(url => getHostnameFromPattern(url) === host)) {
                return
            }
            Configs.setConfigItem("blacklistedUrls", [...currentUrls, host])
        } else {
            const nextUrls = currentUrls.filter(url => getHostnameFromPattern(url) !== host)
            if (nextUrls.length === currentUrls.length) {
                return
            }
            Configs.setConfigItem("blacklistedUrls", nextUrls)
        }
    }

    setAutoCaptureLinks(value: boolean) {
        Configs.setConfigItem("autoCaptureLinks", value)
    }

    setPopupEnabled(value: boolean) {
        Configs.setConfigItem("popupEnabled", value)
    }

    setSilentAddDownload(value: boolean) {
        Configs.setConfigItem("silentAddDownload", value)
    }

}


function MoreSettings() {
    return <OptionItem
        onClick={() => {
            browser.runtime.openOptionsPage()
            window.close()
        }}
        left={
            browser.i18n.getMessage("browser_action_more_settings")
        }
        right={
            <SettingsIcon className="w-6 h-6"/>
        }
    />

}

function Header(
    props: {
        canReachable: boolean | null
    }
) {
    const reachable = props.canReachable
    let status = run(() => {
        const commonStyles = "text-sm "
        if (reachable === true) {
            return <div className={commonStyles + "text-green-500"}>
                {browser.i18n.getMessage("connection_connected")}
            </div>
        } else if (reachable === false) {
            return <div className={commonStyles + "text-red-500"}>
                {browser.i18n.getMessage("connection_not_connected")}
            </div>
        } else {
            return <div className={commonStyles + ""}>
                {browser.i18n.getMessage("connection_checking")}...
            </div>
        }
    })


    return <div className="p-4 bg-base-200 flex flex-row items-center">
        <AppIcon className="w-8 h-8"/>
        <div className="min-w-[1rem] flex-1"/>
        <div>
            <span>{browser.i18n.getMessage("browser_action_popup_title")}</span>
            {!isMobile() && status}
        </div>
    </div>
}

const BrowserActionUi: React.FC<{
    vm: BrowserActionViewModel
}> = observer((props) => {
    const vm = useViewModel(() => props.vm)
    return <div data-theme="dark" className="m-auto w-max">
        <Header canReachable={vm.canReachable}/>
        <div className="bg-base-200 shadow">
            <PermissionsRequests/>
            <AutoCaptureSection enabled={vm.autoCaptureLinks} toggle={(v) => vm.setAutoCaptureLinks(v)}/>
            <EnableSection enabled={vm.popupEnabled} toggle={(v) => vm.setPopupEnabled(v)}/>
            <SilentAddDownload enabled={vm.silentAddDownload} toggle={(v) => vm.setSilentAddDownload(v)}/>
            <IgnoreWebsiteSection
                host={vm.currentHost}
                ignored={vm.isCurrentSiteIgnored}
                toggle={(v) => vm.setIgnoreCurrentSite(v)}
            />
            <MoreSettings/>
        </div>
    </div>
})

function Divider() {
    return <div className="w-full bg-base-content/20 h-px"/>
}

function OptionItem(
    props: {
        left: ReactNode,
        right: ReactNode,
        onClick: () => void,
    }
) {
    return <div onClick={props.onClick}
                className="flex flex-col space-y-4 hover:bg-primary/10 transition-colors select-none px-4 py-4">
        <div className="flex flex-row items-center">
            {props.left}
            <div className="flex-grow min-w-[1rem]"></div>
            {props.right}
        </div>
    </div>
}

function EnableSection(
    props: {
        enabled: boolean,
        toggle: (v: boolean) => void
    }
) {
    return <OptionItem
        left={
            <div>{browser.i18n.getMessage("config_show_popups")}</div>
        }
        onClick={
            () => props.toggle(!props.enabled)
        }
        right={
            <input
                checked={props.enabled}
                type="checkbox"
                className="checkbox"/>
        }
    />
}

function SilentAddDownload(
    props: {
        enabled: boolean,
        toggle: (v: boolean) => void
    }
) {
    return <OptionItem
        left={
            <div>{browser.i18n.getMessage("config_silent_add_download")}</div>
        }
        onClick={
            () => props.toggle(!props.enabled)
        }
        right={
            <input
                checked={props.enabled}
                type="checkbox"
                className="checkbox"/>
        }
    />
}

function IgnoreWebsiteSection(
    props: {
        host: string | null,
        ignored: boolean,
        toggle: (v: boolean) => void,
    }
) {
    const available = props.host !== null
    return <OptionItem
        left={
            <div className="flex flex-col">
                <div>{browser.i18n.getMessage("config_ignore_this_website")}</div>
                <div className="text-xs opacity-70">
                    {
                        available
                            ? props.host
                            : browser.i18n.getMessage("config_ignore_this_website_unavailable")
                    }
                </div>
            </div>
        }
        onClick={() => {
            if (available) {
                props.toggle(!props.ignored)
            }
        }}
        right={
            <input
                checked={props.ignored}
                disabled={!available}
                type="checkbox"
                className="checkbox"/>
        }
    />
}

function PermissionsRequests() {
    return <>
        <NativeMessagingPermission/>
    </>
}

function NativeMessagingPermission() {
    const [nativeMessagingGranted, setNativeMessagingGranted] = useState<boolean | null>(null)
    useEffect(
        () => {
            Permissions
                .isNativeMessagingPermissionGranted()
                .then(setNativeMessagingGranted)
            const subscription = Permissions
                .observeIsNativeMessagingPermissionGranted()
                .subscribe(setNativeMessagingGranted)
            return () => {
                subscription.unsubscribe()
            }
        }, []
    )

    const shouldRequestPermission = !isMobile() && nativeMessagingGranted === false
    return <>
        {shouldRequestPermission && <PermissionButton
            onClick={() => {
                Permissions.requestNativeMessagingPermission()
            }}
            title={browser.i18n.getMessage("config_native_messaging_host")}
            description={browser.i18n.getMessage("config_native_messaging_grant_permission")}
        />}
    </>
}

function PermissionButton(
    props: {
        title: string,
        description: string,
        onClick: () => void,
    }
) {
    return <OptionItem
        onClick={
            () => {
                props.onClick()
                window.close()
            }
        }
        left={
            <div className="flex flex-col">
            <span>
                {props.title}
            </span>
                <span className="text-warning">
                {props.description}
            </span>
            </div>
        }
        right={
            <NextIcon className="w-6 h-6"/>
        }
    />
}

function AutoCaptureSection(
    props: {
        enabled: boolean,
        toggle: (v: boolean) => void
    }
) {
    return <OptionItem
        onClick={
            () => props.toggle(!props.enabled)
        }
        left={
            <div>{browser.i18n.getMessage("config_auto_capture_links")}</div>
        }
        right={
            <input checked={props.enabled} type="checkbox"
                   className="checkbox"/>
        }
    />
}


export default defineExtensionEntry()
    .withType(BrowserActionEntryType)
    .withInit(async (context) => {
        const vm = new BrowserActionViewModel(context.getLatestConfig())
        const container = document.getElementById("app")!
        createRoot(container).render(
            <BrowserActionUi vm={vm}/>,
        )
    })
