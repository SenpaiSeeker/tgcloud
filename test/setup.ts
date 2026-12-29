// Loaded via `node --import ./test/setup.ts --test ...` so every test can import the
// library (and compiled tgcloud/*.js output) while bare `sdk` resolves to a fake.
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const mock_sdk_url = pathToFileURL(join(here, 'mock_sdk.ts')).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'sdk' || specifier === 'sdk/api' || specifier === 'sdk/fetch' || specifier === 'sdk/tasks') {
      return { url: mock_sdk_url, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
