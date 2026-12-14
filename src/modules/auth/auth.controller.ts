import {register,login, refresh,logout} from "../auth/auth.service.js"
import {loginSchema, registerSchema, refreshSchema} from "../auth/auth.schema.js"
import type { Request, Response, NextFunction } from "express";


export async function registerUser(req:Request,res:Response,nxt:NextFunction){
    try {
        const data = registerSchema.parse(req.body);
        const user = await register(data);
        res.status(201).json({user})
    } catch (error) {
        nxt(error);
    }
}

export async function loginUser(req:Request,res:Response,nxt:NextFunction){
    try {
        const {email,password} = loginSchema.parse(req.body);
        const token = await login(email,password);
        res.status(200).json(token);
    } catch (error) {
        nxt(error);
    }
}

export async function refreshUser(req: Request, res: Response, next: NextFunction){
    try {
        const { refreshToken } = refreshSchema.parse(req.body);
        res.json(await refresh(refreshToken));
    } catch (err) {
        next(err);
    }
}


export async function logoutUser(req: Request, res: Response, next: NextFunction){
    try {
        const {refreshToken} = refreshSchema.parse(req.body);
        await logout(refreshToken);
        res.sendStatus(204)
    } catch (error) {
        next(error);
    }
}