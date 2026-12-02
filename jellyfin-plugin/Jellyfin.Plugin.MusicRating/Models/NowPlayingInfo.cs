using System;

namespace Jellyfin.Plugin.MusicRating.Models;

/// <summary>
/// The song the current user is playing, plus their existing rating of it.
/// </summary>
public class NowPlayingInfo
{
    /// <summary>
    /// Gets or sets the library item being played.
    /// </summary>
    public Guid ItemId { get; set; }

    /// <summary>
    /// Gets or sets the song title.
    /// </summary>
    public string Title { get; set; } = string.Empty;

    /// <summary>
    /// Gets or sets the artist name.
    /// </summary>
    public string Artist { get; set; } = string.Empty;

    /// <summary>
    /// Gets or sets the album name.
    /// </summary>
    public string? Album { get; set; }

    /// <summary>
    /// Gets or sets the user's existing rating of this song, if any.
    /// </summary>
    public SongRating? Rating { get; set; }
}
