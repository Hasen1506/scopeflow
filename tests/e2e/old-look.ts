/**
 * For specs that walk the old look (one page per project, a Projects list, "Sign out" in the header): the browser of
 * someone who chose it. Everyone else gets the new look, which new-look, write-page, payer-side, plan-page and
 * panels-language walk. Use: test.use({storageState: OLD_LOOK}).
 */
export const OLD_LOOK = {
  cookies: [],
  origins: [{origin: new URL(process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173').origin, localStorage: [{name: 'termslock:theme', value: 'a'}, {name: 'termslock:mode', value: 'dark'}]}],
};
