export const SELECTION_MESSAGE_KEYS = [
    'message-selection',
    'message-selection-required',
    'message-path-selection',
] as const;

interface MessageApi {
    destroy: (key?: string) => void;
}

export function clearSelectionFeedback(messageApi: MessageApi): void {
    SELECTION_MESSAGE_KEYS.forEach((key) => messageApi.destroy(key));
}
