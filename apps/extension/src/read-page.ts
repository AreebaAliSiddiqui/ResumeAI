/**
 * Runs in the open page after a click, and only then. The value of the last expression is the
 * result of tabs.executeScript, so this file must not import or export anything.
 */
(() => {
  const MIN_MAIN_CHARS = 200;
  let root: HTMLElement | null = null;
  let text = '';
  for (const element of document.querySelectorAll<HTMLElement>('main, [role="main"], article')) {
    if (element.innerText.length > text.length) {
      root = element;
      text = element.innerText;
    }
  }
  if (text.trim().length < MIN_MAIN_CHARS) {
    // Not every page has a body: an SVG or XML file does not.
    root = document.querySelector('body');
    text = root?.innerText ?? '';
  }
  const headings = [...(root?.querySelectorAll('h1') ?? [])].map((h1) => h1.innerText.trim());
  return { url: location.href, heading: headings.find(Boolean) ?? '', text };
})();
