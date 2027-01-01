export class DslError extends Error {
  constructor(readonly code: string, readonly path: string, message: string, cause?: unknown) {
    super('[' + code + '] ' + path + ': ' + message, { cause });
    this.name = 'DslError';
  }
}

export function located<T>(path: string, operation: () => T): T {
  try { return operation(); }
  catch (error) {
    if (error instanceof DslError) throw error;
    throw new DslError('execution', path, error instanceof Error ? error.message : String(error), error);
  }
}
