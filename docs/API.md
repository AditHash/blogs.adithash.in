# API

Every path starts with `/api/v1`. In development, http://localhost:8000/docs lists every field.

## Public

| Method and path | Purpose |
| --- | --- |
| GET `/health` | Whether the API is running |
| GET `/posts` | Published articles, newest first. Filters: `tag`, `q` (search), `featured`. Paging: `limit` (up to 50) and `cursor` |
| GET `/posts/{slug}` | One published article |
| GET `/tags` | Topics used by published articles, with counts |
| GET `/media/{id}/{size}` | An image used by a published article. Sizes: `small`, `medium`, `wide`, `social`, `feed` |

These always return the published version, even to the signed-in owner.

## Sign-in

| Method and path | Purpose |
| --- | --- |
| GET `/auth/github` | Send the browser to GitHub |
| GET `/auth/github/callback` | Finish signing in, then go to `/admin` |
| GET `/auth/me` | The owner's name and CSRF token |
| POST `/auth/logout` | End the session |

## Articles

These need the owner's session.

| Method and path | Purpose |
| --- | --- |
| GET `/admin/posts` | All posts and a count for each status. Filters: `status`, `q`. Paging: `limit` and `offset` |
| POST `/admin/posts` | Create a draft. Every field is optional |
| GET `/admin/posts/{id}` | One draft |
| PATCH `/admin/posts/{id}` | Save the fields that are sent. Needs `version` |
| POST `/admin/posts/{id}/publish` | Make the draft public. Needs `version`. Repeating it changes nothing |
| POST `/admin/posts/{id}/unpublish` | Hide the article and keep the draft |
| POST `/admin/posts/{id}/archive` | Hide the article and lock its draft |
| POST `/admin/posts/{id}/unarchive` | Return it to the drafts. It does not become public |
| POST `/admin/posts/{id}/feature` | Feature it on the Articles page, replacing any other |
| POST `/admin/posts/{id}/unfeature` | Stop featuring it |
| GET `/admin/posts/{id}/revisions` | Published versions, newest first |
| POST `/admin/posts/{id}/revisions/{number}/restore` | Copy a version into the draft. Needs `version`. Readers see no change |

A post's status is `draft`, `published`, `unpublished_changes` or `archived`.

## Images and upkeep

These also need the owner's session, except the maintenance job.

| Method and path | Purpose |
| --- | --- |
| POST `/admin/media/init` | Get an address and token for one upload |
| POST `/admin/media/{id}/complete` | Check the uploaded file and create its sizes |
| GET `/admin/media/{id}/{size}` | View any finished image privately |
| PUT `/admin/media/{id}/content` | Receives uploads during development only |
| GET `/admin/activity` | Recent sign-ins, edits and publications |
| POST `/admin/cache/refresh` | Retry waiting page refreshes |
| GET `/internal/maintenance` | Daily job. Needs `Authorization: Bearer CRON_SECRET` |

## Requests that change data

Send the session cookie, an `Origin` header that matches the site, and the token from `/auth/me` as `X-CSRF-Token`. Browsers add the first two themselves.

## Errors

    {"error": {"code": "stale_draft", "message": "…", "details": {}}}

| Status | Codes |
| --- | --- |
| 401 | `sign_in_required` |
| 403 | `not_verified`: the origin or CSRF token is wrong |
| 404 | `not_found` |
| 409 | `stale_draft`, `slug_taken`, `slug_locked`, `archived`, `not_live`, `upload_missing`, `already_uploaded` |
| 413 | `too_large` |
| 422 | `not_ready`, `media_not_ready`, `unknown_cover`, `invalid_image`, `invalid_cursor` |
| 429 | Too many sign-ins, uploads or publications |
| 503 | `not_configured`, `temporarily_unavailable` |

A request body over 3 MB is refused with a plain-text 413 before it reaches an endpoint.
