import * as Sentry from '@sentry/react';

/**
 * Logger condicional:
 * - En desarrollo: imprime todo en consola.
 * - En producción: logger.error() y logger.warn() envían a Sentry.
 *   No se expone nada en la consola del navegador.
 */
const isDev = import.meta.env.DEV;
const isProd = import.meta.env.PROD;

export const logger = {
  debug: (...args: unknown[]) => {
    if (isDev) console.log(...args);
  },
  info: (...args: unknown[]) => {
    if (isDev) console.info(...args);
  },
  warn: (...args: unknown[]) => {
    if (isDev) console.warn(...args);
    if (isProd) {
      Sentry.addBreadcrumb({
        category: 'warning',
        message: args.map(String).join(' '),
        level: 'warning',
      });
    }
  },
  error: (...args: unknown[]) => {
    if (isDev) console.error(...args);
    if (isProd) {
      const errorArg = args.find((a) => a instanceof Error);
      if (errorArg) {
        Sentry.captureException(errorArg);
      } else {
        Sentry.captureMessage(args.map(String).join(' '), 'error');
      }
    }
  },
};
