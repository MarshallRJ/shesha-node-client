import { randomUUID } from 'crypto';
import { AuthService } from '../src/auth/authService';
import { EntityService } from '../src/entities/entityService';
import config from './config.json';

const ENTITY_TYPE = 'Shesha.Core.Person';
const BATCH_SIZE = 50;
const PARALLEL_COUNT = 10;
const RANDOM_GET_THREADS = 10;
const RANDOM_GET_BATCH = 1000;
const PROPS = [
  'middleName',
'firstName',
'user',
'photo',
'primaryAccount',
'primaryOrganisation',
'primarySite',
'id',
'dateOfBirth',
'emailAddress1',
'title',
'address',
'type',
'targetingFlag',
'tenantId',
'creatorUserId',
'preferredLanguages',
'customShortName',
'preferredContactMethod',
'identityNumber',
'lastName',
'emailAddress2',
'mobileNumber2',
'isDeleted',
'deletionTime',
'gender',
'mobileNumber1',
'lastModificationTime',
'homeNumber',
'fullName',
'lastModifierUserId',
'creationTime',
'workAddress',
'deleterUserId',
'initials',
'_className',
'_displayName',
];
const GQL_PROPS = undefined;//PROPS.join(' ');

// ANSI escape codes
const HIDE_CURSOR = '\x1b[?25l';
const SHOW_CURSOR = '\x1b[?25h';
const CLEAR_SCREEN = '\x1b[2J\x1b[H';
const CURSOR_UP = (lines: number) => `\x1b[${lines}A`;
const CLEAR_LINE = '\x1b[2K';

describe('EntityService integration tests', () => {
  test('get all Shesha.Core.Person in batches of 500', async () => {
    const authService = new AuthService(config.baseUrl);
    const { accessToken } = await authService.login({
      userNameOrEmailAddress: config.username,
      password: config.password,
    });

    const entityService = new EntityService(config.baseUrl, accessToken);

    // Track state for 10 parallel runs
    const runs = Array.from({ length: PARALLEL_COUNT }, (_, i) => ({
      run: i + 1,
      totalCount: null as number | null,
      fetched: 0,
      batches: 0,
      status: 'running' as 'running' | 'done' | 'error',
      error: '',
    }));

    // Render all progress lines
    const render = () => {
      const lines = runs.map(r => {
        const formattedRun = r.run.toString().padStart(3, ' ');

        if (r.status === 'error') {
          return `Run ${formattedRun}: ❌ ${r.error}`;
        }
        if (r.status === 'done') {
          return `Run ${formattedRun}: ✅ Done – ${r.fetched} records in ${r.batches} batches`;
        }
        const total = r.totalCount ?? '?';
        const percent = r.totalCount ? ((r.fetched / r.totalCount) * 100).toFixed(1) : '0.0';
        const barLength = 30;
        const filled = r.totalCount ? Math.floor((r.fetched / r.totalCount) * barLength) : 0;
        const bar = '█'.repeat(filled) + '░'.repeat(barLength - filled);
        return `Run ${formattedRun}: ${bar} ${percent}% | ${r.fetched}/${total} rec | batches: ${r.batches}`;
      });
      // Move cursor up to overwrite previous output (start from line 1)
      process.stdout.write(CURSOR_UP(runs.length) + CLEAR_SCREEN + lines.join('\n') + '\n');
    };

    // Initial render (hide cursor for clean updates)
    process.stdout.write(HIDE_CURSOR + CLEAR_SCREEN);
    render();

    const runFetch = async (index: number) => {
      const run = runs[index];
      let skipCount = 0;

      try {
        do {
          run.batches++;
          const result = await entityService.getAll({
            entityType: ENTITY_TYPE,
            skipCount,
            maxResultCount: BATCH_SIZE,
            properties: GQL_PROPS,
          });

          if (run.totalCount === null) {
            run.totalCount = result.totalCount;
          }

          run.fetched += result.items.length;
          render();

          skipCount += BATCH_SIZE;
        } while (run.fetched < (run.totalCount ?? 0));

        run.status = 'done';
        render();
      } catch (err) {
        run.status = 'error';
        run.error = err instanceof Error ? err.message : String(err);
        render();
        throw err;
      }
    };

    await Promise.all(runs.map((_, idx) => runFetch(idx)));

    // Final cleanup: show cursor again and move to a new line
    process.stdout.write(SHOW_CURSOR + '\n');
  }, 300000 * 10);

  test('get random non-existent Shesha.Core.Person in 20 parallel threads', async () => {
    const authService = new AuthService(config.baseUrl);
    const { accessToken } = await authService.login({
      userNameOrEmailAddress: config.username,
      password: config.password,
    });

    const entityService = new EntityService(config.baseUrl, accessToken);

    // Track state for the parallel GET runs – each thread loops a batch of GETs
    const runs = Array.from({ length: RANDOM_GET_THREADS }, (_, i) => ({
      run: i + 1,
      id: '',
      completed: 0,
      notFound: 0,
      found: 0,
      errors: 0,
      status: 'running' as 'running' | 'done' | 'error',
      detail: '',
    }));

    const render = () => {
      const lines = runs.map(r => {
        const formattedRun = r.run.toString().padStart(3, ' ');
        const shortId = r.id ? r.id.slice(0, 8) : '????????';
        const percent = ((r.completed / RANDOM_GET_BATCH) * 100).toFixed(1);
        const barLength = 30;
        const filled = Math.floor((r.completed / RANDOM_GET_BATCH) * barLength);
        const bar = '█'.repeat(filled) + '░'.repeat(barLength - filled);

        if (r.status === 'error') {
          return `Run ${formattedRun}: ❌ ${shortId} – ${r.detail}`;
        }
        if (r.status === 'done') {
          return `Run ${formattedRun}: ✅ Done – ${r.notFound}/${RANDOM_GET_BATCH} not found, ${r.found} found, ${r.errors} err`;
        }
        return `Run ${formattedRun}: ${bar} ${percent}% | ${r.completed}/${RANDOM_GET_BATCH} | ${shortId}`;
      });
      process.stdout.write(CURSOR_UP(runs.length) + CLEAR_SCREEN + lines.join('\n') + '\n');
    };

    process.stdout.write(HIDE_CURSOR + CLEAR_SCREEN);
    render();

    const runGet = async (index: number) => {
      const run = runs[index];

      for (let i = 0; i < RANDOM_GET_BATCH; i++) {
        run.id = randomUUID();
        render();

        try {
          await entityService.get({ entityType: ENTITY_TYPE, id: run.id });
          // A random GUID should not exist – if it does, flag it.
          run.found++;
        } catch {
          // Not finding the entity is the expected outcome.
          run.notFound++;
        }

        run.completed++;
        render();
      }

      run.status = 'done';
      render();
    };

    await Promise.all(runs.map((_, idx) => runGet(idx)));

    // Final cleanup: show cursor again and move to a new line
    process.stdout.write(SHOW_CURSOR + '\n');

    // None of the random GUIDs should resolve to a real Person.
    expect(runs.every(r => r.found === 0)).toBe(true);
    expect(runs.every(r => r.notFound === RANDOM_GET_BATCH)).toBe(true);
  }, 300000 * 10);
});