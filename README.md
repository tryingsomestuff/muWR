# muWR

A micro web radio: simple and light. The server side only needs PHP. The client side uses jQuery and an HTML5 `<audio>` tag.

A simple sample page is provided ([muWRsample.html](muWRsample.html)), but you can embed a muWR player in your own page:

```html
<div id="muWR"></div>
<script>new muWR($('#muWR'));</script>
```

Pass `true` as second argument (`new muWR($('#muWR'), true)`) to skip downloading the song list (no search, no playlist), which is useful on mobile.

## Requirements

- PHP 8.1 or later
- `ffmpeg`, only if your library contains FLAC files (they are transcoded to MP3 on the fly)

## Installation

1. Clone muWR on your web server (for instance under `/var/www`).
2. Copy `config.sample.php` to `config.php` and set `music_root` to your music directory.
3. Make sure PHP can read your music directory.
4. Open `index.html` in your browser.

The music library is scanned on the first request and cached (by default in the system temporary directory) for `cache_ttl` seconds, so new songs show up after at most one hour by default.

When a user opens muWR, the list of songs is downloaded once to feed the search box and the playlist. This can take a while for a large collection, so use the "next" and "random" buttons rather than reloading the page.

The search box filters the playlist as you type. Every word must appear somewhere in the song path, ignoring case, accents and apostrophe style (`l'ete` finds `L’Été`, `coeur` finds `Cœur`). Press Enter to play the first match.

## API

`muWRapi.php` answers JSON, with an `error` field and an HTTP error code on failure.

| Request | Result |
| --- | --- |
| `?action=track` | Next song of the session (random for the first one) |
| `?action=track&random=1` | Random song |
| `?action=track&i=N` | Song number `N` |
| `?action=db` | List of all songs |
| `?action=stream&i=N` | Audio stream of song `N` |

`track` returns `{"index": N, "name": "...", "url": "..."}`.

## Security notes

Songs are served through `muWRapi.php` only: your music directory and the index cache do not need to be (and should not be) reachable from the web.

Enjoy!
