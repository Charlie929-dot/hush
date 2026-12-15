(function () {
  try {
    var saved = localStorage.getItem('hush-theme');
    if (saved === 'dark' || saved === 'light') document.documentElement.dataset.theme = saved;
  } catch (e) {}
})();
