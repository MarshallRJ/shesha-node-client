const { execSync } = require('child_process');

const LOOPS = 1000;

for (let i = 1; i <= LOOPS; i++) {
  console.log(`=== Loop ${i}/${LOOPS} ===`);
  execSync('npm test -- --testPathPattern=entities', { stdio: 'inherit' });
}
