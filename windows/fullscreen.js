// Makes the video that is playing fill the screen.
(function () {
  if (document.fullscreenElement) return 'already';
  var host = location.hostname, area = function (e) { return e.clientWidth * e.clientHeight; };
  var button = host.endsWith('youtube.com') ? '.ytp-fullscreen-button' : host.endsWith('twitch.tv') ? '[data-a-target="player-fullscreen-button"]' : null;
  var videos = Array.prototype.slice.call(document.querySelectorAll('video')).filter(function (v) { return v.clientWidth > 200; });
  videos.sort(function (a, b) { return area(b) - area(a); });
  if (button && videos.length && document.querySelector(button)) { document.querySelector(button).click(); return 'site'; }
  var target = videos[0];
  // Take the player around the video too, so subtitles and controls come along.
  while (target && target.parentElement && target.parentElement !== document.body &&
         Math.abs(target.parentElement.clientWidth - target.clientWidth) < 4 &&
         Math.abs(target.parentElement.clientHeight - target.clientHeight) < 4) target = target.parentElement;
  if (!target) {
    target = Array.prototype.slice.call(document.querySelectorAll('iframe')).filter(function (f) { return area(f) > innerWidth * innerHeight * 0.3; })[0];
  }
  if (!target) return 'none';
  if (!document.getElementById('hub-full')) {
    var style = document.createElement('style');
    style.id = 'hub-full';
    style.textContent = ':fullscreen video{width:100%!important;height:100%!important;object-fit:contain!important;left:0!important;top:0!important}';
    document.head.appendChild(style);
  }
  target.requestFullscreen();
  return 'video';
})();
