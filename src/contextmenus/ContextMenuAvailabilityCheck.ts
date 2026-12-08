import browser from "webextension-polyfill";

export function isContextMenuAvailable() {
    return browser.contextMenus !== undefined
}
