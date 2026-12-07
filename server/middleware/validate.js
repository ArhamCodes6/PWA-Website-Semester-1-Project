const { ZodError } = require('zod');

/**
 * Express middleware factory for Zod payload validation.
 * Replaces req[source] with parsed/coerced data and returns clean 400 JSON errors.
 */
function validate(schema, source = 'body') {
  return (req, res, next) => {
    try {
      const parsed = schema.parse(req[source] || {});
      req[source] = parsed;
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const issues = err.issues.map((issue) => ({
          field: issue.path.join('.') || 'body',
          message: issue.message
        }));
        return res.status(400).json({
          error: issues[0] ? issues[0].message : 'Invalid request payload.',
          details: issues
        });
      }
      next(err);
    }
  };
}

module.exports = { validate };
