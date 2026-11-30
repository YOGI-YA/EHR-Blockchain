import type { Request,Response } from "express";
import {prisma} from "../config/prisma.js";
import { timeStamp } from "console";

export const  getHealth = async(
    req:Request,
    res:Response
): Promise<void> => {
    try {
        await prisma.$queryRaw`SELECT 1`;
        res.status(200).json({
            success:true,
            message:"EHR API and database are healthy",
            database: "connected",
            timeStamp:new Date().toISOString(),
        })
    }catch(error){
        res.status(503).json({
            success:false,
            message:"Database connection failed",
            database: "disconnected",
            timeStamp:new Date().toISOString(),
        });
    }
};

