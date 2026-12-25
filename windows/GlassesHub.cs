// Glasses Hub for Windows: one window that shows the hub and the real service sites,
// with a hub bar for switching, media controls and moving to the glasses.
// Uses the WebView2 runtime that ships with Windows. It does not touch any site's DRM,
// and it never reads what you type: you sign in on each service's own page.
using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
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

    class HubWindow : Form
    {
        const string Home = "https://ian-ressler2.github.io/glasses-hub/";
        const int BarHeight = 64;

        readonly WebView2 bar = new WebView2();
        readonly WebView2 page = new WebView2();
        bool fullScreen;
        bool pageWantsFull;
        FormWindowState stateBeforeFull;

        public HubWindow()
        {
            Text = "Glasses Hub";
            BackColor = Color.Black;
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            MinimumSize = new Size(800, 500);
            ClientSize = new Size(1280, 720);
            StartPosition = FormStartPosition.CenterScreen;

            bar.Dock = DockStyle.Top;
            bar.Height = BarHeight * DeviceDpi / 96;
            bar.DefaultBackgroundColor = Color.Black;
            page.Dock = DockStyle.Fill;
            page.DefaultBackgroundColor = Color.Black;
            Controls.Add(page);
            Controls.Add(bar);
            Load += async (s, e) => await Start();
        }

        async Task Start()
        {
            try
            {
                string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "GlassesHub");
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
            bar.CoreWebView2.NavigateToString(Resource("bar.html"));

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
            if (command.StartsWith("go:"))
            {
                string url = command.Substring(3);
                core.Navigate(url == "home" ? Home : url);
            }
            else if (command == "back") { if (core.CanGoBack) core.GoBack(); }
            else if (command == "reload") core.Reload();
            else if (command == "full") SetFullScreen(!fullScreen);
            else if (command == "screen") NextScreen();
            else if (command == "play" || command == "rew" || command == "ffw")
                await Media(command);
            page.Focus();
        }

        // Presses the site's own controls, or the standard play/seek of its video.
        async Task Media(string command)
        {
            var core = page.CoreWebView2;
            string host = new Uri(core.Source).Host;

            // Netflix stops with an error if a script moves the video, so send its arrow keys.
            if (host.EndsWith("netflix.com") && command != "play")
            {
                await Key(command == "rew" ? "ArrowLeft" : "ArrowRight", command == "rew" ? 37 : 39);
                return;
            }
            string script =
                "(function(c){" +
                "var q=function(s){return document.querySelector(s)};" +
                "if(location.hostname==='open.spotify.com'){" +
                " var id={play:'control-button-playpause',rew:'control-button-skip-back',ffw:'control-button-skip-forward'}[c];" +
                " var b=q('[data-testid=\"'+id+'\"]'); if(b){b.click(); return true}}" +
                "var all=Array.prototype.slice.call(document.querySelectorAll('video,audio'));" +
                "all.sort(function(a,b){return (b.paused?0:1e9)+b.clientWidth-((a.paused?0:1e9)+a.clientWidth)});" +
                "var m=all[0]; if(!m) return false;" +
                "if(c==='play'){m.paused?m.play():m.pause()} else {m.currentTime+=c==='rew'?-10:30}" +
                "return true})('" + command + "')";
            string done = await core.ExecuteScriptAsync(script);
            if (done != "true" && command == "play") await Key(" ", 32);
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
                bar.Visible = false;
                WindowState = FormWindowState.Normal;
                FormBorderStyle = FormBorderStyle.None;
                WindowState = FormWindowState.Maximized;
            }
            else
            {
                FormBorderStyle = FormBorderStyle.Sizable;
                WindowState = stateBeforeFull;
                bar.Visible = true;
            }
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

        protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
        {
            if (keyData == Keys.F11) { SetFullScreen(!fullScreen); return true; }
            if (keyData == (Keys.Control | Keys.H) && page.CoreWebView2 != null) { page.CoreWebView2.Navigate(Home); return true; }
            return base.ProcessCmdKey(ref msg, keyData);
        }
    }
}
