import {z} from 'zod';

// What the server says when a value is refused. Zod's own wording ("Too small: expected string to have >=3
// characters") is written for programmers; these replies reach people. A message written on a field still wins.
// In a browser it does not try to write code of its own first: the page's policy refuses that (lib/csp.ts), and every try
// is reported as if something had been attacked.
if (typeof window !== 'undefined') z.config({jitless: true});
const n = (v: unknown) => Number(v).toLocaleString('en-US');
z.config({customError: issue => {
  if (issue.code === 'invalid_type') {
    if (issue.input === undefined) return 'Required';
    return issue.expected === 'number' ? 'Enter a number' : issue.expected === 'int' ? 'Use a whole number' : issue.expected === 'string' ? 'Enter text' : 'Check this value';
  }
  if (issue.code === 'too_small') {
    if (issue.origin === 'string') return Number(issue.minimum) <= 1 ? 'This can’t be empty' : `Use at least ${n(issue.minimum)} characters`;
    if (issue.origin === 'number' || issue.origin === 'int') return issue.inclusive === false ? `Use more than ${n(issue.minimum)}` : `Use ${n(issue.minimum)} or more`;
    return `Add at least ${n(issue.minimum)}`;
  }
  if (issue.code === 'too_big') return issue.origin === 'string' ? `Use at most ${n(issue.maximum)} characters` : issue.origin === 'number' || issue.origin === 'int' ? `Use ${n(issue.maximum)} or less` : `Use at most ${n(issue.maximum)}`;
  if (issue.code === 'invalid_format') return 'This is not in the expected format';
  if (issue.code === 'invalid_value') return issue.values.length <= 8 ? `Choose one of: ${issue.values.join(', ')}` : 'Choose a value from the list';
  if (issue.code === 'invalid_union') return 'Check this value';
  if (issue.code === 'unrecognized_keys') return `Not a known field: ${issue.keys.join(', ')}`;
  return undefined;
}});
