import { AuthService } from '../src/auth/authService';
import { SchedulerService } from '../src/scheduler/schedulerService';
import config from './config.json';

/**
 * Memory-leak reproduction / verification harness.
 *
 * Fires a Shesha scheduled job repeatedly via StartJob (Hangfire enqueue). Each trigger
 * exercises the scheduler resolve path (ScheduledJobRunner.GetJobInstanceById resolves the
 * job via IIocResolver without Release, plus the Hangfire/Windsor per-job DI scope), which
 * is the suspected source of the Castle Windsor transient/scope tracking leak seen in prod.
 *
 * This test only DRIVES load. Measure the leak separately against the server process:
 *   dotnet-gcdump collect -p <pid> -o before.gcdump   (before running this)
 *   npm run test:scheduler:loop                        (this test)
 *   dotnet-gcdump collect -p <pid> -o after.gcdump     (after Hangfire has drained)
 * Then diff the live counts of:
 *   Castle.MicroKernel.Burden
 *   Abp.Domain.Uow.UnitOfWorkManager
 *   Castle.Windsor.MsDependencyInjection.ScopedWindsorServiceProvider
 * gcdump forces a full GC first, so any growth = genuinely rooted (leaked). Leak => counts
 * climb and stay up; fixed => flat across runs.
 *
 * Opt-in: set RUN_SCHEDULER_LOOP=true (the `test:scheduler:loop` npm script does this).
 * Config via env: LOOP_COUNT (default 500), CONCURRENCY (default 1), DELAY_MS (default 0),
 * JOB_ID (default below).
 */

const JOB_ID = process.env.JOB_ID ?? 'B72BE830-7EA9-4124-85C7-165F7E35DA1D';
const LOOP_COUNT = Number(process.env.LOOP_COUNT ?? 500);
const CONCURRENCY = Math.max(1, Number(process.env.CONCURRENCY ?? 1));
const DELAY_MS = Number(process.env.DELAY_MS ?? 0);

// Opt-in guard so a plain `npm test` never enqueues jobs against a live server.
const runLoop = process.env.RUN_SCHEDULER_LOOP === 'true';
const maybeTest = runLoop ? test : test.skip;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Scheduler job loop (memory-leak repro)', () => {
  maybeTest(
    `enqueues job ${JOB_ID} x${LOOP_COUNT} (concurrency ${CONCURRENCY})`,
    async () => {
      const authService = new AuthService(config.baseUrl);
      const { accessToken } = await authService.login({
        userNameOrEmailAddress: config.username,
        password: config.password,
      });

      const scheduler = new SchedulerService(config.baseUrl, accessToken);

      // Smoke: one real call up front so wiring/route/auth failures surface immediately.
      const first = await scheduler.startJob(JOB_ID);
      console.log(`First execution enqueued: jobExecutionId=${first.jobExecutionId}`);

      let success = 1; // count the smoke call
      let failed = 0;
      const started = Date.now();

      const fireOne = async (i: number) => {
        try {
          await scheduler.startJob(JOB_ID);
          success++;
        } catch (err) {
          failed++;
          if (failed <= 5) console.warn(`iteration ${i} failed: ${(err as Error).message}`);
        }
      };

      const remaining = Math.max(0, LOOP_COUNT - 1);
      for (let i = 0; i < remaining; i += CONCURRENCY) {
        const batch: Promise<void>[] = [];
        for (let j = 0; j < CONCURRENCY && i + j < remaining; j++) {
          batch.push(fireOne(i + j + 1));
        }
        await Promise.all(batch);

        const done = success + failed;
        if (done % 50 === 0 || done === LOOP_COUNT) {
          const rate = (done / ((Date.now() - started) / 1000)).toFixed(1);
          console.log(`progress: ${done}/${LOOP_COUNT} enqueued (${rate}/s, failures: ${failed})`);
        }
        if (DELAY_MS > 0) await sleep(DELAY_MS);
      }

      const elapsed = ((Date.now() - started) / 1000).toFixed(1);
      console.log(
        `Done: ${success} enqueued, ${failed} failed in ${elapsed}s. ` +
        `Now take an 'after' gcdump on the server and diff Castle.MicroKernel.Burden / UnitOfWorkManager counts.`
      );

      // Validate wiring: the run is only meaningful if calls actually reached the endpoint.
      expect(success).toBeGreaterThan(0);
    },
    // Generous ceiling: up to ~3s per request plus 1 min slack.
    LOOP_COUNT * 3000 + 60000
  );
});
