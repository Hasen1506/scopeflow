// The account this page was loaded for. api() sends it with every request, and the server refuses a
// request whose session belongs to someone else (two tabs, two accounts).
let account: string | null = null;
export function setPageAccount(value: string | null) { account = value; }
export function pageAccountHeaders(): Record<string, string> { return account ? {'X-ContractLock-Account': account} : {}; }
