// Glasses Hub for Windows: one window that shows the hub and the real service sites,
// with a hub bar for switching, media controls and moving to the glasses.
// Uses the WebView2 runtime that ships with Windows. It does not touch any site's DRM,
// and it never reads what you type: you sign in on each service's own page.
using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Globalization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace GlassesHub
{
    static class Program
    {
        [STAThread]
        static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new HubWindow());
        }
    }

    partial class HubWindow : Form
    {
        const string Home = "https://ian-ressler2.github.io/glasses-hub/";
        const int BarHeight = 76;
        const int MenuHeight = 280;

        readonly WebView2 bar = new WebView2();
        readonly WebView2 page = new WebView2();
        bool fullScreen;
        bool pageWantsFull;
        FormWindowState stateBeforeFull;
        bool menuOpen;
        double zoom = 1.25;
        int edge = 4; // black margin on every side, as a percentage of the window
        readonly Controller controller;
        readonly Voice voice = new Voice();
        bool voiceOn = true;
        bool asleep; // "Hub, stop listening" until "Hub, start listening"
        readonly string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "GlassesHub");

        public HubWindow()
        {
            Text = "Glasses Hub";
            BackColor = Color.Black;
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            MinimumSize = new Size(800, 500);
            ClientSize = new Size(1280, 720);
            StartPosition = FormStartPosition.CenterScreen;

            LoadSettings();
            bar.Dock = DockStyle.Top;
            bar.DefaultBackgroundColor = Color.Black;
            page.Dock = DockStyle.Fill;
            page.DefaultBackgroundColor = Color.Black;
            Controls.Add(page);
            Controls.Add(bar);
            controller = new Controller(this);
            Load += async (s, e) => { Arrange(); await Start(); };
            Resize += (s, e) => Arrange();
        }

        // Keeps the bar and the page inside the part of the lenses that is easy to see.
        void Arrange()
        {
            Padding = new Padding(ClientSize.Width * edge / 100, ClientSize.Height * edge / 100,
                                  ClientSize.Width * edge / 100, ClientSize.Height * edge / 100);
            // Ask Windows for the real scaling: DeviceDpi stays at 96 in this kind of app.
            bar.Height = (menuOpen ? MenuHeight : BarHeight) * (int)GetDpiForWindow(Handle) / 96;
            bar.Visible = !fullScreen || menuOpen;
        }

        [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr window);

        protected override void WndProc(ref Message m)
        {
            base.WndProc(ref m);
            // The window moved to a screen with different scaling, such as the glasses.
            if (m.Msg == 0x02E0 && IsHandleCreated) BeginInvoke((Action)Arrange);
        }

        void LoadSettings()
        {
            try
            {
                string[] p = File.ReadAllText(Path.Combine(data, "settings.txt")).Split(' ');
                zoom = Math.Max(0.75, Math.Min(2.0, double.Parse(p[0], CultureInfo.InvariantCulture)));
                edge = Math.Max(0, Math.Min(9, int.Parse(p[1])));
                voiceOn = p.Length < 3 || p[2] != "quiet";
            }
            catch { } // first run, or an unreadable file: keep the defaults
        }

        void SaveSettings()
        {
            try
            {
                Directory.CreateDirectory(data);
                File.WriteAllText(Path.Combine(data, "settings.txt"), zoom.ToString(CultureInfo.InvariantCulture) + " " + edge + (voiceOn ? " voice" : " quiet"));
            }
            catch (IOException) { }
        }

        void SetZoom(double value)
        {
            zoom = Math.Max(0.75, Math.Min(2.0, value));
            page.ZoomFactor = zoom;
            SaveSettings();
            Tell("setStatus(" + (int)Math.Round(zoom * 100) + "," + edge + ")");
        }

        void Tell(string script)
        {
            if (bar.CoreWebView2 != null) bar.CoreWebView2.ExecuteScriptAsync(script);
        }

        void Listen()
        {
            try { voice.Start(Heard, Duck); }
            catch (Exception ex)
            {
                voice.Dispose();
                voiceOn = false;
                Toast("Voice is off: no microphone or speech recognizer (" + ex.Message + ")");
            }
            ShowMic();
        }

        void ShowMic()
        {
            Tell("setMic('" + (!voiceOn ? "off" : asleep ? "asleep" : "on") + "')");
        }

        async void Heard(string command, string words)
        {
            if (command == "wake") asleep = false;
            else if (asleep) return;
            if (command == "sleep") asleep = true;
            ShowMic();
            Toast("Heard: " + words);
            if (command != "wake" && command != "sleep" && page.CoreWebView2 != null) await Run(command);
        }

        // Script that sets "best" to the part of the page that scrolls.
        const string FindScroller =
            "var best=document.scrollingElement,a=0;" +
            "document.querySelectorAll('*').forEach(function(e){var s=e.clientWidth*e.clientHeight;" +
            "if(s>a&&e.scrollHeight>e.clientHeight+40&&/auto|scroll/.test(getComputedStyle(e).overflowY)){a=s;best=e}});" +
            "if(document.scrollingElement.scrollHeight>innerHeight+40)best=document.scrollingElement;";

        // Opens the search results of the named site, or of the one on screen. From the hub it uses YouTube.
        void Search(string site, string words)
        {
            var core = page.CoreWebView2;
            string host = new Uri(core.Source).Host;
            string q = Uri.EscapeDataString(words);
            if (site.Length == 0)
            {
                if (host.Contains("spotify.")) site = "spotify";
                else if (host == "music.apple.com") site = "applemusic";
                else if (host.Contains("netflix.")) site = "netflix";
                else if (host.Contains("primevideo.")) site = "primevideo";
                else if (host.Contains("twitch.")) site = "twitch";
                else if (host.Contains("crunchyroll.")) site = "crunchyroll";
                else if (host.Contains("disneyplus.") || host.Contains("hulu.") || host.Contains("hbomax.") || host.Contains("peacocktv.") || host.Contains("paramountplus.") || host == "tv.apple.com")
                {
                    Toast("Voice search is not available on this site yet");
                    return;
                }
                else site = "youtube";
            }
            string url =
                site == "spotify" ? "https://open.spotify.com/search/" + q :
                site == "applemusic" ? "https://music.apple.com/us/search?term=" + q :
                site == "netflix" ? "https://www.netflix.com/search?q=" + q :
                site == "primevideo" ? "https://www.primevideo.com/search/?phrase=" + q :
                site == "twitch" ? "https://www.twitch.tv/search?term=" + q :
                site == "crunchyroll" ? "https://www.crunchyroll.com/search?q=" + q :
                "https://www.youtube.com/results?search_query=" + q;
            core.Navigate(url);
        }

        // Turns the video down for a few seconds so the rest of the command can be heard.
        async void Duck()
        {
            if (asleep || page.CoreWebView2 == null) return;
            await page.CoreWebView2.ExecuteScriptAsync(
                "document.querySelectorAll('video,audio').forEach(function(m){" +
                "if(m.__hubVolume===undefined){m.__hubVolume=m.volume;m.volume=m.volume*0.15}" +
                "clearTimeout(m.__hubTimer);m.__hubTimer=setTimeout(function(){m.volume=m.__hubVolume;delete m.__hubVolume},4000)})");
        }

        // A short message over the page, so it shows in full screen too.
        async void Toast(string text)
        {
            if (page.CoreWebView2 == null) return;
            string safe = text.Replace("\\", " ").Replace("'", " ").Replace("\r", " ").Replace("\n", " ");
            await page.CoreWebView2.ExecuteScriptAsync(
                "(function(t){var d=document.getElementById('hub-toast')||document.createElement('div');d.id='hub-toast';d.textContent=t;" +
                "d.style.cssText='position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:2147483647;background:#f4f4f7;color:#000;font:600 18px Segoe UI,sans-serif;padding:8px 18px;border-radius:99px;pointer-events:none';" +
                "(document.fullscreenElement||document.documentElement).appendChild(d);clearTimeout(window.__hubToast);window.__hubToast=setTimeout(function(){d.remove()},2200)})('" + safe + "')");
        }

        async void SetMenu(bool open)
        {
            menuOpen = open;
            Arrange();
            await bar.CoreWebView2.ExecuteScriptAsync("setMenu(" + (open ? "true" : "false") + ")");
            if (open) bar.Focus(); else page.Focus();
        }

        async Task Start()
        {
            try
            {
                var env = await CoreWebView2Environment.CreateAsync(null, data);
                await bar.EnsureCoreWebView2Async(env);
                await page.EnsureCoreWebView2Async(env);
            }
            catch (Exception ex)
            {
                MessageBox.Show("Could not start the Microsoft Edge WebView2 runtime.\n\n" + ex.Message, "Glasses Hub");
                Close();
                return;
            }

            bar.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
            bar.CoreWebView2.Settings.AreDevToolsEnabled = false;
            // Only the bar, which is our own page, can give the app commands.
            bar.CoreWebView2.WebMessageReceived += async (s, e) => await Run(e.TryGetWebMessageAsString());
            bar.CoreWebView2.NavigationCompleted += (s, e) =>
            {
                Tell("setStatus(" + (int)Math.Round(zoom * 100) + "," + edge + ")");
                ShowMic();
            };
            bar.CoreWebView2.NavigateToString(Resource("bar.html"));
            page.ZoomFactor = zoom;
            page.ZoomFactorChanged += (s, e) =>
            {
                if (Math.Abs(page.ZoomFactor - zoom) > 0.001) SetZoom(page.ZoomFactor); // Ctrl and +/-
            };
            page.KeyDown += Shortcut;
            bar.KeyDown += Shortcut;
            controller.Start();
            FormClosed += (s, e) => voice.Dispose();
            if (voiceOn) Listen();

            page.CoreWebView2.NewWindowRequested += (s, e) =>
            {
                // Sign-in pop-ups keep their own window. Ordinary links stay inside the hub.
                if (e.WindowFeatures.HasSize) return;
                if (e.Uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                {
                    e.Handled = true;
                    page.CoreWebView2.Navigate(e.Uri);
                }
            };
            page.CoreWebView2.ContainsFullScreenElementChanged += (s, e) =>
            {
                pageWantsFull = page.CoreWebView2.ContainsFullScreenElement;
                SetFullScreen(pageWantsFull);
            };
            page.CoreWebView2.DocumentTitleChanged += (s, e) =>
            {
                Text = page.CoreWebView2.DocumentTitle + " - Glasses Hub";
            };
            page.CoreWebView2.Navigate(Home);
        }

        static string Resource(string name)
        {
            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            using (var reader = new StreamReader(stream))
                return reader.ReadToEnd();
        }

        async Task Run(string command)
        {
            var core = page.CoreWebView2;
            if (command == "close") await core.ExecuteScriptAsync("var h=document.getElementById('hub-help');h&&h.remove()");
            if (menuOpen && command != "menu" && command != "close" && command != "esc-or-back" && !command.StartsWith("key:")) SetMenu(false);
            if (await Extra(command)) return;
            if (command == "esc-or-back")
            {
                if (menuOpen) SetMenu(false);
                else if (fullScreen) await Key("Escape", 27);
                else if (core.CanGoBack) core.GoBack();
                return;
            }
            if (command == "mic")
            {
                voiceOn = !voiceOn;
                asleep = false;
                if (voiceOn) Listen(); else voice.Dispose();
                SaveSettings();
                ShowMic();
                return;
            }
            if (command == "close") { if (menuOpen) SetMenu(false); await core.ExecuteScriptAsync("window.__hubClear&&window.__hubClear()"); await Key("Escape", 27); return; }
            if (command == "numbers") { if (menuOpen) SetMenu(false); await core.ExecuteScriptAsync(Resource("numbers.js")); return; }
            if (command == "numbers-off") { await core.ExecuteScriptAsync("window.__hubClear&&window.__hubClear()"); return; }
            if (command.StartsWith("click:"))
            {
                int n = int.Parse(command.Substring(6));
                if (await core.ExecuteScriptAsync("!!(window.__hubClick&&window.__hubClick(" + n + "))") != "true") Toast("Say: Hub, show numbers");
                return;
            }
            if (command.StartsWith("search:"))
            {
                string[] parts = command.Split(new[] { ':' }, 3);
                Search(parts[1], parts[2]);
                return;
            }
            if (command.StartsWith("auto-") || command == "top" || command == "bottom")
            {
                await core.ExecuteScriptAsync("window.__hubClear&&window.__hubClear();clearInterval(window.__hubScroll);(function(c){" + FindScroller +
                    "if(c==='top')best.scrollTo({top:0});else if(c==='bottom')best.scrollTo({top:best.scrollHeight});" +
                    "else if(c!=='auto-stop')window.__hubScroll=setInterval(function(){best.scrollBy(0,c==='auto-down'?2:-2)},30)})('" + command + "')");
                return;
            }
            if (command.StartsWith("scroll-"))
            {
                int way = command == "scroll-down" ? 1 : -1;
                await core.ExecuteScriptAsync("window.__hubClear&&window.__hubClear();clearInterval(window.__hubScroll);(function(d){" + FindScroller +
                    "best.scrollBy({top:d*best.clientHeight*.8,behavior:'smooth'})})(" + way + ")");
                return;
            }
            if (command.StartsWith("key:"))
            {
                string[] k = command.Split(':');
                Press(k[1], int.Parse(k[2]));
                return;
            }
            if (command == "menu") { SetMenu(!menuOpen); return; }
            if (command == "bigger") { SetZoom(zoom + 0.125); return; }
            if (command == "smaller") { SetZoom(zoom - 0.125); return; }
            if (command == "edges")
            {
                edge = (edge + 2) % 10; // 0, 2, 4, 6, 8
                Arrange();
                SaveSettings();
                Tell("setStatus(" + (int)Math.Round(zoom * 100) + "," + edge + ")");
                return;
            }
            if (menuOpen) SetMenu(false);
            if (command.StartsWith("go:"))
            {
                string url = command.Substring(3);
                core.Navigate(url == "home" ? Home : url);
            }
            else if (command == "back") { if (core.CanGoBack) core.GoBack(); }
            else if (command == "reload") core.Reload();
            else if (command == "screen") NextScreen();
            else if (command == "play" || command == "pause" || command == "resume" || command == "rew" || command == "ffw")
                await Media(command);
            page.Focus();
        }

        // Presses the site's own controls, or the standard play/seek of its video.
        async Task Media(string command)
        {
            var core = page.CoreWebView2;
            string host = new Uri(core.Source).Host;

            // Netflix stops with an error if a script moves the video, so send its arrow keys.
            if (host.EndsWith("netflix.com") && (command == "rew" || command == "ffw"))
            {
                await Key(command == "rew" ? "ArrowLeft" : "ArrowRight", command == "rew" ? 37 : 39);
                return;
            }
            string script =
                "(function(c){" +
                "var q=function(s){return document.querySelector(s)};" +
                "if(location.hostname==='open.spotify.com'){" +
                " var id={play:'control-button-playpause',pause:'control-button-playpause',resume:'control-button-playpause',rew:'control-button-skip-back',ffw:'control-button-skip-forward'}[c];" +
                " var b=q('[data-testid=\"'+id+'\"]'); if(b){var l=b.getAttribute('aria-label');" +
                " if(!(c==='pause'&&l==='Play')&&!(c==='resume'&&l==='Pause'))b.click(); return true}}" +
                "var all=Array.prototype.slice.call(document.querySelectorAll('video,audio'));" +
                "all.sort(function(a,b){return (b.paused?0:1e9)+b.clientWidth-((a.paused?0:1e9)+a.clientWidth)});" +
                "var m=all[0]; if(!m) return false;" +
                "if(c==='play'){m.paused?m.play():m.pause()} else if(c==='pause')m.pause(); else if(c==='resume')m.play(); else m.currentTime+=c==='rew'?-10:30;" +
                "return true})('" + command + "')";
            string done = await core.ExecuteScriptAsync(script);
            if (done != "true" && (command == "play" || command == "resume")) await Key(" ", 32);
        }

        async Task Key(string key, int code)
        {
            foreach (string type in new[] { "keyDown", "keyUp" })
                await page.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchKeyEvent",
                    "{\"type\":\"" + type + "\",\"key\":\"" + key + "\",\"windowsVirtualKeyCode\":" + code + "}");
        }

        void SetFullScreen(bool on)
        {
            if (on == fullScreen) return;
            fullScreen = on;
            if (on)
            {
                stateBeforeFull = WindowState;
                menuOpen = false;
                Tell("setMenu(false)");
                WindowState = FormWindowState.Normal;
                FormBorderStyle = FormBorderStyle.None;
                WindowState = FormWindowState.Maximized;
            }
            else
            {
                FormBorderStyle = FormBorderStyle.Sizable;
                WindowState = stateBeforeFull;
            }
            Arrange();
        }

        // Moves the window to the next display, which is how you send it to the glasses.
        void NextScreen()
        {
            var screens = Screen.AllScreens;
            if (screens.Length < 2)
            {
                MessageBox.Show("Only one screen found. Press Windows+P, choose Extend, then try again.", "Glasses Hub");
                return;
            }
            int index = Array.FindIndex(screens, s => s.DeviceName == Screen.FromControl(this).DeviceName);
            var next = screens[(index + 1) % screens.Length];
            WindowState = FormWindowState.Normal;
            Location = next.WorkingArea.Location;
            WindowState = FormWindowState.Maximized;
        }

        // Keys that work whichever site is showing.
        async void Shortcut(object sender, KeyEventArgs e)
        {
            string command = null;
            if (e.KeyCode == Keys.F2) command = "menu";
            else if (e.KeyCode == Keys.F7) command = "rew";
            else if (e.KeyCode == Keys.F8) command = "play";
            else if (e.KeyCode == Keys.F9) command = "ffw";
            else if (e.KeyCode == Keys.F11) command = "full";
            else if (e.Control && e.KeyCode == Keys.H) command = "go:home";
            else if (e.KeyCode == Keys.Escape && menuOpen) command = "menu";
            if (command == null) return;
            e.Handled = true;
            await Run(command);
        }

        // ---- game controller ----

        // Cloud game sites need the controller for the game itself.
        public bool GameSite
        {
            get
            {
                if (page.CoreWebView2 == null) return false;
                var u = new Uri(page.CoreWebView2.Source);
                return u.Host == "play.geforcenow.com" || u.Host == "luna.amazon.com" || (u.Host.EndsWith("xbox.com") && u.AbsolutePath.Contains("/play"));
            }
        }

        public async void Command(string command)
        {
            if (page.CoreWebView2 != null) await Run(command);
        }

        // Sends a key to the services panel while it is open, otherwise to the page.
        public async void Press(string key, int code)
        {
            var view = menuOpen ? bar : page;
            if (view.CoreWebView2 == null) return;
            string text = key == "Enter" ? ",\"text\":\"\\r\"" : "";
            foreach (string type in new[] { "keyDown", "keyUp" })
                await view.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchKeyEvent",
                    "{\"type\":\"" + type + "\",\"key\":\"" + key + "\",\"windowsVirtualKeyCode\":" + code + (type == "keyDown" ? text : "") + "}");
        }
    }

    // Reads an Xbox-style controller. The left stick is a mouse pointer, so it works on every site.
    class Controller
    {
        [StructLayout(LayoutKind.Sequential)]
        struct Pad { public ushort Buttons; public byte LT, RT; public short LX, LY, RX, RY; }
        [StructLayout(LayoutKind.Sequential)]
        struct State { public uint Packet; public Pad Pad; }

        [DllImport("xinput1_4.dll")] static extern uint XInputGetState(uint index, out State state);
        [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
        [DllImport("user32.dll")] static extern void mouse_event(uint flags, int dx, int dy, int data, UIntPtr extra);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);

        const ushort Up = 0x1, Down = 0x2, Left = 0x4, Right = 0x8, Start_ = 0x10, Back = 0x20, LB = 0x100, RB = 0x200, A = 0x1000, B = 0x2000, X = 0x4000, Y = 0x8000;

        readonly HubWindow window;
        readonly Timer timer = new Timer { Interval = 16 };
        readonly uint self = (uint)System.Diagnostics.Process.GetCurrentProcess().Id;
        ushort last;
        int slot = -1, wait, repeat;
        bool pointing;
        float scroll;

        public Controller(HubWindow window) { this.window = window; timer.Tick += (s, e) => Poll(); }
        public void Start() { timer.Start(); }

        static float Stick(short v)
        {
            float f = v / 32768f;
            return Math.Abs(f) < 0.22f ? 0 : f;
        }

        void Poll()
        {
            State state = new State();
            if (slot < 0)
            {
                if (wait-- > 0) return;
                wait = 60; // look for a controller about once a second
                for (uint i = 0; i < 4; i++) if (XInputGetState(i, out state) == 0) { slot = (int)i; break; }
                if (slot < 0) return;
                last = state.Pad.Buttons;
            }
            if (XInputGetState((uint)slot, out state) != 0) { slot = -1; return; }

            // Only act while this app (or its sign-in pop-up) is in front.
            uint front;
            GetWindowThreadProcessId(GetForegroundWindow(), out front);
            ushort now = state.Pad.Buttons;
            ushort pressed = (ushort)(now & ~last);
            last = now;
            if (front != self && !OwnsWebView(front)) return;
            if (window.GameSite)
            {
                if ((now & Start_) != 0 && (pressed & Back) != 0) window.Command("go:home"); // the way out of a game
                return;
            }

            float x = Stick(state.Pad.LX), y = Stick(state.Pad.LY);
            if (x != 0 || y != 0)
            {
                pointing = true;
                Point p = Cursor.Position;
                SetCursorPos(p.X + (int)(x * Math.Abs(x) * 24), p.Y - (int)(y * Math.Abs(y) * 24));
            }
            scroll += Stick(state.Pad.RY) * 24;
            if (Math.Abs(scroll) >= 40) { mouse_event(0x800, 0, 0, (int)scroll, UIntPtr.Zero); scroll = 0; }

            ushort arrows = (ushort)(now & (Up | Down | Left | Right));
            if ((pressed & arrows) != 0) { repeat = 28; Arrow(pressed); }
            else if (arrows != 0 && --repeat <= 0) { repeat = 9; Arrow(arrows); }

            if ((pressed & A) != 0)
            {
                if (pointing) { mouse_event(0x2, 0, 0, 0, UIntPtr.Zero); mouse_event(0x4, 0, 0, 0, UIntPtr.Zero); }
                else window.Press("Enter", 13);
            }
            if ((pressed & B) != 0) window.Command("esc-or-back");
            if ((pressed & X) != 0) window.Command("play");
            if ((pressed & Y) != 0) { pointing = false; window.Command("menu"); }
            if ((pressed & LB) != 0) window.Command("rew");
            if ((pressed & RB) != 0) window.Command("ffw");
            if ((pressed & Start_) != 0) window.Command("go:home");
            if ((pressed & Back) != 0) window.Command("full");
        }

        // WebView2 pop-up windows belong to Microsoft's browser process, not ours.
        static bool OwnsWebView(uint process)
        {
            try { return System.Diagnostics.Process.GetProcessById((int)process).ProcessName == "msedgewebview2"; }
            catch (ArgumentException) { return false; }
        }

        void Arrow(ushort b)
        {
            pointing = false;
            if ((b & Up) != 0) window.Press("ArrowUp", 38);
            else if ((b & Down) != 0) window.Press("ArrowDown", 40);
            else if ((b & Left) != 0) window.Press("ArrowLeft", 37);
            else if ((b & Right) != 0) window.Press("ArrowRight", 39);
        }
    }
}
