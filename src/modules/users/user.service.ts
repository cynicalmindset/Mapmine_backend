import type z from "zod";
import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/AppError.js";
import type { updateProfileSchema } from "./user.schema.js";
import {
    uploadImage,
    deleteImage,
    validateImage,
    getImageUrl
} from "../../services/storage.service.js";

export function getme(userId:string){
    return prisma.user.findUnique({
        where:{id:userId},
         select: {
            id: true,
            username: true,
            email: true,
            profile: true,
            stats: true
        }
    })
}

//update profile
export function updateProfile(userId:string, data: z.infer<typeof updateProfileSchema>){
    const updateData: {
        displayname?: string;
        bio?: string | null;
        avatarUrl?: string | null;
        isPublic?: boolean;
    } = {};

    if (data.displayName !== undefined) updateData.displayname = data.displayName;
    if (data.bio !== undefined) updateData.bio = data.bio;
    if (data.avatarUrl !== undefined) updateData.avatarUrl = data.avatarUrl;
    if (data.isPublic !== undefined) updateData.isPublic = data.isPublic;

    return prisma.profile.update({
        where:{userId},
        data: updateData
    });
}

export async function getPublicProfile(username: string) {
    const user = await prisma.user.findFirst({
        where: {
            username: username.toLowerCase(),
            profile: { isPublic: true }
        },
        select: {
            id: true,
            username: true,
            profile: true,
            stats: true
        }
    });

    if (!user) throw new AppError(404, "Profile not found");

    return user;
}

// udpate social links
export function upsertSocialLink(userId: string, platform: string, url: string){
    return prisma.socialLink.upsert({
        where:{
            userId_platform:{userId,platform}
        },
        update:{url},
        create:{userId,platform,url}
    })
}
// delte socila links
export function deltesociallink(
     userId: string, platform: string
){
    return prisma.socialLink.deleteMany({
        where:{userId,platform}
    })
}

//avatar service
export async function updateAvatar(userId: string, buffer: Buffer) {
    await validateImage(buffer);

    const profile = await prisma.profile.findUniqueOrThrow({
        where: { userId }
    });

    const image = await uploadImage(buffer, "avatars");

    try {
        await prisma.profile.update({
            where: { userId },
            data: {
                avatarPublicId: image.public_id,
                avatarUrl: null
            }
        });
    } catch (err) {
        await deleteImage(image.public_id).catch(console.error);
        throw err;
    }

    if (profile.avatarPublicId) {
        await deleteImage(profile.avatarPublicId).catch(console.error);
    }

    return {
    message: "Avatar updated",
    avatarUrl: getImageUrl(image.public_id)
};
}

