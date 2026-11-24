const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const BACKEND_DIR = path.resolve(__dirname, '../../BACKEND');
const FRONTEND_DIR = path.resolve(__dirname, '..');
const FIXTURES_PATH = path.join(require('os').tmpdir(), 'profile-fixtures.json');

try {
  console.log('Generating fixtures...');
  const fixturesOutput = execSync('node scripts/setup-profile-playwright-fixtures.js', { cwd: BACKEND_DIR, encoding: 'utf8' });
  
  // Extract JSON
  const match = fixturesOutput.match(/\{[\s\S]*\}/);
  if (match) {
    fs.writeFileSync(FIXTURES_PATH, match[0]);
    console.log('Saved to', FIXTURES_PATH);
  } else {
    throw new Error('No JSON fixtures found in setup output.');
  }
  
  console.log('\nRunning verify-loading-states.mjs');
  execSync(`node scripts/verify-loading-states.mjs "${FIXTURES_PATH}"`, { cwd: FRONTEND_DIR, stdio: 'inherit' });

  console.log('\nRunning verify-profile-flow.mjs');
  execSync(`node scripts/verify-profile-flow.mjs "${FIXTURES_PATH}" "${BACKEND_DIR}"`, { cwd: FRONTEND_DIR, stdio: 'inherit' });
  
} catch (err) {
  console.error(err);
  process.exit(1);
}
