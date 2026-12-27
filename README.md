# Glasses Hub

A free, private media and productivity launcher for USB-C display glasses.
Built for the RayNeo GT Max, works with any glasses that show your device's screen.

- Movies, Games, Work and Travel modes with tiles you can edit by pasting a link
- Search and browse Apple Music and Apple Podcasts inside the app (no account or key needed to search)
- Built-in player for YouTube, Spotify, Apple Music, Apple Podcasts, Twitch, Vimeo and SoundCloud links, using their official embeds
- Video and music file player with resume and subtitles, photo slideshow
- Notes, to-do list, focus timer, clock and weather
- Screen edge, sharpness, colour and side-by-side 3D tests
- Touch, mouse, keyboard arrows and game controllers
- Quick search (press / or Ctrl+K), paste-to-add links, swipe between modes, undo on delete
- Installable and works offline. No accounts, API keys, tracking or paid services

## Windows app

One window for the hub and the real service sites (YouTube, Spotify, Apple Music, Netflix and more), with play and skip buttons, full screen and a "To glasses" button. It uses the WebView2 runtime built into Windows 11, and you sign in on each service's own page.

Build it (downloads Microsoft's WebView2 SDK from nuget.org, then uses the C# compiler included with Windows):

    powershell -File windows\build.ps1

The app is written to `GlassesHub` in your user folder. **In the glasses:** `A−` / `A+` changes the size of everything, including the service sites, and **Edges** adds a black border so nothing sits in the blurry corners. Both are remembered.

**Keys:** `F2` services, `F7` back 10s, `F8` play/pause, `F9` forward 30s, `F11` full screen, `Ctrl+H` hub.

**Xbox-style controller:** left stick moves the pointer, right stick scrolls, d-pad moves between items, `A` selects, `B` goes back, `X` plays/pauses, `Y` opens services, bumpers skip, `Menu` goes to the hub, `View` is full screen. On cloud game sites the controller is left to the game; hold `Menu` and press `View` to leave.

**Voice:** say "Hub" and then a command. It uses the Windows speech recognizer (US English) on your default microphone, works offline, and can be turned off with the **Mic** button.

- While a video is playing, say "Hub", wait for it to get quieter, then say the command. Earbuds or the glasses' speakers work better than the laptop speakers.
- A service name: "Hub, Netflix", "Hub, YouTube", "Hub, Spotify", ...
- "Hub, play / pause / skip back / skip forward"
- "Hub, full screen / exit full screen / bigger / smaller / to glasses"
- "Hub, go home / go back / services / reload / close"
- "Hub, show numbers", then "Hub, number 5" to click without a mouse (30, 40 and 50 are skipped because they sound like 13, 14 and 15)
- "Hub, scroll down / scroll up / up / down / left / right / select"
- "Hub, search for ..." searches the site on screen (YouTube from the hub), or name one: "Hub, search Spotify for ...". Free speech is less accurate than the fixed commands.
- "Hub, keep scrolling" (or "keep scrolling up"), then "Hub, stop"; "Hub, scroll to top / scroll to bottom"
- "Hub, help" shows the full list on screen. It includes volume, mute, speed, captions, skip intro, next and previous song, typing, hub screens and opening game launchers.
- "Full screen" makes the video itself fill the screen.
- "Hub, stop listening / start listening"

To point it at your own copy of the web app, change `Home` in `windows/GlassesHub.cs`.

## Run it on your computer

    python -m http.server 8000

Then open http://localhost:8000

## Host your own copy

Fork this repository, then turn on GitHub Pages (Settings → Pages → Deploy from a branch → main).

## Notes

- Streaming services open in their own sites or apps. Nothing bypasses DRM.
- The app does not read the glasses' head tracking.
- Weather by [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), free for non-commercial use.
- Not affiliated with RayNeo or any service named in the default tiles. Names are trademarks of their owners.

MIT licensed. Contributions welcome.
