interface ApiResponseOptions<T> {
    statusCode:number;
    message: string;
    data: T
}


export class ApiResponse<T> {
    success: boolean;
    statusCode:number;
    message: string;
    data: T;
    timestamp:string;
    constructor({
        statusCode,
        message,
        data,
    }:ApiResponseOptions<T>) {
        this.success = statusCode < 400;
        this.statusCode = statusCode;
        this.message=message;
        this.data=data;
        this.timestamp=new Date().toISOString()
    }
}