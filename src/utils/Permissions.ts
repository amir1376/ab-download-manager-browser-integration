import browser, {Permissions} from "webextension-polyfill";
import {distinctUntilChanged, Observable} from "rxjs";

export async function isNativeMessagingPermissionGranted() {
    return await checkBrowserPermissions(["nativeMessaging"]);
}

export function observeIsNativeMessagingPermissionGranted() {
    return observePermissionChange(["nativeMessaging"]);
}

export async function requestNativeMessagingPermission() {
    return await requestBrowserPermission(["nativeMessaging"]);
}

async function requestBrowserPermission(
    requestPermissions: NonNullable<Permissions.Permissions["permissions"]>
) {
    return await browser.permissions.request(
        {
            permissions: requestPermissions,
        }
    )
}

async function checkBrowserPermissions(
    checkPermissions: NonNullable<Permissions.Permissions["permissions"]>
) {
    return await browser.permissions.contains({
        permissions: checkPermissions
    });
}


function observePermissionChange(
    checkPermissions: NonNullable<Permissions.Permissions["permissions"]>
): Observable<boolean> {
    return new Observable<boolean>(subscriber => {
        async function check() {
            try {
                const granted = await checkBrowserPermissions(checkPermissions)
                subscriber.next(granted);
            } catch (error) {
                subscriber.error(error);
            }
        }

        const onAdded = () => check();
        const onRemoved = () => check();

        browser.permissions.onAdded.addListener(onAdded);
        browser.permissions.onRemoved.addListener(onRemoved);

        return () => {
            browser.permissions.onAdded.removeListener(onAdded);
            browser.permissions.onRemoved.removeListener(onRemoved);
        };
    }).pipe(
        distinctUntilChanged()
    );
}
