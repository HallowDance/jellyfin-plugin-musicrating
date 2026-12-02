using System;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.MusicRating.Web;

/// <summary>
/// Adds a middleware in front of the server pipeline that inserts the Music Rating client script
/// into the web client's <c>index.html</c> as it is served. Nothing on disk is changed, so
/// uninstalling the plugin removes the UI and web client upgrades keep working.
/// </summary>
public class ScriptInjectionStartupFilter : IStartupFilter
{
    private const string Marker = "data-music-rating";

    private readonly ILogger<ScriptInjectionStartupFilter> _logger;

    /// <summary>
    /// Initializes a new instance of the <see cref="ScriptInjectionStartupFilter"/> class.
    /// </summary>
    /// <param name="logger">Instance of the <see cref="ILogger{ScriptInjectionStartupFilter}"/> interface.</param>
    public ScriptInjectionStartupFilter(ILogger<ScriptInjectionStartupFilter> logger)
    {
        _logger = logger;
    }

    /// <inheritdoc />
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next)
    {
        return app =>
        {
            app.Use(InjectAsync);
            next(app);
        };
    }

    private static bool IsIndexRequest(HttpRequest request)
    {
        if (!HttpMethods.IsGet(request.Method))
        {
            return false;
        }

        // Matches with or without a configured base URL, e.g. /jellyfin/web/.
        var path = request.Path.Value ?? string.Empty;
        return path.EndsWith("/web/", StringComparison.OrdinalIgnoreCase)
            || path.EndsWith("/web/index.html", StringComparison.OrdinalIgnoreCase);
    }

    private async Task InjectAsync(HttpContext context, Func<Task> next)
    {
        if (!IsIndexRequest(context.Request))
        {
            await next().ConfigureAwait(false);
            return;
        }

        // Ask the inner pipeline for a plain, full response we can edit:
        // no compression and no 304 Not Modified.
        context.Request.Headers.Remove("Accept-Encoding");
        context.Request.Headers.Remove("If-None-Match");
        context.Request.Headers.Remove("If-Modified-Since");

        var originalBody = context.Response.Body;
        using var buffer = new MemoryStream();
        context.Response.Body = buffer;
        try
        {
            await next().ConfigureAwait(false);
        }
        finally
        {
            context.Response.Body = originalBody;
        }

        buffer.Position = 0;
        var isHtml = context.Response.StatusCode == StatusCodes.Status200OK
            && (context.Response.ContentType?.StartsWith("text/html", StringComparison.OrdinalIgnoreCase) ?? false);
        if (!isHtml)
        {
            await buffer.CopyToAsync(originalBody).ConfigureAwait(false);
            return;
        }

        var html = Encoding.UTF8.GetString(buffer.ToArray());
        var bodyEnd = html.LastIndexOf("</body>", StringComparison.OrdinalIgnoreCase);
        if (bodyEnd < 0 || html.Contains(Marker, StringComparison.Ordinal))
        {
            _logger.LogDebug("Music Rating: index.html has no </body> or already has the script; serving unchanged");
            buffer.Position = 0;
            await buffer.CopyToAsync(originalBody).ConfigureAwait(false);
            return;
        }

        // The page lives at <base>/web/, so a relative URL reaches <base>/MusicRating/ClientScript.
        // The query string changes with every build, so browsers pick up a new script after an upgrade.
        var version = typeof(ScriptInjectionStartupFilter).Assembly.ManifestModule.ModuleVersionId.ToString("N");
        var tag = $"<script defer src=\"../MusicRating/ClientScript?v={version}\" {Marker}></script>";
        var bytes = Encoding.UTF8.GetBytes(html.Insert(bodyEnd, tag));

        context.Response.Headers.Remove("ETag");
        context.Response.Headers.Remove("Last-Modified");
        context.Response.ContentLength = bytes.Length;
        await originalBody.WriteAsync(bytes).ConfigureAwait(false);
    }
}
