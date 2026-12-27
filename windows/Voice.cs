// Hands-free control using the speech recognizer built into Windows. It works offline,
// only knows the phrases below, and every phrase starts with "Hub".
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Speech.Recognition;

namespace GlassesHub
{
    public sealed class Voice : IDisposable
    {
        public const float Threshold = 0.75f;
        public const float SearchThreshold = 0.4f; // free speech scores much lower than fixed phrases
        SpeechRecognitionEngine engine;

        public static IEnumerable<KeyValuePair<string, string>> Phrases()
        {
            Func<string, string, KeyValuePair<string, string>> p = (words, command) => new KeyValuePair<string, string>(words, command);
            string[,] sites = {
                { "you tube", "https://www.youtube.com/" }, { "spotify", "https://open.spotify.com/" },
                { "apple music", "https://music.apple.com/" }, { "netflix", "https://www.netflix.com/" },
                { "disney plus", "https://www.disneyplus.com/" }, { "hulu", "https://www.hulu.com/" },
                { "h b o max", "https://www.hbomax.com/" }, { "prime video", "https://www.primevideo.com/" },
                { "apple t v", "https://tv.apple.com/" }, { "peacock", "https://www.peacocktv.com/" },
                { "paramount plus", "https://www.paramountplus.com/" }, { "crunchyroll", "https://www.crunchyroll.com/" },
                { "twitch", "https://www.twitch.tv/" } };
            for (int i = 0; i < sites.GetLength(0); i++) yield return p(sites[i, 0], "go:" + sites[i, 1]);

            string[,] commands = {
                { "go home", "go:home" }, { "go back", "back" }, { "reload", "reload" },
                { "play", "resume" }, { "pause", "pause" }, { "skip back", "rew" }, { "skip forward", "ffw" },
                { "services", "menu" }, { "close", "close" },
                { "full screen", "full-on" }, { "exit full screen", "full-off" },
                { "bigger", "bigger" }, { "smaller", "smaller" }, { "to glasses", "screen" },
                { "show numbers", "numbers" }, { "hide numbers", "numbers-off" },
                { "scroll down", "scroll-down" }, { "scroll up", "scroll-up" },
                { "keep scrolling", "auto-down" }, { "keep scrolling down", "auto-down" }, { "keep scrolling up", "auto-up" },
                { "stop", "auto-stop" }, { "stop scrolling", "auto-stop" },
                { "scroll to top", "top" }, { "scroll to bottom", "bottom" },
                { "up", "key:ArrowUp:38" }, { "down", "key:ArrowDown:40" },
                { "left", "key:ArrowLeft:37" }, { "right", "key:ArrowRight:39" }, { "select", "key:Enter:13" },
                { "stop listening", "sleep" }, { "start listening", "wake" },
                // watching
                { "fill the screen", "full-on" }, { "captions", "captions" }, { "subtitles", "captions" },
                { "skip intro", "skip-button" }, { "next episode", "skip-button" }, { "start over", "restart" },
                { "skip back thirty", "seek:-30" }, { "skip forward ten", "seek:10" },
                { "skip back one minute", "seek:-60" }, { "skip forward one minute", "seek:60" },
                // sound and speed
                { "volume up", "louder" }, { "louder", "louder" }, { "volume down", "quieter" }, { "quieter", "quieter" },
                { "mute", "mute" }, { "unmute", "unmute" },
                { "faster", "faster" }, { "slower", "slower" }, { "normal speed", "normal-speed" },
                { "next song", "next-track" }, { "next video", "next-track" }, { "previous song", "previous-track" },
                // the page and the window
                { "go forward", "forward" }, { "enter", "key:Enter:13" }, { "tab", "tab" }, { "erase", "erase" }, { "clear text", "clear" },
                { "normal size", "size-reset" }, { "change edges", "edges" }, { "minimize", "minimize" }, { "maximize", "restore" },
                { "quit the app", "quit" }, { "what time is it", "time" }, { "help", "help" }, { "what can I say", "help" },
                // the hub and games
                { "movies", "mode:Movies" }, { "games", "mode:Games" }, { "work", "mode:Work" }, { "travel", "mode:Travel" },
                { "media", "section:media" }, { "files", "section:player" }, { "photos", "section:photos" },
                { "focus timer", "section:desk" }, { "test patterns", "section:glasses" }, { "settings", "section:settings" },
                { "open steam", "app:steam" }, { "open battle net", "app:battlenet" }, { "open epic games", "app:epic" } };
            for (int i = 0; i < commands.GetLength(0); i++) yield return p(commands[i, 0], commands[i, 1]);

            // 30, 40, 50 and 60 are left out: they sound like 13, 14, 15 and 16.
            for (int n = 1; n <= 59; n++)
                if (n < 30 || n % 10 != 0) yield return p("number " + n, "click:" + n);
        }

        public static Grammar BuildGrammar()
        {
            var choices = new Choices();
            foreach (var phrase in Phrases())
                choices.Add(new GrammarBuilder(new SemanticResultValue(phrase.Key, phrase.Value)));
            var builder = new GrammarBuilder { Culture = new CultureInfo("en-US") };
            // The wildcards let a command be picked out while a video is talking over you.
            builder.AppendWildcard();
            builder.Append("hub");
            builder.Append(new SemanticResultKey("command", choices));
            builder.AppendWildcard();
            return new Grammar(builder);
        }

        // "Hub, search for ..." or "Hub, search Netflix for ...": whatever follows is taken as free speech.
        public static Grammar BuildSearchGrammar()
        {
            var openers = new Choices("type", "search for", "search",
                "search you tube for", "search spotify for", "search apple music for", "search netflix for",
                "search prime video for", "search twitch for", "search crunchyroll for");
            var builder = new GrammarBuilder { Culture = new CultureInfo("en-US") };
            builder.AppendWildcard();
            builder.Append("hub");
            builder.Append(new SemanticResultKey("opener", openers));
            var words = new GrammarBuilder();
            words.Culture = builder.Culture;
            words.AppendDictation();
            builder.Append(new SemanticResultKey("query", words));
            return new Grammar(builder) { Name = "search" };
        }

        // Turns a recognised search into "search:<site>:<words>".
        public static string SearchCommand(string heard)
        {
            var typing = System.Text.RegularExpressions.Regex.Match(heard, @"hub type (.+)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
            if (typing.Success) return "type:" + typing.Groups[1].Value.Replace("...", "").Trim();
            var match = System.Text.RegularExpressions.Regex.Match(heard,
                @"hub search (?:(you tube|spotify|apple music|netflix|prime video|twitch|crunchyroll) for |for )?(.+)$",
                System.Text.RegularExpressions.RegexOptions.IgnoreCase);
            if (!match.Success) return null;
            string query = match.Groups[2].Value.Replace("...", "").Trim();
            return query.Length == 0 ? null : "search:" + match.Groups[1].Value.Replace(" ", "").ToLowerInvariant() + ":" + query;
        }

        // heard(command, words) is raised on the thread that called Start.
        // listening() is raised as soon as "Hub" seems to have been said.
        public void Start(Action<string, string> heard, Action listening)
        {
            engine = new SpeechRecognitionEngine(new CultureInfo("en-US"));
            engine.LoadGrammar(BuildGrammar());
            engine.LoadGrammar(BuildSearchGrammar());
            // Act sooner after you stop talking.
            engine.EndSilenceTimeout = TimeSpan.FromMilliseconds(100);
            engine.EndSilenceTimeoutAmbiguous = TimeSpan.FromMilliseconds(250);
            engine.SetInputToDefaultAudioDevice();
            engine.SpeechHypothesized += (s, e) =>
            {
                if (e.Result.Text.Contains("hub")) listening();
            };
            engine.SpeechRecognized += (s, e) =>
            {
                string words = e.Result.Text.Replace("...", "").Trim();
                if (e.Result.Grammar.Name == "search")
                {
                    string search = SearchCommand(words);
                    if (search != null && e.Result.Confidence >= SearchThreshold) heard(search, words);
                }
                else if (e.Result.Confidence >= Threshold)
                    heard((string)e.Result.Semantics["command"].Value, words);
            };
            engine.RecognizeAsync(RecognizeMode.Multiple);
        }

        public void Dispose()
        {
            if (engine == null) return;
            engine.RecognizeAsyncCancel();
            engine.Dispose();
            engine = null;
        }
    }
}
