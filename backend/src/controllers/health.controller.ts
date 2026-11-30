import type { Request,Response } from "express";
import {prisma} from "../config/prisma.js";

export const  getHealth = async(
    req:Request,
    res:Response
): Promise<void> => {
    try {
        await prisma.$queryRaw`SELECT 1`;
        res.status(200).json({
            success:true,
            messsage:""
        })
    }
}