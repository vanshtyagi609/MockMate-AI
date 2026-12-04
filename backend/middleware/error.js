export function errorHandler(error, req, res, next) {
  console.error(error);
  const status = error.status || 500;
  res.status(status).json({
    message: status === 500 ? "An unexpected server error occurred" : error.message,
    ...(process.env.NODE_ENV !== "production" && { detail: error.message })
  });
}
