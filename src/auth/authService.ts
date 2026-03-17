import axios, { AxiosInstance } from 'axios';
import { AuthenticateInput, AuthenticateResult, AuthenticateResponse } from '../types/auth';

export class AuthService {
  private readonly http: AxiosInstance;

  constructor(baseUrl: string) {
    this.http = axios.create({
      baseURL: baseUrl,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  async login(input: AuthenticateInput): Promise<AuthenticateResult> {
    const response = await this.http.post<AuthenticateResponse>(
      '/api/TokenAuth/Authenticate',
      input
    );

    const body = response.data;
    if (!body.success) {
      throw new Error(`Login failed: ${JSON.stringify(body.error)}`);
    }

    return body.result;
  }

  async signOff(accessToken: string): Promise<void> {
    await this.http.post('/api/TokenAuth/SignOff', null, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  }
}
