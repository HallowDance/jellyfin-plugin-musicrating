using System;

namespace Jellyfin.Plugin.MusicRating.Models;

/// <summary>
/// Request body for creating or updating a rating.
/// </summary>
public class RatingInput
{
    /// <summary>
    /// Gets or sets the Jellyfin library item. When set, a missing title or artist is filled from the item.
    /// When not set, the plugin tries to find the song in the library by title and artist.
    /// </summary>
    public Guid? ItemId { get; set; }

    /// <summary>
    /// Gets or sets the song title.
    /// </summary>
    public string? Title { get; set; }

    /// <summary>
    /// Gets or sets the artist name.
    /// </summary>
    public string? Artist { get; set; }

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
}
