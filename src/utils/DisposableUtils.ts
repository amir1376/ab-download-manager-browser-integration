import {DisposablePossibleType} from "~/utils/disposable";
import {Unsubscribable} from "rxjs";

export function convertRxSubscriptionToDisposable(
    unsubscribable: Unsubscribable
): DisposablePossibleType {
    return () => {
        unsubscribable.unsubscribe()
    }
}
