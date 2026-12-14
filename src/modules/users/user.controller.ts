import type { Request, Response, NextFunction } from "express";
import { deltesociallink, getme, getPublicProfile, updateAvatar, updateProfile, upsertSocialLink } from "./user.service.js";
import { AppError } from "../../utils/AppError.js";
import { socialLinkSchema, updateProfileSchema } from "./user.schema.js";

export async function getmecontroller(req: Request, res: Response, next: NextFunction){
    try {
        const user = await getme(res.locals.userId);
        if (!user) throw new AppError(404, "User not found");
        res.json(user);
    } catch (error) {
        next(error);
    }
}

//update profile controller
export async function updateProfileController(req: Request, res: Response, next: NextFunction){
    try {
        const data = updateProfileSchema.parse(req.body);
        res.json(await updateProfile(res.locals.userId, data))
    } catch (error) {
        next(error);
    }
}

//get public profile controller
export async function getPublicProfileController(
    req: Request, res: Response, next: NextFunction
) {
    try {
        const username = String(req.params.username);
        res.json(await getPublicProfile(username));
    } catch (err) {
        next(err);
    }
}

// social like upsert and delete controller
export async function upsertSocialController(
    req: Request, res: Response, next: NextFunction
) {
    try {
        const { platform, url } = socialLinkSchema.parse(req.body);
        res.json(await upsertSocialLink(
            res.locals.userId, platform, url
        ));
    } catch (err) {
        next(err);
    }
}

export async function deleteSocialController(
    req: Request, res: Response, next: NextFunction
) {
    try {
        await deltesociallink(
            res.locals.userId, String(req.params.platform)
        );
        res.sendStatus(204);
    } catch (err) {
        next(err);
    }
}

export async function updateAvatarController(
    req: Request, res: Response, next: NextFunction
) {
    try {
        if (!req.file) throw new AppError(400, "Image required");

        res.json(await updateAvatar(
            res.locals.userId,
            req.file.buffer
        ));
    } catch (err) {
        next(err);
    }
}