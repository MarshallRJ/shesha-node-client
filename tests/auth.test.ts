import { AuthService } from '../src/auth/authService';
import config from './config.json';

const authService = new AuthService(config.baseUrl);

describe('AuthService integration tests', () => {
  test('login 100 times sequentially', async () => {
    for (let i = 1; i <= 100; i++) {
      const result = await authService.login({
        userNameOrEmailAddress: config.username,
        password: config.password,
      });

      expect(result.accessToken).toBeTruthy();
      expect(result.userId).toBeGreaterThan(0);

      console.log(`[${i}/100] Login succeeded — userId: ${result.userId}`);
    }
  }, 120000);

  test('login and signOff 100 times sequentially', async () => {
    for (let i = 1; i <= 100; i++) {
      const result = await authService.login({
        userNameOrEmailAddress: config.username,
        password: config.password,
      });

      expect(result.accessToken).toBeTruthy();
      expect(result.userId).toBeGreaterThan(0);

      await authService.signOff(result.accessToken);

      console.log(`[${i}/100] Login+Logout succeeded — userId: ${result.userId}`);
    }
  }, 120000);
});
