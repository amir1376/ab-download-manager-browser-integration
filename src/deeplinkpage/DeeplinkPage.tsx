import React, {useEffect, useState} from "react";
import "~/assets/css/styles.css"
import browser from "webextension-polyfill";
import {createRoot} from "react-dom/client";
import {defineExtensionEntry} from "~/utils/DefineExtensionEntry";
import DeeplinkPageEntryType from "~/utils/EntryPointTypes/DeeplinkPage/DeeplinkPageEntryType";
import {AppIcon} from "~/components/ReactIcons";
import type {AddDownloadRequest} from "~/interfaces/AddDownloadRequest";
import {takeDeeplinkRequest} from "~/backend/DeeplinkRequestStore";
import {createAddDownloadDeeplink} from "~/backend/DeeplinkUrl";
import {z} from "~/utils/Zod";

type LoadResult = { status: "missing" } | { status: "ready", request: AddDownloadRequest }

// Reading from session storage is local and near-instant, so nothing is rendered until it resolves.
function useDeeplinkRequest(): LoadResult | null {
    const [state, setState] = useState<LoadResult | null>(null)
    useEffect(() => {
        const key = new URLSearchParams(location.search).get("key")
        takeDeeplinkRequest(key)
            .then(request => setState(request ? {status: "ready", request} : {status: "missing"}))
            .catch(() => setState({status: "missing"}))
    }, [])
    return state
}

async function closeThisTab() {
    try {
        const returnTabId = z.string().trim().min(1)
            .pipe(z.coerce.number<string>().int().nonnegative())
            .optional().catch(undefined)
            .parse(new URLSearchParams(location.search).get("returnTabId") ?? undefined)
        if (returnTabId !== undefined) {
            const currentTab = await browser.tabs.getCurrent()
            if (currentTab?.active) {
                const previousTab = await browser.tabs.get(returnTabId)
                if (previousTab?.id !== undefined) {
                    await browser.tabs.update(previousTab.id, {active: true})
                }
            }
        }
    } catch (error) {
        console.warn("Could not return to the previous tab", error)
    }
    window.close()
}

function CloseButton() {
    return <button className="btn btn-ghost" onClick={closeThisTab}>
        {browser.i18n.getMessage("deeplink_page_close")}
    </button>
}

function DownloadChoices(props: { request: AddDownloadRequest }) {
    return <div className="flex flex-col space-y-4">
        <p>{browser.i18n.getMessage("deeplink_page_description")}</p>
        <a className="btn btn-primary" href={createAddDownloadDeeplink(props.request)}>
            {browser.i18n.getMessage("deeplink_page_open_app")}
        </a>
        <CloseButton/>
    </div>
}

function DeeplinkPage() {
    const state = useDeeplinkRequest()
    return <div data-theme="dark" className="min-h-screen bg-base-200">
        <div className="max-w-xl mx-auto p-8 flex flex-col space-y-6">
            <div className="flex flex-row items-center space-x-4">
                <AppIcon className="w-10 h-10"/>
                <h1 className="text-2xl">{browser.i18n.getMessage("deeplink_page_title")}</h1>
            </div>
            {state?.status === "ready" && <DownloadChoices request={state.request}/>}
            {state?.status === "missing" && <>
                <p role="alert" className="text-error">
                    {browser.i18n.getMessage("deeplink_page_unavailable")}
                </p>
                <CloseButton/>
            </>}
        </div>
    </div>
}

export default defineExtensionEntry()
    .withType(DeeplinkPageEntryType)
    .withInit(async () => {
        document.title = browser.i18n.getMessage("deeplink_page_title")
        const container = document.getElementById("app")!
        createRoot(container).render(<DeeplinkPage/>)
    })
