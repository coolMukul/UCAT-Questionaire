import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: process.cwd(),
      stdio: 'inherit',
      shell: false,
    });

    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(' ')} exited with code ${code}`));
    });
  });
}

if (!existsSync(path.resolve(process.cwd(), 'package.json'))) {
  throw new Error('Run setup from the UCAT Questionnaire repository root.');
}

await run(npmCommand, ['install']);

const pythonCommands = process.platform === 'win32'
  ? ['py', '-m', 'pip', 'install', '--user', '-r', 'requirements.txt']
  : ['python3', '-m', 'pip', 'install', '--user', '-r', 'requirements.txt'];

await run(pythonCommands[0], pythonCommands.slice(1)).catch((error) => {
  throw new Error(
    `${error.message}\nPython and pip are required for PDF extraction. ` +
    'On Windows, run npm run setup:windows; otherwise install Python 3 and rerun npm run setup.',
  );
});

await run(npmCommand, ['run', 'build']);
await run(npmCommand, ['run', 'dev']);
