/** Imports the app's TypeScript layout (extensionless specifiers) straight into Node >= 22.18. */
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (specifier.startsWith('.')) return next(`${specifier}.ts`, context);
      throw error;
    }
  },
});

export const layout = await import('../../src/components/skiRange/layout.ts');
