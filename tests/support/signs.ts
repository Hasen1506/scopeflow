/**
 * Runs in the page: every sign and currency mark that is not drawn just left of its number. In a line that runs from
 * right to left the browser may put "$945.00" on the screen as "945.00$", so the place on the screen is measured.
 */
export const signsOutOfPlace = (): string[] => {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), wrong: string[] = [];
  const left = (node: Node, at: number) => { const r = document.createRange(); r.setStart(node, at); r.setEnd(node, at + 1); return r.getBoundingClientRect(); };
  while (walk.nextNode()) {
    const node = walk.currentNode, text = node.textContent ?? '';
    if (node.parentElement?.closest('script,style,noscript')) continue;
    for (const m of text.matchAll(/(?<![\d\p{L}])(?:[+−-]?[$€£₹¥]|[+−-](?=\d))\s?(?=\d)/gu)) {
      const mark = left(node, m.index), digit = left(node, m.index + m[0].length);
      if (mark.width && digit.width && Math.abs(mark.top - digit.top) < 4 && mark.left > digit.left) wrong.push(text.trim().slice(0, 80));
    }
  }
  return wrong;
};
