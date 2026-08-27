export interface StartJobInput {
  jobId: string;
}

export interface StartJobResult {
  jobExecutionId: string;
}

export interface StartJobResponse {
  result: StartJobResult;
  targetUrl: string | null;
  success: boolean;
  error: unknown | null;
  unAuthorizedRequest: boolean;
}
