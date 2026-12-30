import { z } from 'zod';

/** One value to ask a person for before a sign-in. `label` and `help` are text to show. */
export const InputField = z
  .strictObject({
    key: z.string().min(1),
    label: z.string().min(1),
    help: z.string().exactOptional(),
    type: z.enum(['text', 'secret', 'url', 'choice']),
    required: z.boolean(),
    /** Type `choice` only. */
    options: z
      .array(z.strictObject({ value: z.string(), label: z.string() }).readonly())
      .readonly()
      .exactOptional(),
  })
  .readonly();
export type InputField = z.infer<typeof InputField>;
