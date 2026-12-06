/** Bounds waits that may stall before fetch starts (including auth's session lock). */
export function withDeadline<T>(operation: PromiseLike<T>, milliseconds = 15000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(new Error("A conexão demorou demais. Verifique sua internet e tente novamente.")),
      milliseconds,
    );
    Promise.resolve(operation).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
