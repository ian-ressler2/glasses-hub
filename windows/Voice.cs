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
        SpeechRecognitionEngine engine;

        static IEnumerable<KeyValuePair<string, string>> Phrases()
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
                { "up", "key:ArrowUp:38" }, { "down", "key:ArrowDown:40" },
                { "left", "key:ArrowLeft:37" }, { "right", "key:ArrowRight:39" }, { "select", "key:Enter:13" },
                { "stop listening", "sleep" }, { "start listening", "wake" } };
            for (int i = 0; i < commands.GetLength(0); i++) yield return p(commands[i, 0], commands[i, 1]);

            for (int n = 1; n <= 60; n++) yield return p("number " + n, "click:" + n);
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

        // heard(command, words) is raised on the thread that called Start.
        // listening() is raised as soon as "Hub" seems to have been said.
        public void Start(Action<string, string> heard, Action listening)
        {
            engine = new SpeechRecognitionEngine(new CultureInfo("en-US"));
            engine.LoadGrammar(BuildGrammar());
            engine.SetInputToDefaultAudioDevice();
            engine.SpeechHypothesized += (s, e) =>
            {
                if (e.Result.Text.Contains("hub")) listening();
            };
            engine.SpeechRecognized += (s, e) =>
            {
                if (e.Result.Confidence >= Threshold)
                    heard((string)e.Result.Semantics["command"].Value, e.Result.Text.Replace("...", "").Trim());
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
