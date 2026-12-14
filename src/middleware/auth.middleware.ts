// protecting all auth routes here

import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { AppError } from "../utils/AppError.js";

export function authenticate( req: Request, res: Response, next: NextFunction){
    const header = req.headers.authorization;

    if(!header?.startsWith("Bearer ")){
        return next(new AppError(401,"unauthorized"));
    }

    try {
        const token = header.split(" ")[1]!;
        const payload = jwt.verify(token,Bun.env.JWT_SECRET!,{
            algorithms: ["HS256"]
        });

        if(typeof payload === "string" ||typeof payload.sub !== "string"){
            return next(new AppError(401, "Invalid token"));
        }

        res.locals.userId = payload.sub;
        next();
    } catch (error) {
        next(new AppError(401, "Invalid or expired token"));
    }
}