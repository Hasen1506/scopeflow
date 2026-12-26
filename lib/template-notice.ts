import type {BuiltinTemplate} from './templates';

/** What the creator is told when a starter fills the form. What the starter wants them to check is said here, to them, and never written into the scope their client reads. */
export function templateNotice(t: Pick<BuiltinTemplate, 'check'>, {client, defaults}: {client: boolean; defaults: boolean}): string {
  return `Starter template staged${defaults ? ' with your default terms' : ''}. Edit it freely; set ${client ? 'the' : 'the client,'} price and exact quantities before saving.${t.check ? ' ' + t.check : ''}`;
}
