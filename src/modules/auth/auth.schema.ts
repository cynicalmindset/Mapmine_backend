// doing auth validation here

import {z} from "zod";

export const registerSchema = z.object({
    email: z.string().email(),
    username: z.string().min(3).max(24).regex(/^[a-zA-Z0-9_]+$/),
    password: z.string().min(6).max(24),
    displayName: z.string().min(3).max(24)
});

export const loginSchema = z.object({
    email: z.string().email(),
    password: z.string().min(5)
});

export const refreshSchema = z.object({
    refreshToken: z.string().min(1)
});