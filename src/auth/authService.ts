import axios, { AxiosInstance } from 'axios';
import { AuthenticateInput, AuthenticateResult, AuthenticateResponse } from '../types/auth';
import https from 'https';

export class AuthService {
  private readonly http: AxiosInstance;

  constructor(baseUrl: string) {
    this.http = axios.create({
      baseURL: baseUrl,
      headers: { 'Content-Type': 'application/json' },
      httpsAgent: new https.Agent({
        rejectUnauthorized: false
      })
    });
  }

  async login(input: AuthenticateInput): Promise<AuthenticateResult> {
    try {
      const response = await this.http.post<AuthenticateResponse>(
        '/api/TokenAuth/Authenticate',
        input
      );

      const body = response.data;
      if (!body.success) {
        throw new Error(`Login failed: ${JSON.stringify(body.error)}`);
      }

      return body.result;
    } catch (error) {
      console.error("Error during login:", error);
      throw error;
    }
  }

  async signOff(accessToken: string): Promise<void> {
    await this.http.post('/api/TokenAuth/SignOff', null, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  }
}
