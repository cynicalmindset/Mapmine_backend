import type { registerSchema } from "./auth.schema.js";
import { z } from "zod";
import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/AppError.js";
import {
    generateAccessToken,
    generateRefreshToken,
    hashToken
} from "../../utils/token.js";

export async function register(data: z.infer<typeof registerSchema>) {
    const passwordHash = await Bun.password.hash(data.password);

    return prisma.user.create({
        data: {
            email: data.email.toLowerCase(),
            username: data.username.toLowerCase(),
            password_hash: passwordHash,
            profile: {
                create: { displayname: data.displayName }
            },
            stats: {
                create: {}
            }
        },
        select: {
            id: true,
            username: true,
            profile: true
        }
    })
}

export async function login(email: string, password: string) {
    const user = await prisma.user.findUnique({
        where: { email: email.toLowerCase() }
    })

    if (!user || !(await Bun.password.verify(password, user.password_hash))) {
        throw new AppError(401, "Invalid credentials");
    }

    const accessToken = generateAccessToken(user.id);
    const refreshToken = generateRefreshToken();

    await prisma.session.create({
        data: {
            userId: user.id,
            tokenHash: hashToken(refreshToken),
            expiresAt: new Date(Date.now() + 30 * 86400000)
        }
    });

    return { accessToken, refreshToken };
}

export async function refresh(token: string) {
    const newToken = generateRefreshToken();
    const now = new Date();

    return prisma.$transaction(async (tx) => {
        const session = await tx.session.findUnique({
            where: {
                tokenHash: hashToken(token)
            }
        });

        if (!session || session.revokedAt || session.expiresAt <= now) {
            throw new AppError(401, "Invalid session");
        }

        const result = await tx.session.updateMany({
            where: {
                id: session.id,
                revokedAt: null,
                expiresAt: { gt: now }
            },
            data: { revokedAt: now }
        });

        if (result.count !== 1) {
            throw new AppError(401, "Invalid session");
        }

        await tx.session.create({
            data: {
                userId: session.userId,
                tokenHash: hashToken(newToken),
                expiresAt: new Date(now.getTime() + 30 * 86400000)
            }
        });

        return {
            accessToken: generateAccessToken(session.userId),
            refreshToken: newToken
        };
    });
}

export async function logout(token: string) {
    await prisma.session.updateMany({
        where: {
            tokenHash: hashToken(token),
            revokedAt: null
        },
        data: {
            revokedAt: new Date()
        }
    });
}