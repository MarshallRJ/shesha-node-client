/**
 * Arm Leak 1 (GraphQL schema-cache scope capture).
 *
 * Leak 1 only manifests if the `SchemaContainer` singleton is first constructed
 * INSIDE a request scope, so that ScopedWindsorServiceProvider.OwnMsLifetimeScope
 * is non-null. If a background job (or any non-request path) touches
 * ISchemaContainer first, OwnMsLifetimeScope is null, `?.AddInstance` no-ops, and
 * nothing is ever tracked — the leak cannot occur on that boot.
 *
 * This script makes an HTTP GetAll the first thing to touch a GraphQL schema.
 *
 * USAGE
 * -----
 *   # 1. While the API is UP, mint a token (JWT survives the restart — Shesha signs
 *   #    with the static Authentication:JwtBearer:SecurityKey from appsettings.json)
 *   node scripts/arm-leak.js token
 *
 *   # 2. Stop the API. STRONGLY RECOMMENDED: comment out `app.UseHangfireServer(options);`
 *   #    in Web.Host/Startup/Startup.cs so background jobs can't touch ISchemaContainer
 *   #    first. Racing a job is a coin flip; removing it is deterministic.
 *
 *   # 3. Start the spammer, THEN start the API. It retries through the
 *   #    connection-refused window and fires the instant the port opens.
 *   node scripts/arm-leak.js spam
 *
 *   # 4. When it reports the first success, probe the process:
 *   #      dumpheap -type Shesha.GraphQL.Provider.SchemaContainer
 *   #      dumpobj <addr>                  -> _serviceProvider
 *   #      dumpobj <_serviceProvider addr> -> OwnMsLifetimeScope
 *   #    non-null => ARMED. null => a non-request path still won; retry.
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const config = require('../tests/config.json');

const TOKEN_FILE = path.join(__dirname, '..', '.leak-token.json');
const ENTITY_TYPE = process.env.ENTITY_TYPE || 'Shesha.Core.Person';
const RETRY_MS = Number(process.env.RETRY_MS || 40);
const AFTER_HIT = Number(process.env.AFTER_HIT || 25); // extra GetAlls once it's up

const agent = new https.Agent({ rejectUnauthorized: false });

function request(method, url, { body, token, timeoutMs = 5000 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === 'https:' ? https : http;
    const payload = body ? JSON.stringify(body) : null;

    const req = lib.request(
      {
        method,
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        agent: u.protocol === 'https:' ? agent : undefined,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
        },
        timeout: timeoutMs,
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode, body: data }));
      },
    );

    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function mintToken() {
  const res = await request('POST', `${config.baseUrl}/api/TokenAuth/Authenticate`, {
    body: {
      userNameOrEmailAddress: config.username,
      password: config.password,
    },
  });

  if (res.status !== 200) throw new Error(`Authenticate returned ${res.status}: ${res.body}`);
  const parsed = JSON.parse(res.body);
  if (!parsed.success) throw new Error(`Authenticate failed: ${JSON.stringify(parsed.error)}`);

  const token = parsed.result.accessToken;
  const expiresInSeconds = parsed.result.expireInSeconds;

  fs.writeFileSync(
    TOKEN_FILE,
    JSON.stringify({ token, mintedAt: new Date().toISOString(), expiresInSeconds }, null, 2),
  );

  console.log(`Token saved to ${TOKEN_FILE}`);
  console.log(`Valid for ~${Math.round(expiresInSeconds / 3600)}h — survives the API restart.`);
  console.log('\nNext: stop the API, comment out app.UseHangfireServer(...), then run:');
  console.log('  node scripts/arm-leak.js spam');
}

// An UNMATCHED route. This is the whole trick:
//
//   app.UseMiddleware<GraphQLMiddleware>() is registered AFTER app.UseEndpoints(), so it is only
//   reached when no endpoint matched. GraphQLMiddleware implements IMiddleware, so ASP.NET Core
//   resolves it per-request from context.RequestServices -> ScopedWindsorServiceProvider
//   .GetServiceInternal -> `using (MsLifetimeScope.Using(requestScope))`. Its constructor takes
//   ISchemaContainer, so the singleton is built with Current = the request scope => ARMED.
//
// A normal Entities/GetAll can NEVER arm it: the app service is resolved by Castle and
// ISchemaContainer arrives via kernel PROPERTY injection (SheshaCrudServiceBase.SchemaContainer),
// which bypasses GetServiceInternal entirely, leaving Current null.
//
// No token needed — a 404 is not authenticated, and the middleware is resolved before it runs.
const ARM_PATH = process.env.ARM_PATH || '/__arm-leak-schemacontainer';
const armUrl = () => `${config.baseUrl}${ARM_PATH}`;

async function spam() {
  console.log(`Hammering unmatched route ${ARM_PATH} every ${RETRY_MS}ms — start the API now.`);
  console.log('(no token required for the arming request)');
  console.log('Waiting for the port to open...\n');

  const started = Date.now();
  let attempts = 0;
  let firstHitAt = null;
  let hits = 0;

  for (;;) {
    attempts++;
    try {
      const res = await request('GET', armUrl());

      // ANY HTTP response means the pipeline ran to the end and GraphQLMiddleware was
      // resolved from request services. 404 is the expected status.
      if (res.status >= 200 && res.status < 600) {
        if (firstHitAt === null) {
          firstHitAt = Date.now();
          console.log(
            `\n*** PIPELINE REACHED *** HTTP ${res.status} after ${attempts} attempts, ` +
              `${((firstHitAt - started) / 1000).toFixed(1)}s\n`,
          );
        }
        if (++hits >= AFTER_HIT) break;
      }
    } catch (err) {
      // ECONNREFUSED / socket hang up while the host boots — expected.
      if (attempts % 25 === 0) {
        process.stdout.write(`\r  attempt ${attempts} — ${err.code || err.message}, waiting...   `);
      }
    }

    if (firstHitAt === null) await new Promise((r) => setTimeout(r, RETRY_MS));
  }

  console.log(`Fired ${hits} requests post-boot in ${((Date.now() - firstHitAt) / 1000).toFixed(1)}s.`);
  console.log(`\nCheck the diagnostic log FIRST — it answers this instantly:`);
  console.log(`  %TEMP%\\schemacontainer-ctor.log   -> expect "SCOPED => LEAK ARMED"`);
  console.log('\nNow probe the process — is it armed?');
  console.log('  dotnet-dump collect -p <pid> -o probe.dmp');
  console.log('  dumpheap -type Shesha.GraphQL.Provider.SchemaContainer');
  console.log('  dumpobj <addr>                  -> _serviceProvider');
  console.log('  dumpobj <_serviceProvider addr> -> OwnMsLifetimeScope');
  console.log('\n  non-null => ARMED, run: npm run test:leak:amplify');
  console.log('  null     => a non-request path won again; disable Hangfire and retry.');
}

const mode = process.argv[2];
const run = mode === 'token' ? mintToken : mode === 'spam' ? spam : null;

if (!run) {
  console.error('Usage: node scripts/arm-leak.js <token|spam>');
  process.exit(1);
}

run().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
