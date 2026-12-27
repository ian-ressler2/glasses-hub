// The list of things you can say, shown over whatever is on screen.
(function () {
  var old = document.getElementById('hub-help');
  if (old) old.remove();
  var groups = [
    ['Watch', 'play, pause, full screen, exit full screen, captions, skip intro, next episode, start over'],
    ['Move in time', 'skip back, skip forward, skip back thirty, skip forward one minute'],
    ['Sound and speed', 'volume up, volume down, mute, unmute, faster, slower, normal speed'],
    ['Music and videos', 'next song, previous song, next video'],
    ['Find', 'search for ..., search Spotify for ...'],
    ['Open', 'Netflix, YouTube, Spotify ..., movies, games, work, travel, photos, settings, Steam'],
    ['Click', 'show numbers, number five, hide numbers, up, down, left, right, select, tab'],
    ['Page', 'scroll down, scroll up, keep scrolling, stop, scroll to top, go back, go forward, reload, go home'],
    ['Type', 'type ..., erase, clear text, enter'],
    ['Screen', 'bigger, smaller, normal size, to glasses, minimize, maximize, what time is it'],
    ['Voice', 'stop listening, start listening, close, quit the app']];
  var box = document.createElement('div');
  box.id = 'hub-help';
  box.style.cssText = 'position:fixed;inset:3%;z-index:2147483647;background:#0b0b0f;color:#fff;border:2px solid #ffd60a;border-radius:20px;padding:18px 26px;overflow:auto;font:600 19px/1.45 Segoe UI,sans-serif;text-align:left';
  var add = function (tag, text, css) { var e = document.createElement(tag); e.textContent = text; e.style.cssText = css; box.appendChild(e); };
  add('div', 'Say "Hub", then:', 'font-size:26px;color:#ffd60a;margin-bottom:8px');
  groups.forEach(function (g) { add('div', g[0] + ':  ' + g[1], 'margin:5px 0'); });
  add('div', 'Say "Hub, close" to hide this.', 'color:#aaa;margin-top:10px');
  (document.fullscreenElement || document.documentElement).appendChild(box);
})();
