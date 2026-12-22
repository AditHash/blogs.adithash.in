---
title: Formatting guide
description: A reference draft showing what a post can contain. It never appears in production.
date: 2026-12-22
tags: [Writing]
draft: true
---

Copy this file, rename it, and replace the text. The filename becomes the URL, so `context-engineering.md` is served at `/posts/context-engineering`.

## Text and links

Write **bold**, *italic*, `inline code` and [links](https://adithash.in). Leave a blank line between paragraphs.

> Quotes work for a line you want to call out.

- Lists look like this
- Second item

## Code

Add a language for highlighting, a title for the filename, and `{3}` to highlight a line.

```python title="app.py" {5}
from fastapi import FastAPI

app = FastAPI()

@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
```

## Tables and images

| Field | Required | Notes |
| --- | --- | --- |
| `title` | Yes | Also used on the share image |
| `description` | Yes | Shown in lists and search results |
| `date` | Yes | `YYYY-MM-DD` |
| `updated` | No | Shown beside the publish date |
| `tags` | No | Each tag gets its own page |
| `draft` | No | `true` hides the post in production |

Put images in `public/images/` and reference them as `![Describe the image](/images/example.png)`.
