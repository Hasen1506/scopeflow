/** What a job needs of db/connection.mjs. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows as pg returns them
export type Row = Record<string, any>;
export type Rows = Row[] & {count: number};
export type Sql = {
  (parts: TemplateStringsArray, ...values: unknown[]): Promise<Rows>;
  unsafe(text: string, values?: unknown[]): Promise<Rows>;
  begin<T>(work: (tx: Sql) => Promise<T>): Promise<T>;
};
