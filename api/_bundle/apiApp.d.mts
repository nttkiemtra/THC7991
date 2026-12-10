import type { Express } from "express";

export declare function formatApiError(
  err: any,
  fallbackMessage: string
): {
  status: number;
  message: string;
};

export declare function handleHealth(_req: any, res: any): Promise<any>;
export declare function handleGetModels(req: any, res: any): Promise<any>;
export declare function handleConvertMatrix(req: any, res: any): Promise<any>;
export declare function handleExtractInfo(req: any, res: any): Promise<any>;
export declare function handleBatchExtractQuestions(req: any, res: any): Promise<any>;
export declare function handleGenerateMatrix(req: any, res: any): Promise<any>;
export declare function handleGenerateSpecs(req: any, res: any): Promise<any>;
export declare function handleGenerateExam(req: any, res: any): Promise<any>;
export declare function handleGenerateBackupExam(req: any, res: any): Promise<any>;
export declare function registerApiRoutes(app: Express): void;
export declare function createApiApp(): Express;
