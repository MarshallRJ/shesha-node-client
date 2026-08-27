import axios, { AxiosInstance } from 'axios';
import { StartJobInput, StartJobResult, StartJobResponse } from '../types/scheduler';
import https from 'https';

export class SchedulerService {
  private readonly http: AxiosInstance;

  constructor(baseUrl: string, accessToken: string) {
    this.http = axios.create({
      baseURL: baseUrl,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      httpsAgent: new https.Agent({
        rejectUnauthorized: false
      })
    });
  }

  /**
   * Enqueues a Shesha scheduled job for execution via Hangfire.
   * POST /api/services/Scheduler/ScheduledJob/StartJob
   * @param jobId GUID of the ScheduledJob to run
   * @returns the created job execution id
   */
  async startJob(jobId: string): Promise<StartJobResult> {
    const input: StartJobInput = { jobId };
    const response = await this.http.post<StartJobResponse>(
      '/api/services/Scheduler/ScheduledJob/StartJob',
      input
    );

    const body = response.data;
    if (!body.success) {
      throw new Error(`StartJob failed: ${JSON.stringify(body.error)}`);
    }

    return body.result;
  }
}
