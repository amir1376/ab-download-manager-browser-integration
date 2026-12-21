import React, {ReactNode, useEffect, useMemo, useState} from "react";
import "~/assets/css/styles.css"
import {EventAwareViewModel, useViewModel} from "~/base/BaseViewModel";
import {makeObservable, observable} from "mobx";
import {observer} from "mobx-react-lite"
import {run} from "~/utils/ScopeFunctions";
import * as Configs from "~/configs/Config";
import {Config, configKeys, getDefaultConfig} from "~/configs/Config";
import {constraintIn} from "~/utils/NumberUtils";
import {AppIcon, SettingsIcon} from "~/components/ReactIcons";
import {sendMessage} from "webext-bridge/options"
import {arrayEquals} from "~/utils/ArrayUtils";
import browser from "webextension-polyfill";
import Constants from "~/utils/Constants";
import classNames from "classnames";
import {isBlank} from "~/utils/StringUtils";
import AutoGrowingTextarea from "~/optionsui/AutoGrowingTextarea";
import {DefinedCommands} from "~/message/Commands";
import {Nullable, WithSetters} from "~/utils/Types";
import {defineExtensionEntry} from "~/utils/DefineExtensionEntry";
import {createRoot} from "react-dom/client";
import OptionUiEntryType from "~/utils/EntryPointTypes/OptionUi/OptionUiEntryType";
import {isModifierKey, normalizeShortcut, parseShortcut} from "~/utils/Shortcut";
import {isMac, isMobile} from "~/utils/platform/Platform";
import {Disposable} from "~/utils/disposable";
import {convertRxSubscriptionToDisposable} from "~/utils/DisposableUtils";
import * as Permissions from "~/utils/Permissions";
import {requestNativeMessagingPermission} from "~/utils/Permissions";
import {isContextMenuAvailable} from "~/contextmenus/ContextMenuAvailabilityCheck";

class ToolsViewModelEvent {
}

enum NativeMessagingTestResult {
    PermissionNotGranted,
    Reachable,
    NotReachable,
}

class PortTestResult extends ToolsViewModelEvent {
    constructor(
        public port: number,
        public isSuccess: boolean,
        public message: Nullable<string> = null
    ) {
        super();
    }
}

type ConfigsWithSomeSetters = Omit<WithSetters<Configs.Config>,
    | "setAllowPassDownloadIfAppNotRespond"
    | "setCloseNewTabIfItWasCaptured"
    | "setBypassShortcut"
>

class ToolsViewModel extends EventAwareViewModel<ToolsViewModelEvent> implements ConfigsWithSomeSetters {

    constructor(initialStates: Configs.Config) {
        super();
        makeObservable(this)
        configKeys.forEach((k) => {
            this.setConfigItem(k, initialStates[k])
        })
    }

    readonly defaultConfig = getDefaultConfig();

    private setConfigItem<K extends keyof Config>(key: K, value: Config[K]) {
        (this as Config)[key] = value
    }

    private disposable = new Disposable()

    protected setUp() {
        const cancellConfigListener = Configs.getOnChanged().subscribe((config) => {
            configKeys.forEach((k) => {
                this.setConfigItem(k, config[k])
            })
        })
        const nativeMessagingPermissionListener = Permissions.observeIsNativeMessagingPermissionGranted()
            .subscribe(() => {
                this.testNativeMessaging()
            })
        this.disposable.add(convertRxSubscriptionToDisposable(cancellConfigListener))
        this.disposable.add(convertRxSubscriptionToDisposable(nativeMessagingPermissionListener))

        this.testNativeMessaging()
    }

    protected cleanUp() {
        this.disposable.dispose()
    }

    @observable
    popupEnabled!: boolean

    @observable
    contextMenuEnabled!: boolean

    @observable
    autoCaptureLinks!: boolean

    @observable
    silentAddDownload!: boolean
    @observable
    silentStartDownload!: boolean

    @observable
    port!: number

    @observable
    apiKey!: string

    @observable
    sendHeaders!: boolean

    @observable
    useDeeplink!: boolean

    @observable
    useDeeplinkAsFallback!: boolean

    @observable
    useDeeplinkChoicePage!: boolean

    @observable
    registeredFileTypes!: string[]

    @observable
    blacklistedUrls!: string[]

    @observable
    allowPassDownloadIfAppNotRespond!: boolean

    @observable
    closeNewTabIfItWasCaptured!: boolean

    @observable
    captureFileSizeMinimumKb!: number

    @observable
    bypassShortcut!: string

    setAutoCaptureLinks(value: boolean) {
        Configs.setConfigItem("autoCaptureLinks", value)
    }

    setRegisteredFileTypes(types: string[]) {
        Configs.setConfigItem("registeredFileTypes", [...new Set(types)])
    }

    setBlacklistedUrls(blacklistedUrls: string[]) {
        Configs.setConfigItem("blacklistedUrls", [...new Set(blacklistedUrls)])
    }

    setCaptureFileSizeMinimumKb(value: number) {
        Configs.setConfigItem("captureFileSizeMinimumKb", value)
    }

    setShortCut(value: string) {
        Configs.setConfigItem("bypassShortcut", value)
    }

    setPopupEnabled(value: boolean) {
        Configs.setConfigItem("popupEnabled", value)
    }

    setContextMenuEnabled(value: boolean) {
        Configs.setConfigItem("contextMenuEnabled", value)
    }

    setSilentAddDownload(value: boolean) {
        Configs.setConfigItem("silentAddDownload", value)
    }

    setSilentStartDownload(value: boolean) {
        Configs.setConfigItem("silentStartDownload", value)
    }

    setPort(value: number) {
        Configs.setConfigItem("port", value)
    }

    setApiKey(value: string) {
        Configs.setConfigItem("apiKey", value)
    }

    setSendHeaders(value: boolean) {
        Configs.setConfigItem("sendHeaders", value)
    }

    setUseDeeplink(value: boolean) {
        Configs.setConfigItem("useDeeplink", value)
    }

    setUseDeeplinkAsFallback(value: boolean) {
        Configs.setConfigItem("useDeeplinkAsFallback", value)
    }

    setUseDeeplinkChoicePage(value: boolean) {
        Configs.setConfigItem("useDeeplinkChoicePage", value)
    }

    @observable
    nativeMessagingAvailable: NativeMessagingTestResult | null = null

    testNativeMessaging() {
        run(async () => {
            if (!(await Permissions.isNativeMessagingPermissionGranted())) {
                this.nativeMessagingAvailable = NativeMessagingTestResult.PermissionNotGranted
                return
            }
            const result = await sendMessage(DefinedCommands.TEST_NATIVE_MESSAGING, undefined, "background")
            if (typeof result === "boolean") {
                this.nativeMessagingAvailable = result ? NativeMessagingTestResult.Reachable : NativeMessagingTestResult.NotReachable
            } else {
                console.log("there is no valid result for ping")
            }
        })
    }

    testHttpPort() {
        run(async () => {
            const port = this.port
            const result = await sendMessage(DefinedCommands.TEST_HTTP_PORT, port, "background")
            if (typeof result === "boolean") {
                this.onEvent(new PortTestResult(
                    port, result
                ))
            } else {
                console.log("there is no valid result for ping")
            }
        })
    }

}


const App: React.FC<{
    vm: ToolsViewModel
}> = observer((props) => {
    const vm = useViewModel(() => props.vm)
    useEffect(() => {
        const listener = (event: ToolsViewModelEvent) => {
            if (event instanceof PortTestResult) {
                let str = ""
                if (event.isSuccess) {
                    str += browser.i18n.getMessage(
                        "config_port_connection_success",
                        [`${event.port}`]
                    )
                } else {
                    str += browser.i18n.getMessage(
                        "config_port_connection_fail",
                        [`${event.port}`]
                    )
                    if (event.message) {
                        str += `\n${event.message}`
                    }
                }
                alert(str)
            }
        }
        vm.addEventListener(listener)
        return () => vm.removeEventListener(listener)
    });
    return <div data-theme="dark" className="w-full max-w-96 mx-auto">
        <Header/>
        <SettingsSection vm={vm}/>
        <Footer/>
    </div>
})

function Header() {
    return <div className="p-4 flex flex-col justify-center items-center space-y-4">
        <AppIcon className="w-16 h-16"/>
        <span>{browser.i18n.getMessage("option_ui_title")}</span>
    </div>
}

function Footer() {
    return <div className="p-4 flex flex-col justify-center items-center space-y-4">
        <span className="">
            {browser.i18n.getMessage("note_about_app_must_be_installed_first")}
            {" "}<a target="_blank"
                    className="link link-primary"
                    href={Constants.downloadAppUrl}>
            {<span>{browser.i18n.getMessage("download_abdm_app")
            }</span>}
            </a>
        </span>
        <Divider/>
        <div>
            <span>❤️ | </span>
            <span>{browser.i18n.getMessage("support_by_rating")}</span>
        </div>
        <Divider/>
        <div className="flex flex-row flex-wrap space-x-4">
            <a target="_blank" className="link link-primary"
               href={Constants.website}>{browser.i18n.getMessage("project_website")}</a>
            <a target="_blank" className="link link-primary"
               href={Constants.repository}>{browser.i18n.getMessage("project_source_code")}</a>
        </div>
    </div>
}

const SettingsSection: React.FC<{ vm: ToolsViewModel }> = observer((props) => {
    const vm = props.vm
    const isMobileTarget = isMobile();
    const contextMenuAvailable = isContextMenuAvailable();
    return <div className="bg-base-200">
        <div className="p-4 flex flex-row flex-nowrap items-center space-x-4">
            <SettingsIcon className="w-8 h-8"/>
            <span>{browser.i18n.getMessage("settings")}</span>
        </div>

        <div className="p-4 bg-base-200 shadow">
            <AutoCaptureSection
                value={vm.autoCaptureLinks}
                toggle={(v) => vm.setAutoCaptureLinks(v)}
                fileTypes={vm.registeredFileTypes}
                defaultFileTypes={vm.defaultConfig.registeredFileTypes}
                blacklistedUrls={vm.blacklistedUrls}
                defaultBlacklistedUrls={vm.defaultConfig.blacklistedUrls}
                setFileTypes={types => vm.setRegisteredFileTypes(types)}
                setBlacklistedUrls={urls => vm.setBlacklistedUrls(urls)}
                captureFileSizeMinimumKb={vm.captureFileSizeMinimumKb}
                setCaptureFileSizeMinimumKb={(v) => vm.setCaptureFileSizeMinimumKb(v)}
                bypassShortcut={vm.bypassShortcut}
                defaultBypassShortcut={vm.defaultConfig.bypassShortcut}
                setBypassShortcut={(v) => vm.setShortCut(v)}
            />
            <Divider/>
            <ShowPopupSection value={vm.popupEnabled} toggle={(v) => vm.setPopupEnabled(v)}/>
            <Divider/>
            {
                contextMenuAvailable && <>
                    <ContextMenuEnabledSection value={vm.contextMenuEnabled} toggle={(v) => vm.setContextMenuEnabled(v)}/>
                    <Divider/>
                </>
            }
            <SilentDownloadSection
                silentAddEnabled={vm.silentAddDownload}
                setSilentAddEnabled={(v) => vm.setSilentAddDownload(v)}
                silentStartEnabled={vm.silentStartDownload}
                setSilentStartEnabled={(v) => vm.setSilentStartDownload(v)}
            />
            {
                !isMobileTarget && <>
                    <Divider/>
                    <NativeMessagingSection
                        isNativeMessagingReachable={vm.nativeMessagingAvailable}
                        onRequestPermission={
                            () => {
                                run(async () => {
                                    try {
                                        await requestNativeMessagingPermission()
                                    } catch (e) {
                                        console.error(e)
                                    }
                                })
                            }
                        }
                    />
                    <Divider/>
                    <HttpApiSection
                        port={vm.port}
                        setPort={(p) => vm.setPort(p)}
                        apiKey={vm.apiKey}
                        setApiKey={(p) => vm.setApiKey(p)}
                        onRequestTestPort={() => vm.testHttpPort()}
                    />
                </>
            }
            <Divider/>
            <UseDeepLinkSection
                canChangeDeeplinkState={!isMobileTarget}
                useDeeplink={vm.useDeeplink}
                setUseDeeplink={(v) => vm.setUseDeeplink(v)}
                useDeeplinkAsFallback={vm.useDeeplinkAsFallback}
                setUseDeeplinkAsFallback={(v) => vm.setUseDeeplinkAsFallback(v)}
                useDeeplinkChoicePage={vm.useDeeplinkChoicePage}
                setUseDeeplinkChoicePage={(v) => vm.setUseDeeplinkChoicePage(v)}
            />
            <Divider/>
            <SendCookiesSection enabled={vm.sendHeaders} toggle={(v) => vm.setSendHeaders(v)}/>
        </div>
    </div>
})

function Divider() {
    return <div className="w-full bg-base-content/20 h-px my-4"/>
}

function OptionItem(
    props: {
        title: ReactNode,
        toggle: ReactNode,
        description: ReactNode,
        enabled?: boolean,
        className?: string,
    }
) {
    const enabled = props.enabled ?? true
    const className = props.className ?? ""
    return <div className={className}>
        <div className={
                 classNames(
                     "flex flex-col space-y-4",
                     enabled ? "" : "cursor-not-allowed opacity-50",
                 )
             }>
            <div className="flex flex-row items-center">
                {props.title}
                <div className="flex-grow"></div>
                {props.toggle}
            </div>
            <div className="opacity-80">
                {props.description}
            </div>
        </div>
    </div>
}

function ShowPopupSection(
    props: {
        value: boolean,
        toggle: (v: boolean) => void
    }
) {
    return <OptionItem
        title={
            <div>{browser.i18n.getMessage("config_show_popups")}</div>
        }
        toggle={
            <input checked={props.value} onChange={event => props.toggle(event.target.checked)} type="checkbox"
                   className="checkbox"/>
        }
        description={
            <div>{browser.i18n.getMessage("config_show_popups_description")}</div>
        }
    />
}

function ContextMenuEnabledSection(
    props: {
        value: boolean,
        toggle: (v: boolean) => void
    }
) {
    return <OptionItem
        title={
            <div>{browser.i18n.getMessage("config_context_menu")}</div>
        }
        toggle={
            <input checked={props.value} onChange={event => props.toggle(event.target.checked)} type="checkbox"
                   className="checkbox"/>
        }
        description={
            <div>{browser.i18n.getMessage("config_context_menu_description")}</div>
        }
    />
}

function SilentDownloadSection(
    props: {
        silentAddEnabled: boolean,
        silentStartEnabled: boolean,
        setSilentAddEnabled: (v: boolean) => void,
        setSilentStartEnabled: (v: boolean) => void,
    }
) {
    return <div>
        <OptionItem
            title={
                <div>{browser.i18n.getMessage("config_silent_add_download")}</div>
            }
            toggle={
                <input checked={props.silentAddEnabled}
                       onChange={event => props.setSilentAddEnabled(event.target.checked)} type="checkbox"
                       className="checkbox"/>
            }
            description={
                <div>{browser.i18n.getMessage("config_silent_add_download_description")}</div>
            }
        />
        <OptionItem
            className="px-4 pt-4"
            enabled={props.silentAddEnabled}
            title={
                <div>{browser.i18n.getMessage("config_silent_start_download")}</div>
            }
            toggle={
                <input
                    checked={props.silentStartEnabled}
                    onChange={event => {
                        if (!props.silentAddEnabled) {
                            return
                        }
                        props.setSilentStartEnabled(event.target.checked)
                    }}
                    type="checkbox"
                    className={classNames(
                        "checkbox",
                        !props.silentAddEnabled && "input-disabled"
                    )}
                />
            }
            description={
                <div>{browser.i18n.getMessage("config_silent_start_download_description")}</div>
            }
        />
    </div>
}

function AutoCaptureSection(
    props: {
        value: boolean,
        toggle: (v: boolean) => void,
        fileTypes: string[]
        setFileTypes: (fileTypes: string[]) => void,
        defaultFileTypes: string[],

        blacklistedUrls: string[]
        setBlacklistedUrls: (urls: string[]) => void,
        defaultBlacklistedUrls: string[],
        captureFileSizeMinimumKb: number,
        setCaptureFileSizeMinimumKb: (n: number) => void,
        bypassShortcut: string,
        defaultBypassShortcut: string,
        setBypassShortcut: (s: string) => void,
    }
) {
    const [fileTypesString, setFileTypesString] = useState<string>(() => {
        return props.fileTypes.join(" ")
    })
    const canBeResetTypes = useMemo(() => {
        return !arrayEquals(props.defaultFileTypes, props.fileTypes)
    }, [props.fileTypes])
    useEffect(() => {
        props.setFileTypes(
            fileTypesString
                .split(" ")
                .filter(l => !isBlank(l))
        )
    }, [fileTypesString]);
    useEffect(() => {
        setFileTypesString(props.fileTypes.join(" "))
    }, [canBeResetTypes]);

    const [urlsString, setUrlsString] = useState<string>(() => props.blacklistedUrls.join("\n"))
    const canBeResetBlacklistedUrls = useMemo(() => {
        return !arrayEquals(props.defaultBlacklistedUrls, props.blacklistedUrls)
    }, [props.blacklistedUrls])
    useEffect(() => {
        props.setBlacklistedUrls(
            urlsString
                .split("\n")
                .filter(l => !isBlank(l))
        )
    }, [urlsString]);
    useEffect(() => {
        setUrlsString(current => {
            const currentUrls = current
                .split("\n")
                .filter(l => !isBlank(l))
            if (arrayEquals(currentUrls, props.blacklistedUrls)) {
                return current
            }
            return props.blacklistedUrls.join("\n")
        })
    }, [props.blacklistedUrls]);

    return <OptionItem
        title={
            <div>{browser.i18n.getMessage("config_auto_capture_links")}</div>
        }
        toggle={
            <input checked={props.value} onChange={event => props.toggle(event.target.checked)} type="checkbox"
                   className="checkbox"/>
        }
        description={
            <div className="flex flex-col">
                <div>{browser.i18n.getMessage("config_auto_capture_links_description")}</div>
                <div className="mt-2"/>
                <AutoGrowingTextarea
                    className="textarea"
                    value={fileTypesString}
                    onChange={(event) => {
                        setFileTypesString(event.target.value.toLowerCase())
                    }}
                />
                {
                    canBeResetTypes && (
                        <div
                            onClick={() => props.setFileTypes(props.defaultFileTypes)}
                            className="link">
                            {browser.i18n.getMessage("reset_to_default")}
                        </div>
                    )
                }
                <div className="mt-2"/>
                <div>{browser.i18n.getMessage("config_auto_capture_links_file_extensions_description")}</div>
                <div className="mt-3"/>
                <div>Ignored Url patterns</div>
                <div className="mt-2"/>
                <AutoGrowingTextarea
                    className="textarea"
                    value={urlsString}
                    onChange={(event) => {
                        setUrlsString(event.target.value)
                    }}
                />
                {
                    canBeResetBlacklistedUrls && (
                        <div
                            onClick={() => props.setBlacklistedUrls(props.defaultBlacklistedUrls)}
                            className="link">
                            {browser.i18n.getMessage("reset_to_default")}
                        </div>
                    )
                }
                <div className="mt-2"/>
                <div>{browser.i18n.getMessage("config_blacklisted_urls_description")}</div>
                <div className="mt-3"/>
                <div className="flex flex-col space-y-2">
                    <label>{browser.i18n.getMessage("config_capture_file_size_limit_kb")}</label>
                    <div className="flex items-center space-x-2">
                        <select
                            value={props.captureFileSizeMinimumKb}
                            onChange={(e) => props.setCaptureFileSizeMinimumKb(Number(e.target.value))}
                            className="select select-sm flex-1"
                        >
                            <option value={0}>Custom / No limit</option>
                            <option value={102400}>100 MB</option>
                            <option value={512000}>500 MB</option>
                            <option value={1048576}>1 GB</option>
                        </select>
                    </div>
                    <div className="flex items-center space-x-2">
                        <label className="text-sm">Custom value:</label>
                        <input
                            type="number"
                            min={0}
                            placeholder="Enter KB"
                            value={props.captureFileSizeMinimumKb}
                            onChange={(e) => props.setCaptureFileSizeMinimumKb(Number(e.target.value || 0))}
                            className="input input-sm w-40"
                        />
                        <span className="text-xs text-muted">KB</span>
                    </div>
                </div>
                <div className="mt-2"/>
                <div className="flex flex-col space-y-2">
                    <label>{browser.i18n.getMessage("config_bypass_shortcut")}</label>
                    <ShortcutCapture
                        value={props.bypassShortcut}
                        defaultValue={props.defaultBypassShortcut}
                        onChange={props.setBypassShortcut}
                    />
                </div>
                <div>{browser.i18n.getMessage("config_bypass_shortcut_description")}</div>
            </div>
        }
    />
}

function ShortcutCapture(
    props: {
        value: string,
        defaultValue?: string,
        onChange: (shortcut: string) => void,
        className?: string,
    }
) {
    const [isCapturing, setIsCapturing] = useState(false)
    const [heldModifiers, setHeldModifiers] = useState<string[]>([])
    const canBeReset = useMemo(() => {
        return props.defaultValue !== undefined && props.defaultValue !== props.value
    }, [props.defaultValue, props.value])
    // ctrl+click is the secondary click on mac, the click never reaches the page
    const isUnusableOnMac = useMemo(() => {
        return isMac() && parseShortcut(props.value).includes("Control")
    }, [props.value])

    function stopCapturing(target: EventTarget | null) {
        setHeldModifiers([])
        setIsCapturing(false)
        ;(target as HTMLElement | null)?.blur()
    }

    function modifiersOf(e: React.KeyboardEvent): string[] {
        const modifiers: string[] = []
        if (e.ctrlKey) modifiers.push("Control")
        if (e.altKey) modifiers.push("Alt")
        if (e.shiftKey) modifiers.push("Shift")
        if (e.metaKey) modifiers.push("Meta")
        return modifiers
    }

    return <div className="flex flex-col space-y-2">
        <div className="flex items-center space-x-2">
            <input
                type="text"
                readOnly
                value={isCapturing ? normalizeShortcut(heldModifiers) : props.value}
                placeholder={
                    isCapturing
                        ? browser.i18n.getMessage("config_press_a_key")
                        : props.value
                }
                onFocus={() => setIsCapturing(true)}
                onBlur={() => {
                    setHeldModifiers([])
                    setIsCapturing(false)
                }}
                onKeyDown={(e) => {
                    // tab is left alone, it is the only way out of the field with the keyboard
                    if (e.key === "Tab") {
                        stopCapturing(null)
                        return
                    }
                    e.preventDefault()
                    e.stopPropagation()
                    // escape cancels and keeps the previous shortcut
                    if (e.key === "Escape") {
                        stopCapturing(e.target)
                        return
                    }
                    const modifiers = modifiersOf(e)
                    if (isModifierKey(e.key)) {
                        setHeldModifiers(modifiers)
                        return
                    }
                    props.onChange(normalizeShortcut([...modifiers, e.key]))
                    stopCapturing(e.target)
                }}
                onKeyUp={(e) => {
                    // a shortcut made only of modifiers is taken when the first one is released
                    if (!isCapturing || heldModifiers.length === 0) {
                        return
                    }
                    e.preventDefault()
                    props.onChange(normalizeShortcut(heldModifiers))
                    stopCapturing(e.target)
                }}
                className={classNames(
                    "input input-sm flex-1 cursor-pointer select-none",
                    isCapturing && "input-primary ring-2 ring-primary",
                    props.className
                )}
            />
        </div>
        {
            isUnusableOnMac && (
                <div className="text-warning">
                    {browser.i18n.getMessage("config_bypass_shortcut_control_mac_warning")}
                </div>
            )
        }
        {
            canBeReset && (
                <div
                    onClick={() => props.defaultValue !== undefined && props.onChange(props.defaultValue)}
                    className="link">
                    {browser.i18n.getMessage("reset_to_default")}
                </div>
            )
        }
    </div>
}

function HttpApiSection(
    props: {
        port: number,
        setPort: (number: number) => void,
        apiKey: string,
        setApiKey: (key: string) => void,
        onRequestTestPort: () => void,
    }
) {
    const [value, setValue] = useState(props.port)
    useEffect(() => {
        setValue(props.port)
    }, [props.port])

    function emitData() {
        const newPort = constraintIn(value, Configs.MIN_ALLOWED_PORT, Configs.MAX_ALLOWED_PORT)
        setValue(newPort)
        props.setPort(newPort)
    }

    return <div>
        <OptionItem
            title={
                <div>{browser.i18n.getMessage("config_port")}</div>
            }
            toggle={
                <>
                    <input
                        value={value}
                        onBlur={() => emitData()}
                        onChange={(event) => {
                            const v = event.target.value
                            const n = Number.parseInt(v)
                            if (Number.isNaN(n)) {
                                return
                            }
                            setValue(n)
                        }}
                        type="number" className="w-32 input"/>
                    <button onClick={() => props.onRequestTestPort()} className="btn btn-primary normal-case">
                        {browser.i18n.getMessage("test")}
                    </button>
                </>
            }
            description={
                <div>
                    {browser.i18n.getMessage("config_port_description")}
                </div>
            }
        />
        <OptionItem
            className="px-4 pt-4"
            title={
                <div>{browser.i18n.getMessage("config_api_key")}</div>
            }
            toggle={
                <input
                    value={props.apiKey}
                    onChange={event => {
                        props.setApiKey(event.target.value)
                    }}
                    type="text"
                    className={classNames(
                        "input",
                    )}
                />
            }
            description={
                <div>{browser.i18n.getMessage("config_api_key_description")}</div>
            }
        />
    </div>
}

function NativeMessagingSection(
    props: {
        isNativeMessagingReachable: NativeMessagingTestResult | null
        onRequestPermission: () => void,
    }
) {
    let reachableContent
    switch (props.isNativeMessagingReachable) {
        case NativeMessagingTestResult.Reachable:
            reachableContent = <div className="text-success font-bold">
                {browser.i18n.getMessage("config_native_messaging_host_reachable")}
            </div>
            break;
        case NativeMessagingTestResult.NotReachable:
            reachableContent = <div className="text-warning font-bold">
                {browser.i18n.getMessage("config_native_messaging_host_not_reachable")}
            </div>
            break;
        case NativeMessagingTestResult.PermissionNotGranted:
            reachableContent = <div
                onClick={() => props.onRequestPermission()}
                className="btn btn-warning">
                {browser.i18n.getMessage("config_native_messaging_grant_permission")}
            </div>
            break;
    }

    return <div>
        <OptionItem
            title={
                <div>{browser.i18n.getMessage("config_native_messaging_host")}</div>
            }
            toggle={reachableContent}
            description={
                <div>
                    {browser.i18n.getMessage("config_native_messaging_host_description")}
                </div>
            }
        />
    </div>
}

function UseDeepLinkSection(
    props: {
        canChangeDeeplinkState: boolean,
        useDeeplink: boolean,
        setUseDeeplink: (v: boolean) => void,
        useDeeplinkAsFallback: boolean,
        setUseDeeplinkAsFallback: (v: boolean) => void,
        useDeeplinkChoicePage: boolean,
        setUseDeeplinkChoicePage: (v: boolean) => void,
    }
) {
    const useFallbackEnabled = !props.useDeeplink
    return <div>
        <OptionItem
            enabled={props.canChangeDeeplinkState}
            title={
                <div>{browser.i18n.getMessage("config_use_deeplink")}</div>
            }
            toggle={
                <input checked={props.useDeeplink} onChange={e => props.setUseDeeplink(e.target.checked)}
                       type="checkbox"
                       className="checkbox"/>
            }
            description={
                <div>
                    {browser.i18n.getMessage("config_use_deeplink_description")}
                </div>
            }
        />
        <Divider/>
        <OptionItem
            enabled={useFallbackEnabled}
            title={
                <div>{browser.i18n.getMessage("config_use_deeplink_as_fallback")}</div>
            }
            toggle={
                <input checked={props.useDeeplinkAsFallback}
                       onChange={e => {
                           if (!useFallbackEnabled) {
                               return
                           }
                           props.setUseDeeplinkAsFallback(e.target.checked)
                       }}
                       type="checkbox"
                       className={classNames(
                           !useFallbackEnabled && "input-disabled",
                           "checkbox"
                       )}/>
            }
            description={
                <div>
                    {browser.i18n.getMessage("config_use_deeplink_as_fallback_description")}
                </div>
            }
        />
        <Divider/>
        <OptionItem
            title={
                <div>{browser.i18n.getMessage("config_use_deeplink_choice_page")}</div>
            }
            toggle={
                <input checked={props.useDeeplinkChoicePage}
                       onChange={e => props.setUseDeeplinkChoicePage(e.target.checked)}
                       type="checkbox"
                       className="checkbox"/>
            }
            description={
                <div>
                    {browser.i18n.getMessage("config_use_deeplink_choice_page_description")}
                </div>
            }
        />
    </div>
}

function SendCookiesSection(
    props: {
        enabled: boolean,
        toggle: (v: boolean) => void
    }
) {
    return <OptionItem
        title={
            <div>{browser.i18n.getMessage("config_send_cookies")}</div>
        }
        toggle={
            <input checked={props.enabled} onChange={e => props.toggle(e.target.checked)} type="checkbox"
                   className="checkbox"/>
        }
        description={
            <div>
                {browser.i18n.getMessage("config_send_cookies_descrption")}
            </div>
        }
    />
}

export default defineExtensionEntry()
    .withType(OptionUiEntryType)
    .withInit(async (ctx) => {
        const vm = new ToolsViewModel(ctx.getLatestConfig())
        document.title = browser.i18n.getMessage("option_ui_title")
        const container = document.getElementById("app")!
        createRoot(container).render(
            <App vm={vm}/>
        )
    })
