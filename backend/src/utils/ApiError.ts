export class ApiError extends Error{
    statusCode:number;
    errorCode?:string;
    details?: unknown;
    isOperational:boolean;

    constructor(
        statusCode: number,
        message:string,
        errorCode?:string,
        details?:unknown,
    ){
        super(message);
        this.statusCode =statusCode;
        this.errorCode = errorCode;
        this.details = details
        this.isOperational=true;
        this.name = "ApiError";
        
        Error.captureStackTrace(this,this.constructor)
    }
}