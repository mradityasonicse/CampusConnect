# CampusConnect API standards

This document separates conventions already present in the backend from
conventions intended for endpoints that will be implemented later.

## Implemented

- **Versioning:** The current API is mounted under `/api/v1`. New compatible
  endpoints should be added to this versioned router.
- **Health endpoint:** `GET /api/v1/health` returns JSON with `status` and
  `service`. It reports that the API process responds; it does not check
  databases or external services.
- **JSON naming:** Existing JSON fields use lowercase `snake_case`. Responses
  use JSON and omit an envelope unless an endpoint needs one.
- **Pagination schemas:** `PaginationParams` defaults to `page=1` and
  `page_size=20`; page size is limited to 100. `PaginationMetadata` contains
  total counts, page count, and navigation flags. These schemas are available
  for future list endpoints and are not currently used by an endpoint.
- **Errors:** Registered HTTP, request validation, and unexpected error
  handlers return `error_code`, `message`, and `details`. Unexpected errors
  return a generic message. Validation details contain location and message,
  and do not echo submitted input values.
- **Request headers:** `X-Request-ID` carries a UUID request identifier.
  `X-Process-Time-Ms` reports elapsed milliseconds through response-header
  generation, rounded to three decimal places. Request logs exclude query
  parameters and request bodies.
- **CORS:** Development origins default to `http://localhost:3000` and
  `http://127.0.0.1:3000`. `CORS_ORIGINS` accepts a JSON array of exact origins.
  Set that environment value to the deployed frontend origin or origins when
  known. Credentials are disabled by default; wildcard origins cannot be
  combined with credentials.
- **Interactive documentation:** Swagger UI is at `/docs`, ReDoc is at
  `/redoc`, and the OpenAPI JSON document is at `/openapi.json`.
- **Current tags:** Only the implemented endpoint is tagged `Health`.

## Conventions for future endpoints

- **HTTP methods:** Use `GET` to read, `POST` to create or submit an operation,
  `PUT` to replace, `PATCH` to partially update, and `DELETE` to remove.
  Choose status codes that describe the result: for example, `200` for a
  successful read/update, `201` for creation, `204` for a successful empty
  response, `400` for a malformed request, `401` for missing/invalid
  authentication, `403` for insufficient permission, `404` for a missing
  resource, `409` for a conflict, `422` for request validation, and `500` for
  an unexpected server error.
- **Endpoint names:** Use lowercase, plural resource names for collections and
  stable resource identifiers for individual records (for example,
  `/teachers/{teacher_id}`). Use query parameters for filtering, searching, and
  pagination. Keep paths free of action names where an HTTP method expresses
  the operation clearly.
- **Payloads:** Use JSON request and response bodies where a body is needed.
  Keep field names in lowercase `snake_case`, use ISO 8601 strings for date/time
  values, and document nullable or optional fields explicitly in the schema.
- **Errors:** Reuse `APIErrorResponse`; do not create endpoint-specific error
  envelopes. Use stable uppercase identifiers such as `VALIDATION_ERROR` and
  keep `details` structured and safe for clients.
- **Pagination:** Use `page` and `page_size` request parameters and the shared
  pagination schemas for result metadata. Do not exceed 100 items per page.
- **Authentication (planned):** Send credentials in the `Authorization` header
  using the `Bearer <token>` convention once authentication is implemented.
  Authentication is not currently implemented; do not send secrets in URLs.
- **Tags:** Use concise title-case groups as endpoints are added, such as
  `Authentication`, `Teachers`, `Departments`, `Search`, `Administration`,
  `AI Assistant`, and `Analytics`. Add a tag to OpenAPI metadata only when it
  has a real endpoint.
- **Frontend integration:** Build requests from the configured API base URL and
  `/api/v1`; read the generated OpenAPI document for current request and
  response contracts. Configure the frontend's exact origin in
  `CORS_ORIGINS`. Clients may retain `X-Request-ID` for support diagnostics and
  read `X-Process-Time-Ms` for server timing; neither header replaces normal
  error handling.

These future conventions do not imply that authentication, teacher or
department APIs, search, administration, AI, or analytics endpoints exist.
