import {z} from 'zod';

/** The JSON Schema of what a route accepts, made from the very schema it checks with, so the two cannot drift. */
export function accepted(schema: z.ZodType, description?: string): Record<string, unknown> {
  const {$schema: _, ...rest} = z.toJSONSchema(schema, {io: 'input', unrepresentable: 'any'});
  return description ? {...rest, description} : rest;
}
