/** An error whose message is safe to show to the shop staff (in Thai). */
export class AppError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export const badRequest = (message: string) => new AppError(400, message)
export const notFound = (message: string) => new AppError(404, message)
