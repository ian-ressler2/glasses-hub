// What the extra commands do: video full screen, sound, playback, typing and the help list.
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace GlassesHub
{
    partial class HubWindow
    {
        [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);

        static void SystemKey(byte key, int times)
        {
            for (int i = 0; i < times; i++) { keybd_event(key, 0, 1, UIntPtr.Zero); keybd_event(key, 0, 3, UIntPtr.Zero); }
        }

        static string Quote(string text)
        {
            var s = new StringBuilder("\"");
            foreach (char c in text)
                if (c == '"' || c == '\\') s.Append('\\').Append(c);
                else if (c < ' ') s.AppendFormat("\\u{0:x4}", (int)c);
                else s.Append(c);
            return s.Append('"').ToString();
        }

        // Runs a script as if you had clicked, which sites require before going full screen.
        Task<string> AsClick(string script)
        {
            return page.CoreWebView2.CallDevToolsProtocolMethodAsync("Runtime.evaluate",
                "{\"expression\":" + Quote(script) + ",\"userGesture\":true,\"returnByValue\":true}");
        }

        // The video (or embedded player) fills the screen. Without one, just the bars are hidden.
        async Task FullScreen(bool on)
        {
            if (on)
            {
                await AsClick(Resource("fullscreen.js"));
                SetFullScreen(true);
            }
            else
            {
                await AsClick("document.fullscreenElement&&document.exitFullscreen()");
                SetFullScreen(false);
            }
        }

        // Returns false for commands it does not know.
        async Task<bool> Extra(string command)
        {
            var core = page.CoreWebView2;
            string name = command, arg = "";
            int colon = command.IndexOf(':');
            if (colon > 0) { name = command.Substring(0, colon); arg = command.Substring(colon + 1); }

            switch (name)
            {
                case "full": await FullScreen(!fullScreen); break;
                case "full-on": await FullScreen(true); break;
                case "full-off": await FullScreen(false); break;
                case "mute": core.IsMuted = true; break;
                case "unmute": core.IsMuted = false; break;
                case "louder": SystemKey(0xAF, 5); break;   // Windows volume, about 10%
                case "quieter": SystemKey(0xAE, 5); break;
                case "next-track": await Video("next"); break;
                case "previous-track": await Video("previous"); break;
                case "seek": await Video("seek", arg); break;
                case "restart": await Video("restart"); break;
                case "faster": await Video("faster"); break;
                case "slower": await Video("slower"); break;
                case "normal-speed": await Video("normal"); break;
                case "captions": await Video("captions"); break;
                case "skip-button": await Video("skip"); break;
                case "forward": if (core.CanGoForward) core.GoForward(); break;
                case "size-reset": SetZoom(1.25); break;
                case "minimize": WindowState = FormWindowState.Minimized; break;
                case "restore": WindowState = FormWindowState.Maximized; Activate(); break;
                case "quit": Close(); break;
                case "time": Toast(DateTime.Now.ToString("h:mm tt, dddd MMMM d")); break;
                case "help": await core.ExecuteScriptAsync(Resource("help.js")); break;
                case "tab": Press("Tab", 9); break;
                case "erase": Press("Backspace", 8); break;
                case "clear":
                    await core.ExecuteScriptAsync("(function(){var e=document.activeElement;while(e&&e.shadowRoot)e=e.shadowRoot.activeElement;" +
                        "if(e&&e.select){e.select();document.execCommand('delete')}})()");
                    break;
                case "type":
                    await core.CallDevToolsProtocolMethodAsync("Input.insertText", "{\"text\":" + Quote(arg) + "}");
                    break;
                case "app":
                    try { Process.Start(arg == "steam" ? "steam://open/bigpicture" : arg == "battlenet" ? "battlenet://" : "com.epicgames.launcher://apps"); }
                    catch (System.ComponentModel.Win32Exception) { Toast("That app is not installed"); }
                    break;
                case "mode": await Hub("", "var b=[].slice.call(document.querySelectorAll('#modes button')).filter(function(b){return b.textContent==='" + arg + "'})[0];if(b)b.click()"); break;
                case "section": await Hub("#" + arg, null); break;
                default: return false;
            }
            return true;
        }

        // Opens a screen of the hub itself, from wherever you are.
        async Task Hub(string hash, string then)
        {
            var core = page.CoreWebView2;
            bool onHub = core.Source.StartsWith(Home);
            if (onHub) await core.ExecuteScriptAsync("location.hash='" + (hash.Length > 0 ? hash.Substring(1) : "home") + "'");
            else core.Navigate(Home + hash);
            if (then == null) return;
            for (int i = 0; i < 50; i++) // wait for the hub to be there
            {
                await Task.Delay(100);
                if (await core.ExecuteScriptAsync("!!document.querySelector('#modes button')&&location.href.indexOf('" + Home + "')===0") == "true") break;
            }
            await core.ExecuteScriptAsync("(function(){" + then + "})()");
        }

        async Task Video(string what, string arg = "")
        {
            var core = page.CoreWebView2;
            string host = new Uri(core.Source).Host;
            // Netflix stops with an error if a script moves the video, so use its arrow keys (10s each).
            if (host.EndsWith("netflix.com") && what == "seek")
            {
                int seconds = int.Parse(arg);
                for (int i = 0; i < Math.Abs(seconds) / 10; i++) await Key(seconds < 0 ? "ArrowLeft" : "ArrowRight", seconds < 0 ? 37 : 39);
                return;
            }
            if (host.EndsWith("netflix.com") && what == "restart") { Toast("Netflix does not allow that by voice"); return; }

            string result = await core.ExecuteScriptAsync("(" + Resource("video.js") + ")('" + what + "'," + (arg.Length > 0 ? arg : "0") + ")");
            // Sites without their own button listen for the keyboard's media keys.
            if (result == "\"media-next\"") SystemKey(0xB0, 1);
            else if (result == "\"media-previous\"") SystemKey(0xB1, 1);
            else if (result == "\"none\"") Toast("Nothing here to do that with");
            else if (result.StartsWith("\"speed")) Toast("Speed " + result.Trim('"').Substring(6));
        }
    }
}
