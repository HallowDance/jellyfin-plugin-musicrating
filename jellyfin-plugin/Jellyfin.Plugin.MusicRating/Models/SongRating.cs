using System;

namespace Jellyfin.Plugin.MusicRating.Models;

/// <summary>
/// One user's rating of one song.
/// </summary>
public class SongRating
{
    /// <summary>
    /// Gets or sets the rating id.
    /// </summary>
    public Guid Id { get; set; } = Guid.NewGuid();

    /// <summary>
    /// Gets or sets the Jellyfin library item this rating belongs to,
    /// or <c>null</c> for a song that is not in the library.
    /// </summary>
    public Guid? ItemId { get; set; }

    /// <summary>
    /// Gets or sets the song title.
    /// </summary>
    public string Title { get; set; } = string.Empty;

    /// <summary>
    /// Gets or sets the artist name.
    /// </summary>
    public string Artist { get; set; } = string.Empty;

    /// <summary>
    /// Gets or sets the melody rating (1-10).
    /// </summary>
    public int Melody { get; set; }

    /// <summary>
    /// Gets or sets the instrumentation rating (1-10).
    /// </summary>
    public int Instrumentation { get; set; }

    /// <summary>
    /// Gets or sets the storytelling rating (1-10).
    /// </summary>
    public int Storytelling { get; set; }

    /// <summary>
    /// Gets or sets the atmosphere rating (1-10).
    /// </summary>
    public int Atmosphere { get; set; }

    /// <summary>
    /// Gets or sets the production bonus (-0.5, 0 or 0.5).
    /// </summary>
    public double ProductionBonus { get; set; }

    /// <summary>
    /// Gets or sets when the rating was created.
    /// </summary>
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    /// <summary>
    /// Gets or sets when the rating was last changed.
    /// </summary>
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    /// <summary>
    /// Gets the overall score: the mean of the four ratings plus the production bonus.
    /// </summary>
    public double Average => ((Melody + Instrumentation + Storytelling + Atmosphere) / 4.0) + ProductionBonus;
}
