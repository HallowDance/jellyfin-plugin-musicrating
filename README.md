# Music Rating for Jellyfin

A Jellyfin plugin for rating songs on four dimensions — **melody**, **instrumentation**,
**storytelling** and **atmosphere** (1–10 each) — plus a **production bonus** of −0.5, 0 or +0.5.
A song's score is the mean of the four ratings plus the bonus.

You rate from where you listen: a star sits next to the heart on Jellyfin's now-playing bar,
and the dialogs use Jellyfin's own styling, so they follow your theme.

> This project started as a standalone Flask web app that pulled the "now playing" track from
> Spotify or Jellyfin. It is now a Jellyfin plugin. The Flask app is still in the git history
> (last version: commit `b4a04d8`), and its ratings can be imported — see
> [Migrating from the Flask app](#migrating-from-the-flask-app).

## Features

- **Rate what's playing.** Press the star on the now-playing bar or the now-playing page. It turns
  gold for songs you've rated. For 30 seconds after a song ends, the dialog also offers to rate
  the song that just finished.
- **Your library of ratings.** *Music Ratings* in the side menu lists every rating, searchable and
  sortable, with links to the songs in your library, plus statistics with per-category histograms.
- **Songs outside your library.** Ratings are linked to library items when the song is there, and
  kept by title and artist when it isn't.
- **Shows up in other clients.** Optionally, each song's score is written to its Jellyfin user
  rating (on by default; turn it off in the plugin settings).
- **Per user.** Every Jellyfin user has their own ratings.

## Requirements

- Jellyfin **10.11** or later
- The Jellyfin **web client** (the rating UI is added to it; other clients don't show it)

## Installation

1. In the Jellyfin dashboard, go to **Plugins**, open the plugin **repositories** settings, and add:
   - Name: `Music Rating`
   - URL: `https://raw.githubusercontent.com/HallowDance/jellyfin-plugin-musicrating/main/manifest.json`
2. Go to the **Catalog**, find **Music Rating**, and install it.
3. Restart Jellyfin, then reload the web client in your browser.

The plugin adds its script to the web client as the page is served; nothing on disk is changed,
and uninstalling the plugin removes the UI.

## Usage

- **Rate a song:** play it and press ☆ on the now-playing bar. Click a segment of each meter, or
  use the keyboard: arrow keys step a meter, `1`–`9` set it and `0` sets 10.
- **Browse and edit:** open the side menu → **Music Ratings**. Click a rating to edit it; use
  *Rate a song* to add one by hand.

## Data

Ratings are stored per user as JSON in Jellyfin's plugin configuration folder, e.g.
`/var/lib/jellyfin/plugins/configurations/MusicRating/<user id>.json`. Back up that folder with
the rest of your Jellyfin configuration.

## API

All endpoints need a Jellyfin login (`X-Emby-Token` header) and act on the caller's ratings.
Administrators and API keys can pass `?userId=` to act for another user.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/MusicRating/Ratings` | List ratings |
| `GET` | `/MusicRating/Ratings/{id}` | Get one rating |
| `POST` | `/MusicRating/Ratings` | Add a rating (`409` if the song is already rated) |
| `PUT` | `/MusicRating/Ratings/{id}` | Replace a rating |
| `DELETE` | `/MusicRating/Ratings/{id}` | Delete a rating |
| `GET` | `/MusicRating/Items/{itemId}/Rating` | Rating of a library item (`404` if unrated) |
| `GET` | `/MusicRating/NowPlaying` | The song you're playing and your rating of it (`204` if nothing) |
| `GET` | `/MusicRating/Statistics` | Means, standard deviations and histograms |
| `POST` | `/MusicRating/Import` | Import the Flask app's `songs_data.json` |

A rating body looks like:

```json
{ "ItemId": "…", "Title": "…", "Artist": "…",
  "Melody": 7, "Instrumentation": 6, "Storytelling": 8, "Atmosphere": 7, "ProductionBonus": 0.5 }
```

`ItemId` is optional; without it the plugin looks the song up by title and artist.

## Migrating from the Flask app

Post the old `songs_data.json` to the import endpoint with an API key (*Dashboard → API Keys*)
and the Jellyfin user id the ratings belong to:

```bash
curl -X POST "https://your-jellyfin/MusicRating/Import?userId=<user id>" \
  -H "X-Emby-Token: <api key>" -H "Content-Type: application/json" \
  --data-binary @songs_data.json
```

Songs already rated are skipped, so running it twice is harmless. The response lists which songs
were linked to library items and which were kept by title and artist only.

## Development

Requires the .NET 9 SDK.

```bash
dotnet build -c Release
# → Jellyfin.Plugin.MusicRating/bin/Release/net9.0/Jellyfin.Plugin.MusicRating.dll
```

- `Jellyfin.Plugin.MusicRating/Web/client.js` — the web client UI
- `Jellyfin.Plugin.MusicRating/Web/ScriptInjectionStartupFilter.cs` — adds that script to `index.html`
- `Jellyfin.Plugin.MusicRating/Services/` — storage, validation, library matching, statistics
- `Jellyfin.Plugin.MusicRating/Api/MusicRatingController.cs` — the REST API

**Testing on your own server:** `deploy.sh` builds the plugin and installs it through Jellyfin's
package API (no sudo on the server). It needs SSH access to the server and a `.env` file next to it:

```env
DEPLOY_HOST=my-jellyfin-host   # SSH host running Jellyfin as the systemd service "jellyfin"
JELLYFIN_URL=https://my-jellyfin.example
JELLYFIN_API_KEY=...           # an admin API key
```

**Releasing:** bump the version in `build.yaml` and `AssemblyVersion`/`FileVersion` in the
`.csproj`, update the changelog in `build.yaml`, commit, then push a matching tag:

```bash
git tag v0.6.0.0 && git push origin v0.6.0.0
```

The release workflow builds the zip, publishes a GitHub release, and adds the version to
`manifest.json`, which Jellyfin servers pick up as an update.

## License

[GPL-3.0](LICENSE)
