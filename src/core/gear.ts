import { z } from 'zod';

export const GEAR_CATEGORIES = [
  'camera',
  'microphone',
  'lighting',
  'audio',
  'capture',
  'controller',
  'desk',
  'software',
  'other',
] as const;
export const gearItemSchema = z.object({
  id: z.string().regex(/^[\w-]{1,60}$/),
  name: z.string().trim().min(1).max(100),
  category: z.enum(GEAR_CATEGORIES),
  notes: z.string().trim().max(500),
  /** Where the person bought or reviewed it. Must be https. Never added by LIVELOOM. */
  link: z
    .string()
    .max(500)
    .regex(/^(https:\/\/.+)?$/, 'must start with https://'),
  /** Free text the owner types, such as "about $120 when I bought it". LIVELOOM never fills this in. */
  price: z.string().trim().max(60),
  /** True for items that exist only to show how the page looks. */
  sample: z.boolean(),
  featured: z.boolean(),
});
export const gearListSchema = z.array(gearItemSchema).max(100);
export type GearItem = z.infer<typeof gearItemSchema>;

/** Placeholder entries, clearly marked. They carry no price, brand, link or specification. */
export const sampleGear = (): GearItem[] => [
  {
    id: 'sample-camera',
    name: 'Sample: your camera',
    category: 'camera',
    notes: 'Replace this with the camera you use.',
    link: '',
    price: '',
    sample: true,
    featured: false,
  },
  {
    id: 'sample-mic',
    name: 'Sample: your microphone',
    category: 'microphone',
    notes: 'Replace this with the microphone you use.',
    link: '',
    price: '',
    sample: true,
    featured: false,
  },
];
