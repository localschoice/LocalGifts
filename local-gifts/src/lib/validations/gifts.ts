import { z } from 'zod';

export const createGiftSchema = z.object({
  title: z.string().min(3, 'Title is required').max(100),
  description: z.string().min(10, 'Description must be at least 10 characters'),
  value_cents: z.number().min(100, 'Value must be at least €1'),
  discount_percentage: z.number().min(0).max(100).optional(),
  quantity: z.number().min(1, 'Quantity must be at least 1'),
  expirationDate: z.string().datetime('Invalid date format'),
  termsAndConditions: z.string().optional(),
  image_url: z.string().url('Invalid image URL').optional(),
});

export type CreateGiftInput = z.infer<typeof createGiftSchema>;

export const updateGiftSchema = createGiftSchema.partial();

export type UpdateGiftInput = z.infer<typeof updateGiftSchema>;

export const redeemGiftSchema = z.object({
  giftCode: z.string().min(3, 'Invalid gift code'),
  recipientEmail: z.string().email('Invalid email').optional(),
});

export type RedeemGiftInput = z.infer<typeof redeemGiftSchema>;
