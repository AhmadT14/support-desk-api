const SIGNALS = ["SIGTERM", "SIGINT"] as const;

export function onShutdown(name: string, close: () => Promise<void>): void {
  let shuttingDown = false;

  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) {
      console.warn(`${name}: ${signal} again, exiting now`);
      process.exit(1);
    }
    shuttingDown = true;
    console.info(`${name}: ${signal} received, shutting down`);

    close()
      .then(() => {
        console.info(`${name}: closed`);
        process.exit(0);
      })
      .catch((error: unknown) => {
        console.error(
          `${name}: shutdown failed:`,
          error instanceof Error ? error.message : String(error)
        );
        process.exit(1);
      });
  };

  for (const signal of SIGNALS) {
    process.on(signal, shutdown);
  }
}
