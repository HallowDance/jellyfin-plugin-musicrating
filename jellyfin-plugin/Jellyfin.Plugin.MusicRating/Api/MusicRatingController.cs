using System;
using System.Collections.Generic;
using System.Net.Mime;
using System.Threading.Tasks;
using Jellyfin.Data;
using Jellyfin.Database.Implementations.Entities;
using Jellyfin.Database.Implementations.Enums;
using Jellyfin.Plugin.MusicRating.Models;
using Jellyfin.Plugin.MusicRating.Services;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.Net;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.MusicRating.Api;

/// <summary>
/// HTTP API for the Music Rating plugin. All endpoints require a logged-in Jellyfin user.
/// </summary>
/// <remarks>
/// Every endpoint acts on the calling user's ratings. Administrators and API keys may pass
/// <c>userId</c> to act on another user, e.g. to run an import with an API key.
/// </remarks>
[ApiController]
[Authorize]
[Route("MusicRating")]
[Produces(MediaTypeNames.Application.Json)]
public class MusicRatingController : ControllerBase
{
    private readonly RatingService _ratingService;
    private readonly IAuthorizationContext _authorizationContext;
    private readonly IUserManager _userManager;

    /// <summary>
    /// Initializes a new instance of the <see cref="MusicRatingController"/> class.
    /// </summary>
    /// <param name="ratingService">The rating service.</param>
    /// <param name="authorizationContext">Instance of the <see cref="IAuthorizationContext"/> interface.</param>
    /// <param name="userManager">Instance of the <see cref="IUserManager"/> interface.</param>
    public MusicRatingController(RatingService ratingService, IAuthorizationContext authorizationContext, IUserManager userManager)
    {
        _ratingService = ratingService;
        _authorizationContext = authorizationContext;
        _userManager = userManager;
    }

    /// <summary>
    /// Health check: confirms the plugin is loaded and reports its version.
    /// </summary>
    /// <response code="200">Plugin is loaded.</response>
    /// <returns>The plugin name and version.</returns>
    [HttpGet("Ping")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult<object> Ping()
    {
        return Ok(new { Name = Plugin.Instance?.Name, Version = Plugin.Instance?.Version.ToString() });
    }

    /// <summary>
    /// Serves the client script that the web client loads to show the rating UI.
    /// Anonymous because a script tag cannot send the auth header; the script itself holds no user data.
    /// </summary>
    /// <response code="200">The script.</response>
    /// <returns>The script.</returns>
    [HttpGet("ClientScript")]
    [AllowAnonymous]
    [Produces("application/javascript")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult GetClientScript()
    {
        var stream = typeof(Plugin).Assembly.GetManifestResourceStream(typeof(Plugin).Namespace + ".Web.client.js");
        if (stream is null)
        {
            return NotFound();
        }

        Response.Headers.CacheControl = "public, max-age=31536000, immutable";
        return File(stream, "application/javascript");
    }

    /// <summary>
    /// Lists the user's ratings.
    /// </summary>
    /// <param name="userId">Optional user to act for (administrators only).</param>
    /// <response code="200">The ratings.</response>
    /// <returns>The ratings.</returns>
    [HttpGet("Ratings")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public Task<ActionResult<List<SongRating>>> GetRatings([FromQuery] Guid? userId)
        => WithUser<List<SongRating>>(userId, async user => await _ratingService.GetAllAsync(user).ConfigureAwait(false));

    /// <summary>
    /// Gets one rating.
    /// </summary>
    /// <param name="ratingId">The rating id.</param>
    /// <param name="userId">Optional user to act for (administrators only).</param>
    /// <response code="200">The rating.</response>
    /// <response code="404">No such rating.</response>
    /// <returns>The rating.</returns>
    [HttpGet("Ratings/{ratingId}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public Task<ActionResult<SongRating>> GetRating([FromRoute] Guid ratingId, [FromQuery] Guid? userId)
        => WithUser<SongRating>(userId, async user =>
            await _ratingService.GetAsync(user, ratingId).ConfigureAwait(false) is { } rating ? rating : NotFound());

    /// <summary>
    /// Gets the user's rating of a library item.
    /// </summary>
    /// <param name="itemId">The library item id.</param>
    /// <param name="userId">Optional user to act for (administrators only).</param>
    /// <response code="200">The rating.</response>
    /// <response code="404">The item is not rated.</response>
    /// <returns>The rating.</returns>
    [HttpGet("Items/{itemId}/Rating")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public Task<ActionResult<SongRating>> GetItemRating([FromRoute] Guid itemId, [FromQuery] Guid? userId)
        => WithUser<SongRating>(userId, async user =>
            await _ratingService.GetByItemAsync(user, itemId).ConfigureAwait(false) is { } rating ? rating : NotFound());

    /// <summary>
    /// Adds a rating.
    /// </summary>
    /// <param name="input">The rating.</param>
    /// <param name="userId">Optional user to act for (administrators only).</param>
    /// <response code="201">The rating was added.</response>
    /// <response code="400">The input is invalid.</response>
    /// <response code="404">The given library item does not exist.</response>
    /// <response code="409">The song is already rated.</response>
    /// <returns>The stored rating.</returns>
    [HttpPost("Ratings")]
    [Consumes(MediaTypeNames.Application.Json)]
    [ProducesResponseType(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public Task<ActionResult<SongRating>> CreateRating([FromBody] RatingInput input, [FromQuery] Guid? userId)
        => WithUser<SongRating>(userId, async user =>
        {
            var rating = await _ratingService.CreateAsync(user, input).ConfigureAwait(false);
            return CreatedAtAction(nameof(GetRating), new { ratingId = rating.Id }, rating);
        });

    /// <summary>
    /// Replaces a rating.
    /// </summary>
    /// <param name="ratingId">The rating id.</param>
    /// <param name="input">The new values.</param>
    /// <param name="userId">Optional user to act for (administrators only).</param>
    /// <response code="200">The rating was updated.</response>
    /// <response code="400">The input is invalid.</response>
    /// <response code="404">No such rating, or the given library item does not exist.</response>
    /// <response code="409">Another rating already covers this song.</response>
    /// <returns>The stored rating.</returns>
    [HttpPut("Ratings/{ratingId}")]
    [Consumes(MediaTypeNames.Application.Json)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public Task<ActionResult<SongRating>> UpdateRating([FromRoute] Guid ratingId, [FromBody] RatingInput input, [FromQuery] Guid? userId)
        => WithUser<SongRating>(userId, async user => await _ratingService.UpdateAsync(user, ratingId, input).ConfigureAwait(false));

    /// <summary>
    /// Deletes a rating.
    /// </summary>
    /// <param name="ratingId">The rating id.</param>
    /// <param name="userId">Optional user to act for (administrators only).</param>
    /// <response code="204">The rating was deleted.</response>
    /// <response code="404">No such rating.</response>
    /// <returns>No content.</returns>
    [HttpDelete("Ratings/{ratingId}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> DeleteRating([FromRoute] Guid ratingId, [FromQuery] Guid? userId)
    {
        var result = await WithUser<object>(userId, async user =>
        {
            await _ratingService.DeleteAsync(user, ratingId).ConfigureAwait(false);
            return NoContent();
        }).ConfigureAwait(false);
        return result.Result!;
    }

    /// <summary>
    /// Gets the song the user is playing right now, with their existing rating of it.
    /// </summary>
    /// <param name="userId">Optional user to act for (administrators only).</param>
    /// <response code="200">The song being played.</response>
    /// <response code="204">Nothing is playing.</response>
    /// <returns>The song being played.</returns>
    [HttpGet("NowPlaying")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public Task<ActionResult<NowPlayingInfo>> GetNowPlaying([FromQuery] Guid? userId)
        => WithUser<NowPlayingInfo>(userId, async user =>
            await _ratingService.GetNowPlayingAsync(user).ConfigureAwait(false) is { } info ? info : NoContent());

    /// <summary>
    /// Gets statistics over the user's ratings.
    /// </summary>
    /// <param name="userId">Optional user to act for (administrators only).</param>
    /// <response code="200">The statistics.</response>
    /// <returns>The statistics.</returns>
    [HttpGet("Statistics")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public Task<ActionResult<RatingStatistics>> GetStatistics([FromQuery] Guid? userId)
        => WithUser<RatingStatistics>(userId, async user => await _ratingService.GetStatisticsAsync(user).ConfigureAwait(false));

    /// <summary>
    /// Imports ratings from the standalone app's <c>songs_data.json</c>. Already-rated songs are skipped.
    /// </summary>
    /// <param name="songs">The contents of <c>songs_data.json</c>.</param>
    /// <param name="userId">Optional user to import for (administrators only).</param>
    /// <response code="200">The import ran; the body says what was added and skipped.</response>
    /// <returns>The import result.</returns>
    [HttpPost("Import")]
    [Consumes(MediaTypeNames.Application.Json)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public Task<ActionResult<ImportResult>> Import([FromBody] List<LegacySong> songs, [FromQuery] Guid? userId)
        => WithUser<ImportResult>(userId, async user => await _ratingService.ImportAsync(user, songs).ConfigureAwait(false));

    /// <summary>
    /// Resolves the user to act for, runs <paramref name="action"/>, and maps <see cref="RatingException"/> to HTTP errors.
    /// </summary>
    private async Task<ActionResult<T>> WithUser<T>(Guid? requestedUserId, Func<User, Task<ActionResult<T>>> action)
    {
        var auth = await _authorizationContext.GetAuthorizationInfo(Request).ConfigureAwait(false);

        Guid userId;
        if (requestedUserId is { } requested && requested != Guid.Empty && requested != auth.UserId)
        {
            var isAdmin = auth.IsApiKey || (auth.User?.HasPermission(PermissionKind.IsAdministrator) ?? false);
            if (!isAdmin)
            {
                return Forbid();
            }

            userId = requested;
        }
        else
        {
            userId = auth.UserId;
        }

        if (userId == Guid.Empty)
        {
            return BadRequest("No user: API keys must pass userId.");
        }

        var user = _userManager.GetUserById(userId);
        if (user is null)
        {
            return NotFound("User not found.");
        }

        try
        {
            return await action(user).ConfigureAwait(false);
        }
        catch (RatingException ex)
        {
            return ex.Error switch
            {
                RatingError.NotFound => NotFound(ex.Message),
                RatingError.Duplicate => Conflict(ex.Message),
                _ => BadRequest(ex.Message)
            };
        }
    }
}
