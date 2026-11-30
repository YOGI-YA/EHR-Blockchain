export class ApiError extends Error{
    statusCode:number;
    errorCode?:string;
    isOperational:boolean;

    constructor(
        statusCode: number,
        message:string,
        errorCode?:string,
    ){
        super(message);
        this.statusCode =statusCode;
        this.errorCode = errorCode;
        this.isOperational=true;

        this.name = "ApiError";
        
        Error.captureStackTrace(this,this.constructor)
    }
}