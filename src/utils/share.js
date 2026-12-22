const onPhone = () => !!window.matchMedia?.('(pointer: coarse)').matches;

/**
 * Open the phone's share sheet, or say it couldn't be used so the caller can
 * fall back. Closing the sheet counts as handled: the person changed their mind.
 */
async function openShareSheet(data) {
    if (!onPhone() || !navigator.share || (data.files && !navigator.canShare?.(data))) return false;
    try {
        await navigator.share(data);
    } catch (error) {
        return error?.name === 'AbortError';
    }
    return true;
}

/** Share text on a phone, copy it elsewhere. Resolves to a message to show, or ''. */
export async function shareText(text) {
    if (await openShareSheet({ text })) return '';
    try {
        await navigator.clipboard.writeText(text);
        return 'Copied to clipboard.';
    } catch {
        return 'Could not copy. Try saving the image instead.';
    }
}

/** Share a PNG on a phone, download it elsewhere. */
export async function shareImage(dataUrl, filename) {
    const blob = await (await fetch(dataUrl)).blob();
    if (await openShareSheet({ files: [new File([blob], filename, { type: 'image/png' })] })) return;
    const link = document.createElement('a');
    link.download = filename;
    link.href = dataUrl;
    link.click();
}
