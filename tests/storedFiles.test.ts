import { AuthService } from '../src/auth/authService';
import { StoredFileService } from '../src/storedFiles/storedFileService';
import { StoredFileDto } from '../src/types/storedFiles';
import config from './config.json';

const PARALLEL_COUNT = 10;
const BATCH_SIZE = 50;

// ANSI escape codes
const HIDE_CURSOR = '\x1b[?25l';
const SHOW_CURSOR = '\x1b[?25h';
const CLEAR_SCREEN = '\x1b[2J\x1b[H';
const CURSOR_UP = (lines: number) => `\x1b[${lines}A`;

describe('StoredFileService integration tests', () => {
  test('download stored files in 10 parallel threads, batches of 50', async () => {
    const authService = new AuthService(config.baseUrl);
    const { accessToken } = await authService.login({
      userNameOrEmailAddress: config.username,
      password: config.password,
    });

    const storedFileService = new StoredFileService(config.baseUrl, accessToken);

    // Build the work list: most recent files first (recent files still have
    // their physical blob available to download).
    const needed = PARALLEL_COUNT * BATCH_SIZE;
    const files: StoredFileDto[] = [];
    let skipCount = 0;
    while (files.length < needed) {
      const page = await storedFileService.list({
        maxResultCount: needed,
        skipCount,
        sorting: 'creationTime desc',
      });
      if (page.items.length === 0) break;
      files.push(...page.items);
      skipCount += page.items.length;
      if (skipCount >= page.totalCount) break;
    }
    expect(files.length).toBeGreaterThanOrEqual(needed);

    // Track state for the parallel download runs.
    const runs = Array.from({ length: PARALLEL_COUNT }, (_, i) => ({
      run: i + 1,
      completed: 0,
      downloaded: 0,
      failed: 0,
      bytes: 0,
      status: 'running' as 'running' | 'done',
    }));

    const render = () => {
      const lines = runs.map(r => {
        const formattedRun = r.run.toString().padStart(3, ' ');
        const percent = ((r.completed / BATCH_SIZE) * 100).toFixed(1);
        const barLength = 30;
        const filled = Math.floor((r.completed / BATCH_SIZE) * barLength);
        const bar = '█'.repeat(filled) + '░'.repeat(barLength - filled);
        const mb = (r.bytes / (1024 * 1024)).toFixed(2);

        if (r.status === 'done') {
          return `Run ${formattedRun}: ✅ Done – ${r.downloaded} ok, ${r.failed} failed, ${mb} MB`;
        }
        return `Run ${formattedRun}: ${bar} ${percent}% | ${r.completed}/${BATCH_SIZE} | ${r.downloaded} ok, ${r.failed} fail`;
      });
      process.stdout.write(CURSOR_UP(runs.length) + CLEAR_SCREEN + lines.join('\n') + '\n');
    };

    process.stdout.write(HIDE_CURSOR + CLEAR_SCREEN);
    render();

    const runBatch = async (index: number) => {
      const run = runs[index];
      const slice = files.slice(index * BATCH_SIZE, index * BATCH_SIZE + BATCH_SIZE);

      for (const item of slice) {
        try {
          const file = await storedFileService.download(item.id);
          run.downloaded++;
          run.bytes += file.size;
        } catch {
          // Older files may have a missing physical blob – count and continue.
          run.failed++;
        }
        run.completed++;
        render();
      }

      run.status = 'done';
      render();
    };

    await Promise.all(runs.map((_, idx) => runBatch(idx)));

    // Final cleanup: show cursor again and move to a new line.
    process.stdout.write(SHOW_CURSOR + '\n');

    // Every thread should have processed its full batch and downloaded content.
    expect(runs.every(r => r.completed === BATCH_SIZE)).toBe(true);
    expect(runs.every(r => r.downloaded > 0)).toBe(true);
    expect(runs.reduce((sum, r) => sum + r.bytes, 0)).toBeGreaterThan(0);
  }, 300000 * 10);
});
