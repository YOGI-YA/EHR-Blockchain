import express from "express";
import healthRouter from "./routes/health.route.js";
import { errorMiddleware } from "./middleware/error.middleware.js";
import {ApiError} from "./utils/ApiError.js"

const app = express();

app.use(express.json());

app.get("/",(req,res) =>{
    res.send("EHR is working correctly");
});

app.use("/api",healthRouter);

app.use((req,res,next) => {
    next(new ApiError(404,"Route not found","ROUTE_NOT_FOUND"));
});

    
app.use(errorMiddleware);

export default app;