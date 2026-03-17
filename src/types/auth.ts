export interface AuthenticateInput {
  userNameOrEmailAddress: string;
  password: string;
  rememberClient?: boolean;
}

export interface AuthenticateResult {
  accessToken: string;
  encryptedAccessToken: string;
  expireInSeconds: number;
  userId: number;
}

export interface AuthenticateResponse {
  result: AuthenticateResult;
  targetUrl: string | null;
  success: boolean;
  error: unknown | null;
  unAuthorizedRequest: boolean;
}
