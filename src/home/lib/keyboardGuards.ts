const EDITABLE_TAG_NAMES = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }
  if (EDITABLE_TAG_NAMES.has(target.tagName) || target.isContentEditable) {
    return true;
  }
  return Boolean(
    target.closest(
      '[contenteditable="true"], [role="textbox"], [role="combobox"], [role="searchbox"]'
    )
  );
}

export function isCmdOrCtrlK(e: KeyboardEvent): boolean {
  return (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k';
}
