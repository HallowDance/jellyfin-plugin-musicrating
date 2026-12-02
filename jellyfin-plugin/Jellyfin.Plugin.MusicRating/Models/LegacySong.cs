using System.Text.Json.Serialization;

namespace Jellyfin.Plugin.MusicRating.Models;

/// <summary>
/// One entry of the standalone Flask app's <c>songs_data.json</c>, used for import.
/// </summary>
public class LegacySong
{
    /// <summary>
    /// Gets or sets the song title.
    /// </summary>
    [JsonPropertyName("title")]
    public string? Title { get; set; }

    /// <summary>
    /// Gets or sets the artist name.
    /// </summary>
    [JsonPropertyName("artist")]
    public string? Artist { get; set; }

    /// <summary>
    /// Gets or sets the melody rating.
    /// </summary>
    [JsonPropertyName("melody_rating")]
    public int MelodyRating { get; set; }

    /// <summary>
    /// Gets or sets the instrumentation rating.
    /// </summary>
    [JsonPropertyName("instrumentation_rating")]
    public int InstrumentationRating { get; set; }

    /// <summary>
    /// Gets or sets the storytelling rating.
    /// </summary>
    [JsonPropertyName("storytelling_rating")]
    public int StorytellingRating { get; set; }

    /// <summary>
    /// Gets or sets the atmosphere rating.
    /// </summary>
    [JsonPropertyName("atmosphere_rating")]
    public int AtmosphereRating { get; set; }

    /// <summary>
    /// Gets or sets the production bonus.
    /// </summary>
    [JsonPropertyName("production_bonus_rating")]
    public double ProductionBonusRating { get; set; }
}
