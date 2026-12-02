# Music Rating for Jellyfin

A Jellyfin plugin for rating songs. Each song gets a score from 1 to 10 for **melody**,
**instrumentation**, **storytelling** and **atmosphere**, plus a **production bonus** of −0.5, 0
or +0.5. The overall score is the average of the four ratings plus the bonus.

You rate songs while you listen: there's a star next to the heart on the now-playing bar. The
rating dialogs use Jellyfin's own styling and pick up your theme's colours.

![Rating a song from the now-playing bar, switching to the song that just finished, then browsing ratings and statistics](docs/demo.gif)

This project started as a standalone Flask web app that read the current track from Spotify or
Jellyfin. It's now a Jellyfin plugin. The old app is still in the git history (last commit
`b4a04d8`), and you can [import its ratings](#importing-ratings-from-the-old-flask-app).

## Contents

- [Requirements](#requirements)
- [Installation](#installation)
- [Usage](#usage)
- [Settings](#settings)
- [Troubleshooting](#troubleshooting)
- [Where the data lives](#where-the-data-lives)
- [Importing ratings from the old Flask app](#importing-ratings-from-the-old-flask-app)
- [API](#api)
- [Development](#development)

## Requirements

- Jellyfin 10.11 or newer.
- An administrator account on the server, to install the plugin.
- The Jellyfin web client, in a browser. The rating buttons and dialogs are added to the web
  client, so apps with their own interface (Finamp, Findroid, Swiftfin, the TV apps) won't show
  them. Apps that wrap the web client, such as Jellyfin Media Player, should work but haven't
  been tested.

## Installation

### Add the plugin repository

1. Sign in to Jellyfin as an administrator and open the **Dashboard**.
2. In the sidebar, under *Plugins*, click **Plugins**.
3. Click **Manage Repositories** at the top of the page, then **New Repository**.
4. Fill in the two fields and click **Add**:
   - **Repository Name:** `Music Rating`
   - **Repository URL:** `https://raw.githubusercontent.com/HallowDance/jellyfin-plugin-musicrating/main/manifest.json`

### Install the plugin

1. Go back to **Plugins** and choose the **Available** filter, or type `Music Rating` in the
   search box.
2. Click **Music Rating** and install the newest version.
3. Restart Jellyfin. You can do this from the **Dashboard** page with the **Restart** button, or
   restart the service or container the way you normally would.
4. Reload Jellyfin in your browser. Browser tabs that were open before the restart still have
   the old page loaded, so use a hard reload (Ctrl+Shift+R, or Cmd+Shift+R on a Mac).

To check that it worked, play any song. A star outline should appear next to the heart on the
now-playing bar at the bottom, and **Music Ratings** should appear in the side menu.

The plugin doesn't modify any files of the web client. It adds its script to the page as the
server sends it, so web client upgrades don't break it, and uninstalling the plugin removes the
interface again.

### Installing without the repository

If your server can't reach GitHub, you can install a release by hand:

1. Download `musicrating_<version>.zip` from the
   [releases page](https://github.com/HallowDance/jellyfin-plugin-musicrating/releases).
2. Create a folder called `Music Rating_<version>` (for example `Music Rating_0.5.0.0`) inside
   Jellyfin's `plugins` folder and unzip the DLL into it. The `plugins` folder is usually at:
   - Debian/Ubuntu packages: `/var/lib/jellyfin/plugins`
   - Docker: `/config/plugins`
   - Windows: `C:\ProgramData\Jellyfin\Server\plugins`
3. On Linux, make sure the folder belongs to the user Jellyfin runs as (usually `jellyfin`), since
   Jellyfin writes a `meta.json` file into it.
4. Restart Jellyfin and reload the browser.

Installed this way, Jellyfin won't tell you about new versions.

### Updating

When a new version is released, it shows up on the plugin's page in the dashboard. Jellyfin's
*Update Plugins* scheduled task installs updates automatically for plugins that allow it. Either
way, restart Jellyfin and reload the browser afterwards.

### Uninstalling

Open **Dashboard → Plugins → Music Rating**, click **Uninstall**, and restart Jellyfin. Your
ratings are not deleted when you uninstall; see [Where the data lives](#where-the-data-lives) if
you want to remove them too.

## Usage

### Rating the song that's playing

Play a song in the web client and click the star next to the heart on the now-playing bar. The
same star is on the full-screen now-playing page. A star outline means you haven't rated the
song yet; a gold star means you have, and hovering over it shows your score.

The rating dialog shows the song with its album art, and below that:

- A meter from 1 to 10 for each of melody, instrumentation, storytelling and atmosphere. Click a
  segment to set the score. On a computer, hovering over the meter previews the score before you
  click.
- A switch for the production bonus: −0.5, None or +0.5.
- A ring in the top right with the overall score. Until all four categories have a score, it
  shows how many you've filled in.

Click **Save** when all four categories have a score. If you've rated the song before, the dialog
opens with your earlier scores, and **Remove** in the bottom left deletes the rating.

You can also use the keyboard. Tab moves between the meters, the arrow keys move a meter up or
down, the number keys 1 to 9 set it directly, and 0 sets it to 10. Escape closes the dialog.

### Rating the song that just finished

Songs often end before you get to rate them. For 30 seconds after the track changes, the
rating dialog shows a **Just played** bar at the top with the previous song and a countdown.
Click it to rate that song instead. From there, a **Now playing** bar takes you back to the
current song.

### Browsing your ratings

Open the side menu (☰) and click **Music Ratings**. The **Ratings** tab lists everything you've
rated:

- Search by title or artist.
- Sort by highest rated, lowest rated, most recently rated, title or artist.
- Click a row to edit that rating.
- The album icon at the end of a row opens the song in your library. A cloud icon instead
  means the song isn't in your library (see below).
- **Rate a song** adds a rating by hand, for example for something you heard elsewhere.

The **Statistics** tab shows how many songs you've rated, your average score, and a histogram
for each category with its mean and standard deviation.

### Songs that aren't in your library

You can rate songs that aren't in your Jellyfin library. Use **Rate a song** in Music Ratings and
type the title and artist. When you save, the plugin looks the song up in your library. It
needs the exact title (upper/lower case doesn't matter) and at least one matching artist. If it
finds the song, the rating is linked to it; if not, the rating is kept with just the title and
artist. Editing and saving the rating later tries the lookup again, so ratings get linked once
you add the music.

### How the score is calculated

The score is the average of the four categories plus the production bonus. For example,
melody 8, instrumentation 7, storytelling 6 and atmosphere 9 average to 7.5, and with a +0.5
bonus the score is 8.0. Scores can therefore range from 0.5 to 10.5.

### More than one user

Every Jellyfin user has their own ratings and only sees their own. Nothing needs to be set up
per user.

## Settings

Open **Dashboard → Plugins → Music Rating** and click **Settings**. There is one option:

**Sync average to Jellyfin user rating** (on by default). Jellyfin keeps a rating per user for
every item, which other Jellyfin apps can show and sort by. With this option on, saving a rating
in this plugin also writes the score to that Jellyfin rating (limited to 0 to 10), and removing a
rating here clears it. This only works for songs that are linked to your library. If you set
ratings in other Jellyfin apps and don't want this plugin to overwrite them, turn the option off.

## Troubleshooting

**There's no star on the now-playing bar.**
Reload the page with Ctrl+Shift+R after installing or updating. Check that Music Rating shows as
*Active* under Dashboard → Plugins. The star only appears for music, not for videos. If you use
a reverse proxy or CDN that caches pages (Cloudflare, for example), clear its cache for
`/web/index.html`.

**A song I own is marked as not in my library.**
The automatic lookup needs the same title as in Jellyfin and at least one of the same artists.
Something like "Song (Remastered)" won't match "Song". Play the song and rate it from the
now-playing bar instead; that always links the rating to the right item.

**The Statistics tab doesn't match the old Flask app.**
The old app measured each category's spread around the overall average instead of the
category's own average. This plugin uses each category's own average, so the standard
deviations are different.

## Where the data lives

Ratings are stored as one JSON file per user in Jellyfin's plugin configuration folder:

- Debian/Ubuntu packages: `/var/lib/jellyfin/plugins/configurations/MusicRating/`
- Docker: `/config/plugins/configurations/MusicRating/`

Each file is named after the user's Jellyfin ID. Include this folder in your backups. Deleting it
removes everyone's ratings.

## Importing ratings from the old Flask app

The old app kept its ratings in `songs_data.json`. To bring them over:

1. In the dashboard, open **API Keys** and create a key.
2. Find the ID of the Jellyfin user the ratings belong to. Open **Dashboard → Users**, click the
   user, and copy the `userId` value from the address bar.
3. Send the file to the plugin:

   ```bash
   curl -X POST "https://your-jellyfin.example/MusicRating/Import?userId=<user id>" \
     -H "X-Emby-Token: <api key>" \
     -H "Content-Type: application/json" \
     --data-binary @songs_data.json
   ```

The response says how many ratings were imported, how many were linked to songs in your library,
and lists the ones that weren't. Songs that are already rated are skipped, so you can run the
import again without creating duplicates. You can delete the API key afterwards.

## API

Everything the interface does goes through a small REST API. All endpoints need a Jellyfin
token in the `X-Emby-Token` header and work on the signed-in user's ratings. Administrators and
API keys can add `?userId=<id>` to work on another user's ratings.

| Method | Path | What it does |
|---|---|---|
| `GET` | `/MusicRating/Ratings` | List all ratings |
| `GET` | `/MusicRating/Ratings/{id}` | Get one rating |
| `POST` | `/MusicRating/Ratings` | Add a rating. Returns `409` if the song is already rated |
| `PUT` | `/MusicRating/Ratings/{id}` | Change a rating |
| `DELETE` | `/MusicRating/Ratings/{id}` | Delete a rating |
| `GET` | `/MusicRating/Items/{itemId}/Rating` | The rating for a library item, or `404` |
| `GET` | `/MusicRating/NowPlaying` | The song you're playing and your rating of it, or `204` |
| `GET` | `/MusicRating/Statistics` | Averages, standard deviations and histograms |
| `POST` | `/MusicRating/Import` | Import the old app's `songs_data.json` |

Adding or changing a rating takes a body like this:

```json
{
  "ItemId": "3272b32ff6de0fb1c4518b9d84c0f272",
  "Melody": 8,
  "Instrumentation": 7,
  "Storytelling": 6,
  "Atmosphere": 9,
  "ProductionBonus": 0.5
}
```

With an `ItemId`, the title and artist are taken from the library. Without one, send `Title` and
`Artist` and the plugin looks the song up itself.

## Development

You need the .NET 9 SDK.

```bash
dotnet build -c Release
```

The DLL ends up in `Jellyfin.Plugin.MusicRating/bin/Release/net9.0/`.

Where things are:

- `Jellyfin.Plugin.MusicRating/Web/client.js`: the interface in the web client
- `Jellyfin.Plugin.MusicRating/Web/ScriptInjectionStartupFilter.cs`: adds that script to the
  web client's `index.html`
- `Jellyfin.Plugin.MusicRating/Services/`: storage, validation, library lookup and statistics
- `Jellyfin.Plugin.MusicRating/Api/MusicRatingController.cs`: the REST API

### Trying a build on your own server

`deploy.sh` builds the plugin and installs it on a server you can reach over SSH. It goes
through Jellyfin's own plugin installer, so you don't need root on the server. It expects
Jellyfin to run as the systemd service `jellyfin`, and reads its settings from a `.env` file
next to the script:

```env
DEPLOY_HOST=my-jellyfin-host
JELLYFIN_URL=https://my-jellyfin.example
JELLYFIN_API_KEY=an-admin-api-key
```

The version in `build.yaml` has to be higher than the one installed. The script restarts
Jellyfin, which interrupts anything that's playing.

### Releasing

1. Raise the version in `build.yaml` and in `AssemblyVersion` and `FileVersion` in
   `Jellyfin.Plugin.MusicRating/Jellyfin.Plugin.MusicRating.csproj`.
2. Write the changelog in `build.yaml`.
3. Commit, then push a tag with the same version:

   ```bash
   git tag v0.6.0.0
   git push origin v0.6.0.0
   ```

GitHub Actions then builds the zip, publishes a release, and adds the version to
`manifest.json`. Servers that use the repository see the update from there.

## License

[GPL-3.0](LICENSE)
