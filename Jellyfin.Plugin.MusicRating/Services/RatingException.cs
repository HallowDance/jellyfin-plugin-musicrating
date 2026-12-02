using System;

namespace Jellyfin.Plugin.MusicRating.Services;

/// <summary>
/// Why a rating operation was refused.
/// </summary>
public enum RatingError
{
    /// <summary>
    /// The input is invalid.
    /// </summary>
    Invalid,

    /// <summary>
    /// The rating or item does not exist.
    /// </summary>
    NotFound,

    /// <summary>
    /// The song is already rated.
    /// </summary>
    Duplicate
}

/// <summary>
/// Thrown when a rating operation is refused; the controller maps <see cref="Error"/> to an HTTP status.
/// </summary>
public class RatingException : Exception
{
    /// <summary>
    /// Initializes a new instance of the <see cref="RatingException"/> class.
    /// </summary>
    /// <param name="error">Why the operation was refused.</param>
    /// <param name="message">A message for the client.</param>
    public RatingException(RatingError error, string message)
        : base(message)
    {
        Error = error;
    }

    /// <summary>
    /// Gets why the operation was refused.
    /// </summary>
    public RatingError Error { get; }
}
